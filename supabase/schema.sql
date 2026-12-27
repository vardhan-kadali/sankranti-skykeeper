-- ============================================================================
-- Sankranti Skykeeper — Online Kite Race V1 (Hardened Supabase Schema)
-- STATUS: REVIEW ONLY — Do NOT apply until approved by the repository owner.
--
-- REQUIRED DASHBOARD SETTINGS (before testing live):
--   1. Realtime Settings  -> Turn OFF "Allow public access" (private channels only).
--   2. Auth Settings      -> Enable "Anonymous Sign-Ins".
--   3. Auth / Bot Abuse   -> Configure IP rate limits on anonymous sign-ups.
--                            Do NOT enable CAPTCHA in the Dashboard unless the
--                            frontend is updated to pass a real Turnstile/hCaptcha
--                            captchaToken (otherwise anonymous sign-ins will fail).
--   4. API Settings       -> Keep exposed schemas to "public" only (NOT "private").
--   5. Keys               -> Use ONLY the public publishable / anon key in
--                            js/supabase-config.js. NEVER expose service_role.
--
-- SCORE SANITY BOUND NOTE:
--   Token intervals in Race Mode run ~1.20s-1.45s (~77 tokens in 90s max).
--   Tokens: Laddu=10, Marigold=25, Sugarcane=40, Diya=75, Firki=100; max combo x5.
--   Absolute generous sanity cap = duration_s * 300 (= 27,000 for 90s).
--   IMPORTANT: Because gameplay simulation runs on the client in V1 (no
--   dedicated game server or global leaderboard), these checks are sanity
--   bounds only and are NOT cheat-proof against a modified browser client.
-- ============================================================================

-- 1. Private helper schema (NOT exposed by PostgREST)
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- 2. Core tables
create table if not exists public.race_rooms (
  room_code   text primary key
              check (room_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  host_id     uuid not null,
  status      text not null default 'waiting'
              check (status in ('waiting', 'countdown', 'active', 'finished', 'cancelled')),
  race_seed   bigint not null,
  match_round integer not null default 1 check (match_round >= 1),
  duration_s  integer not null default 90 check (duration_s between 30 and 180),
  start_at    timestamptz,
  end_at      timestamptz,
  created_at  timestamptz not null default pg_catalog.now(),
  expires_at  timestamptz not null default (pg_catalog.now() + interval '20 minutes')
);

create index if not exists idx_race_rooms_expires_at
  on public.race_rooms (expires_at);

create table if not exists public.race_members (
  room_code    text not null references public.race_rooms(room_code) on delete cascade,
  user_id      uuid not null,
  seat         smallint not null check (seat in (1, 2)),
  display_name text not null check (
    pg_catalog.char_length(display_name) between 1 and 14
    and display_name !~ '[<>]'
  ),
  livery_id    text not null check (livery_id in ('surya', 'mayur', 'gulal')),
  is_ready     boolean not null default false,
  final_score  integer check (final_score is null or (final_score >= 0 and final_score <= 54000)),
  finished_at  timestamptz,
  forfeited    boolean not null default false,
  joined_at    timestamptz not null default pg_catalog.now(),
  primary key (room_code, user_id),
  unique (room_code, seat)
);

create index if not exists idx_race_members_user_room
  on public.race_members (user_id, room_code);

-- 3. Private SECURITY DEFINER helpers (no recursive RLS, zero foreign probing)
create or replace function private.is_my_race_room(p_room_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.race_members rm
    where rm.room_code = p_room_code
      and rm.user_id = (select auth.uid())
  );
$$;

revoke execute on function private.is_my_race_room(text) from public, anon;
grant execute on function private.is_my_race_room(text) to authenticated;

create or replace function private.generate_room_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw_bytes bytea;
  out_code  text := '';
  i         integer;
begin
  raw_bytes := pg_catalog.decode(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 'hex');
  for i in 0..5 loop
    out_code := out_code || pg_catalog.substr(alphabet, (pg_catalog.get_byte(raw_bytes, i) % 32) + 1, 1);
  end loop;
  return out_code;
end;
$$;

revoke execute on function private.generate_room_code() from public, anon, authenticated;

create or replace function private.generate_seed()
returns bigint
language sql
volatile
security definer
set search_path = ''
as $$
  select (
    (
      pg_catalog.get_byte(b, 0)::bigint * 16777216
      + pg_catalog.get_byte(b, 1)::bigint * 65536
      + pg_catalog.get_byte(b, 2)::bigint * 256
      + pg_catalog.get_byte(b, 3)::bigint
    ) % 2147483647
  ) + 1
  from (
    select pg_catalog.decode(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 'hex') as b
  ) t;
$$;

revoke execute on function private.generate_seed() from public, anon, authenticated;

create or replace function private.clean_display_name(p_name text)
returns text
language sql
immutable
security definer
set search_path = ''
as $$
  select coalesce(
    nullif(
      pg_catalog.substr(
        pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_name, '')), '[<>[:cntrl:]]', '', 'g'),
        1, 14
      ),
      ''
    ),
    'Skykeeper'
  );
$$;

revoke execute on function private.clean_display_name(text) from public, anon, authenticated;

create or replace function private.build_room_state(p_room_code text, p_uid uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'room_code',   r.room_code,
    'status',      case
                     when r.status = 'countdown' and r.start_at is not null and pg_catalog.now() >= r.start_at then 'active'
                     else r.status
                   end,
    'race_seed',   r.race_seed,
    'match_round', r.match_round,
    'duration_s',  r.duration_s,
    'server_now',  pg_catalog.now(),
    'start_at',    r.start_at,
    'end_at',      r.end_at,
    'expires_at',  r.expires_at,
    'is_host',     (r.host_id = p_uid),
    'members',     coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'seat',         m.seat,
          'display_name', m.display_name,
          'livery_id',    m.livery_id,
          'is_ready',     m.is_ready,
          'final_score',  m.final_score,
          'finished_at',  m.finished_at,
          'forfeited',    m.forfeited,
          'is_me',        (m.user_id = p_uid)
        ) order by m.seat asc
      )
      from public.race_members m
      where m.room_code = r.room_code
    ), '[]'::jsonb)
  )
  from public.race_rooms r
  where r.room_code = p_room_code;
$$;

revoke execute on function private.build_room_state(text, uuid) from public, anon, authenticated;

-- 4. Row Level Security on tables (non-recursive!)
alter table public.race_rooms enable row level security;
alter table public.race_members enable row level security;

revoke all on public.race_rooms from public, anon, authenticated;
revoke all on public.race_members from public, anon, authenticated;

-- Read-only access limited strictly to rooms where auth.uid() is a seated member.
-- Column-level grants hide host_id and foreign user_id UUIDs from REST queries.
grant select (room_code, status, race_seed, match_round, duration_s, start_at, end_at, created_at, expires_at)
  on public.race_rooms to authenticated;
grant select (room_code, seat, display_name, livery_id, is_ready, final_score, finished_at, forfeited, joined_at)
  on public.race_members to authenticated;

drop policy if exists "race_rooms_member_select" on public.race_rooms;
create policy "race_rooms_member_select"
  on public.race_rooms
  for select
  to authenticated
  using (private.is_my_race_room(room_code));

drop policy if exists "race_members_member_select" on public.race_members;
create policy "race_members_member_select"
  on public.race_members
  for select
  to authenticated
  using (private.is_my_race_room(room_code));

-- NOTE: No direct INSERT/UPDATE/DELETE grants or policies exist on either table.
-- All mutations are performed strictly via the SECURITY DEFINER RPCs below.

-- 5. Realtime Private Channel Authorization on realtime.messages
-- IMPORTANT: Do NOT run "ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;"
-- because Supabase owns realtime.messages and enables RLS by default.
drop policy if exists "race_members_read_realtime" on realtime.messages;
create policy "race_members_read_realtime"
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and (select realtime.topic()) ~ '^race:[A-HJ-NP-Z2-9]{6}$'
    and private.is_my_race_room(pg_catalog.substr((select realtime.topic()), 6))
  );

drop policy if exists "race_members_write_realtime" on realtime.messages;
create policy "race_members_write_realtime"
  on realtime.messages
  for insert
  to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and (select realtime.topic()) ~ '^race:[A-HJ-NP-Z2-9]{6}$'
    and private.is_my_race_room(pg_catalog.substr((select realtime.topic()), 6))
  );

-- 6. Validated SECURITY DEFINER RPCs
create or replace function public.create_race_room(p_name text, p_livery text default 'surya')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_name   text := private.clean_display_name(p_name);
  v_livery text := case when p_livery in ('surya', 'mayur', 'gulal') then p_livery else 'surya' end;
  v_code   text;
  v_tries  integer := 0;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  -- Bounded opportunistic cleanup of stale rooms (>1 hour past expiry)
  delete from public.race_rooms
  where room_code in (
    select room_code
    from public.race_rooms
    where expires_at < (pg_catalog.now() - interval '1 hour')
    limit 25
  );

  loop
    v_tries := v_tries + 1;
    v_code := private.generate_room_code();
    begin
      insert into public.race_rooms (room_code, host_id, status, race_seed, duration_s)
      values (v_code, v_uid, 'waiting', private.generate_seed(), 90);
      exit;
    exception when unique_violation then
      if v_tries >= 8 then
        raise exception 'CODE_GEN_FAILED' using errcode = 'P0001';
      end if;
    end;
  end loop;

  insert into public.race_members (room_code, user_id, seat, display_name, livery_id, is_ready)
  values (v_code, v_uid, 1, v_name, v_livery, false);

  return private.build_room_state(v_code, v_uid);
end;
$$;

revoke execute on function public.create_race_room(text, text) from public, anon;
grant execute on function public.create_race_room(text, text) to authenticated;

create or replace function public.join_race_room(p_code text, p_name text, p_livery text default 'surya')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_code   text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_code, '')));
  v_name   text := private.clean_display_name(p_name);
  v_livery text := case when p_livery in ('surya', 'mayur', 'gulal') then p_livery else 'surya' end;
  v_room   public.race_rooms%rowtype;
  v_count  integer;
  v_seat   smallint;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'INVALID_CODE' using errcode = '22023';
  end if;

  select * into v_room
  from public.race_rooms
  where room_code = v_code
  for update;

  if not found then
    raise exception 'ROOM_NOT_FOUND' using errcode = 'P0002';
  end if;

  -- Idempotent rejoin for already-seated participant (supports reconnect!)
  if exists (
    select 1 from public.race_members
    where room_code = v_code and user_id = v_uid
  ) then
    if v_room.status = 'cancelled' then
      raise exception 'ROOM_CANCELLED' using errcode = 'P0001';
    end if;
    return private.build_room_state(v_code, v_uid);
  end if;

  if v_room.expires_at < pg_catalog.now() or v_room.status = 'cancelled' then
    raise exception 'ROOM_EXPIRED' using errcode = 'P0001';
  end if;
  if v_room.status <> 'waiting' then
    raise exception 'ROOM_IN_PROGRESS' using errcode = 'P0001';
  end if;

  select pg_catalog.count(*) into v_count
  from public.race_members
  where room_code = v_code;

  if v_count >= 2 then
    raise exception 'ROOM_FULL' using errcode = 'P0001';
  end if;

  v_seat := case when exists (select 1 from public.race_members where room_code = v_code and seat = 1) then 2 else 1 end;

  insert into public.race_members (room_code, user_id, seat, display_name, livery_id, is_ready)
  values (v_code, v_uid, v_seat, v_name, v_livery, false);

  return private.build_room_state(v_code, v_uid);
end;
$$;

revoke execute on function public.join_race_room(text, text, text) from public, anon;
grant execute on function public.join_race_room(text, text, text) to authenticated;

create or replace function public.get_race_room_state(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_code text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_code, '')));
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'INVALID_CODE' using errcode = '22023';
  end if;
  if not private.is_my_race_room(v_code) then
    raise exception 'ROOM_FORBIDDEN' using errcode = '42501';
  end if;

  return private.build_room_state(v_code, v_uid);
end;
$$;

revoke execute on function public.get_race_room_state(text) from public, anon;
grant execute on function public.get_race_room_state(text) to authenticated;

create or replace function public.set_race_ready(p_code text, p_ready boolean, p_livery text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_code text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_code, '')));
  v_room public.race_rooms%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  select * into v_room
  from public.race_rooms
  where room_code = v_code
  for update;

  if not found or not private.is_my_race_room(v_code) then
    raise exception 'ROOM_FORBIDDEN' using errcode = '42501';
  end if;
  if v_room.status <> 'waiting' then
    raise exception 'ROOM_NOT_WAITING' using errcode = 'P0001';
  end if;

  update public.race_members
  set is_ready = coalesce(p_ready, false),
      livery_id = case when p_livery in ('surya', 'mayur', 'gulal') then p_livery else livery_id end
  where room_code = v_code
    and user_id = v_uid;

  return private.build_room_state(v_code, v_uid);
end;
$$;

revoke execute on function public.set_race_ready(text, boolean, text) from public, anon;
grant execute on function public.set_race_ready(text, boolean, text) to authenticated;

create or replace function public.start_race_match(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_code       text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_code, '')));
  v_room       public.race_rooms%rowtype;
  v_ready_cnt  integer;
  v_member_cnt integer;
  v_start      timestamptz;
  v_end        timestamptz;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  select * into v_room
  from public.race_rooms
  where room_code = v_code
  for update;

  if not found or not private.is_my_race_room(v_code) then
    raise exception 'ROOM_FORBIDDEN' using errcode = '42501';
  end if;
  if v_room.host_id <> v_uid then
    raise exception 'HOST_ONLY' using errcode = '42501';
  end if;
  if v_room.status <> 'waiting' then
    return private.build_room_state(v_code, v_uid);
  end if;

  select pg_catalog.count(*), pg_catalog.count(*) filter (where is_ready)
    into v_member_cnt, v_ready_cnt
  from public.race_members
  where room_code = v_code;

  if v_member_cnt < 2 then
    raise exception 'NEED_TWO_PLAYERS' using errcode = 'P0001';
  end if;
  if v_ready_cnt < 2 then
    raise exception 'PLAYERS_NOT_READY' using errcode = 'P0001';
  end if;

  v_start := pg_catalog.now() + interval '4 seconds';
  v_end := v_start + pg_catalog.make_interval(secs => v_room.duration_s);

  update public.race_rooms
  set status = 'countdown',
      start_at = v_start,
      end_at = v_end,
      expires_at = v_end + interval '20 minutes'
  where room_code = v_code;

  return private.build_room_state(v_code, v_uid);
end;
$$;

revoke execute on function public.start_race_match(text) from public, anon;
grant execute on function public.start_race_match(text) to authenticated;

create or replace function public.submit_race_result(p_code text, p_score integer, p_round integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_code     text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_code, '')));
  v_room     public.race_rooms%rowtype;
  v_max_pts  integer;
  v_done_cnt integer;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  select * into v_room
  from public.race_rooms
  where room_code = v_code
  for update;

  if not found or not private.is_my_race_room(v_code) then
    raise exception 'ROOM_FORBIDDEN' using errcode = '42501';
  end if;
  if p_round <> v_room.match_round then
    raise exception 'ROUND_MISMATCH' using errcode = 'P0001';
  end if;

  v_max_pts := v_room.duration_s * 300; -- 27,000 for 90s race (sanity bound, NOT cheat-proof)
  if p_score is null or p_score < 0 or p_score > v_max_pts then
    raise exception 'INVALID_SCORE' using errcode = '22023';
  end if;

  -- Strict authoritative end time: reject ANY normal result submission before end_at.
  -- Post-match network grace allows clients to retry briefly after end_at.
  if v_room.status in ('countdown', 'active') and v_room.end_at is not null
     and pg_catalog.now() < v_room.end_at then
    raise exception 'MATCH_NOT_FINISHED' using errcode = 'P0001';
  end if;

  update public.race_members
  set final_score = coalesce(final_score, p_score),
      finished_at = coalesce(finished_at, pg_catalog.now())
  where room_code = v_code
    and user_id = v_uid;

  select pg_catalog.count(*) filter (where final_score is not null or forfeited)
    into v_done_cnt
  from public.race_members
  where room_code = v_code;

  if v_done_cnt >= 2 or (v_room.end_at is not null and pg_catalog.now() >= v_room.end_at + interval '12 seconds') then
    update public.race_rooms
    set status = 'finished'
    where room_code = v_code
      and status in ('countdown', 'active');
  end if;

  return private.build_room_state(v_code, v_uid);
end;
$$;

revoke execute on function public.submit_race_result(text, integer, integer) from public, anon;
grant execute on function public.submit_race_result(text, integer, integer) to authenticated;

create or replace function public.rematch_race_room(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_code       text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_code, '')));
  v_room       public.race_rooms%rowtype;
  v_member_cnt integer;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  select * into v_room
  from public.race_rooms
  where room_code = v_code
  for update;

  if not found or not private.is_my_race_room(v_code) then
    raise exception 'ROOM_FORBIDDEN' using errcode = '42501';
  end if;
  if v_room.host_id <> v_uid then
    raise exception 'HOST_ONLY' using errcode = '42501';
  end if;
  if v_room.status <> 'finished' then
    raise exception 'MATCH_NOT_FINISHED' using errcode = 'P0001';
  end if;

  select pg_catalog.count(*) into v_member_cnt
  from public.race_members
  where room_code = v_code;

  if v_member_cnt < 2 then
    raise exception 'NEED_TWO_PLAYERS' using errcode = 'P0001';
  end if;

  update public.race_rooms
  set status = 'waiting',
      race_seed = private.generate_seed(),
      match_round = match_round + 1,
      start_at = null,
      end_at = null,
      expires_at = pg_catalog.now() + interval '20 minutes'
  where room_code = v_code;

  update public.race_members
  set is_ready = false,
      final_score = null,
      finished_at = null,
      forfeited = false
  where room_code = v_code;

  return private.build_room_state(v_code, v_uid);
end;
$$;

revoke execute on function public.rematch_race_room(text) from public, anon;
grant execute on function public.rematch_race_room(text) to authenticated;

create or replace function public.leave_race_room(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_code text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_code, '')));
  v_room public.race_rooms%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  select * into v_room
  from public.race_rooms
  where room_code = v_code
  for update;

  if not found or not private.is_my_race_room(v_code) then
    return pg_catalog.jsonb_build_object('left', true);
  end if;

  if v_room.status = 'waiting' then
    if v_room.host_id = v_uid then
      update public.race_rooms set status = 'cancelled' where room_code = v_code;
    else
      delete from public.race_members where room_code = v_code and user_id = v_uid;
    end if;
  elsif v_room.status in ('countdown', 'active') then
    update public.race_members
    set forfeited = true,
        finished_at = coalesce(finished_at, pg_catalog.now())
    where room_code = v_code and user_id = v_uid;

    update public.race_rooms set status = 'finished' where room_code = v_code;
  end if;

  return pg_catalog.jsonb_build_object('left', true);
end;
$$;

revoke execute on function public.leave_race_room(text) from public, anon;
grant execute on function public.leave_race_room(text) to authenticated;

-- Optional: Schedule automatic hourly cleanup via pg_cron (if enabled in project):
-- select cron.schedule('cleanup-race-rooms', '0 * * * *',
--   $$delete from public.race_rooms where expires_at < pg_catalog.now() - interval '1 hour';$$);

-- ============================================================================
-- GLOBAL FESTIVAL LEADERBOARD V1 (Additive Section — Beta)
-- Mirrored verbatim in supabase/migrations/20261227_global_leaderboard_v1.sql
-- STATUS: REVIEW & EXECUTE MANUALLY in Supabase SQL Editor before enabling
--         `leaderboardEnabled: true` inside js/supabase-config.js.
-- ============================================================================

create table if not exists public.leaderboard_profiles (
  user_id           uuid primary key,
  display_name      text not null check (display_name ~ '^[A-Za-z0-9_]{3,16}$'),
  display_name_norm text not null unique check (display_name_norm = pg_catalog.lower(display_name)),
  avatar_id         text not null check (avatar_id in (
                      'surya_kite', 'peacock_feather', 'bhogi_flame', 'marigold_star',
                      'muggu_lotus', 'sugarcane_crest', 'diya_glow', 'royal_patang'
                    )),
  created_at        timestamptz not null default pg_catalog.now(),
  updated_at        timestamptz not null default pg_catalog.now()
);

create table if not exists public.leaderboard_runs (
  run_id     uuid primary key default pg_catalog.gen_random_uuid(),
  user_id    uuid not null references public.leaderboard_profiles(user_id) on delete cascade,
  mode       text not null check (mode in ('time_trial', 'survival', 'championship')),
  started_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null,
  submitted  boolean not null default false
);

create index if not exists idx_lb_runs_user_started on public.leaderboard_runs (user_id, started_at desc);

create table if not exists public.leaderboard_submissions (
  id           bigint generated always as identity primary key,
  run_id       uuid not null unique references public.leaderboard_runs(run_id) on delete cascade,
  user_id      uuid not null references public.leaderboard_profiles(user_id) on delete cascade,
  mode         text not null check (mode in ('time_trial', 'survival', 'championship')),
  score        integer not null check (score >= 0 and score <= 120000),
  tokens       integer not null default 0 check (tokens >= 0 and tokens <= 8000),
  duration_ms  integer not null default 0 check (duration_ms >= 0 and duration_ms <= 7200000),
  peak_level   smallint not null default 1 check (peak_level between 1 and 8),
  medal        text check (medal is null or medal in ('bronze', 'silver', 'gold')),
  medal_rank   smallint not null default 0 check (medal_rank between 0 and 3),
  best_round   text check (best_round is null or best_round in ('token_rush', 'combo_master', 'survival_trial', 'grand_finale')),
  round_scores jsonb,
  week_start   date not null,
  completed_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_lb_sub_tt on public.leaderboard_submissions (score desc, tokens desc, completed_at asc) where mode = 'time_trial';
create index if not exists idx_lb_sub_sv on public.leaderboard_submissions (duration_ms desc, score desc, completed_at asc) where mode = 'survival';
create index if not exists idx_lb_sub_ch on public.leaderboard_submissions (score desc, medal_rank desc, completed_at asc) where mode = 'championship';
create index if not exists idx_lb_sub_mode_week_user on public.leaderboard_submissions (mode, week_start, user_id);

alter table public.leaderboard_profiles enable row level security;
alter table public.leaderboard_runs enable row level security;
alter table public.leaderboard_submissions enable row level security;
revoke all on public.leaderboard_profiles from public, anon, authenticated;
revoke all on public.leaderboard_runs from public, anon, authenticated;
revoke all on public.leaderboard_submissions from public, anon, authenticated;

create or replace function private.current_utc_week_start()
returns date language sql stable security definer set search_path = '' as $$
  select pg_catalog.date_trunc('week', pg_catalog.now() at time zone 'UTC')::date;
$$;
revoke execute on function private.current_utc_week_start() from public, anon, authenticated;

create or replace function public.upsert_leaderboard_profile(p_display_name text, p_avatar_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text := pg_catalog.btrim(coalesce(p_display_name, ''));
  v_norm text := pg_catalog.lower(v_name);
  v_row public.leaderboard_profiles%rowtype;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  if v_name !~ '^[A-Za-z0-9_]{3,16}$' then raise exception 'INVALID_DISPLAY_NAME' using errcode = '22023'; end if;
  if p_avatar_id is null or p_avatar_id not in ('surya_kite','peacock_feather','bhogi_flame','marigold_star','muggu_lotus','sugarcane_crest','diya_glow','royal_patang') then
    raise exception 'INVALID_AVATAR' using errcode = '22023';
  end if;
  if exists (select 1 from public.leaderboard_profiles lp where lp.display_name_norm = v_norm and lp.user_id <> v_uid) then
    raise exception 'NAME_TAKEN' using errcode = '23505';
  end if;
  insert into public.leaderboard_profiles (user_id, display_name, display_name_norm, avatar_id)
  values (v_uid, v_name, v_norm, p_avatar_id)
  on conflict (user_id) do update set display_name = excluded.display_name, display_name_norm = excluded.display_name_norm, avatar_id = excluded.avatar_id, updated_at = pg_catalog.now()
  returning * into v_row;
  return pg_catalog.jsonb_build_object('display_name', v_row.display_name, 'avatar_id', v_row.avatar_id, 'created_at', v_row.created_at, 'updated_at', v_row.updated_at);
end; $$;
revoke execute on function public.upsert_leaderboard_profile(text, text) from public, anon;
grant execute on function public.upsert_leaderboard_profile(text, text) to authenticated;

create or replace function public.get_my_leaderboard_profile()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_row public.leaderboard_profiles%rowtype;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  select * into v_row from public.leaderboard_profiles where user_id = v_uid;
  if not found then return pg_catalog.jsonb_build_object('has_profile', false); end if;
  return pg_catalog.jsonb_build_object('has_profile', true, 'display_name', v_row.display_name, 'avatar_id', v_row.avatar_id, 'created_at', v_row.created_at, 'updated_at', v_row.updated_at);
end; $$;
revoke execute on function public.get_my_leaderboard_profile() from public, anon;
grant execute on function public.get_my_leaderboard_profile() to authenticated;

create or replace function public.register_leaderboard_run(p_mode text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_recent integer; v_row public.leaderboard_runs%rowtype; v_ttl interval;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  if p_mode is null or p_mode not in ('time_trial', 'survival', 'championship') then raise exception 'INVALID_MODE' using errcode = '22023'; end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then raise exception 'PROFILE_REQUIRED' using errcode = 'P0001'; end if;
  select pg_catalog.count(*) into v_recent from public.leaderboard_runs where user_id = v_uid and started_at > (pg_catalog.now() - interval '10 minutes');
  if v_recent >= 12 then raise exception 'RATE_LIMITED' using errcode = 'P0001'; end if;
  v_ttl := case when p_mode = 'championship' then interval '48 hours' else interval '4 hours' end;
  insert into public.leaderboard_runs (user_id, mode, expires_at) values (v_uid, p_mode, pg_catalog.now() + v_ttl) returning * into v_row;
  return pg_catalog.jsonb_build_object('run_id', v_row.run_id, 'mode', v_row.mode, 'started_at', v_row.started_at, 'expires_at', v_row.expires_at, 'server_now', pg_catalog.now());
end; $$;
revoke execute on function public.register_leaderboard_run(text) from public, anon;
grant execute on function public.register_leaderboard_run(text) to authenticated;

create or replace function public.submit_leaderboard_score(
  p_run_id uuid, p_mode text, p_score integer, p_tokens integer, p_duration_ms integer,
  p_peak_level smallint default 1, p_round_scores jsonb default null, p_best_round text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid()); v_run public.leaderboard_runs%rowtype; v_now timestamptz := pg_catalog.now();
  v_elapsed_ms double precision; v_recent_sub integer; v_week date := private.current_utc_week_start();
  v_medal text := null; v_medal_rank smallint := 0; v_r1 integer; v_r2 integer; v_r3 integer; v_r4 integer;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  if p_mode is null or p_mode not in ('time_trial', 'survival', 'championship') then raise exception 'INVALID_MODE' using errcode = '22023'; end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then raise exception 'PROFILE_REQUIRED' using errcode = 'P0001'; end if;
  select pg_catalog.count(*) into v_recent_sub from public.leaderboard_submissions where user_id = v_uid and completed_at > (v_now - interval '10 minutes');
  if v_recent_sub >= 10 then raise exception 'RATE_LIMITED' using errcode = 'P0001'; end if;
  select * into v_run from public.leaderboard_runs where run_id = p_run_id for update;
  if not found then raise exception 'RUN_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_run.user_id <> v_uid then raise exception 'RUN_FORBIDDEN' using errcode = '42501'; end if;
  if v_run.mode <> p_mode then raise exception 'MODE_MISMATCH' using errcode = '22023'; end if;
  if v_run.submitted then raise exception 'DUPLICATE_SUBMISSION' using errcode = '23505'; end if;
  if v_run.expires_at < v_now then raise exception 'RUN_EXPIRED' using errcode = 'P0001'; end if;
  v_elapsed_ms := extract(epoch from (v_now - v_run.started_at)) * 1000.0;
  if p_score is null or p_tokens is null or p_duration_ms is null or p_score < 0 or p_tokens < 0 or p_duration_ms < 0 then
    raise exception 'INVALID_SCORE' using errcode = '22023';
  end if;
  if p_mode = 'time_trial' then
    if p_duration_ms < 58000 or p_duration_ms > 65000 then raise exception 'INCOMPLETE_RUN' using errcode = '22023'; end if;
    if v_elapsed_ms < 55000 then raise exception 'RUN_TOO_SHORT' using errcode = 'P0001'; end if;
    if p_tokens > 120 or p_score > 18000 then raise exception 'INVALID_SCORE' using errcode = '22023'; end if;
  elsif p_mode = 'survival' then
    if p_duration_ms < 1000 or p_duration_ms > 7200000 then raise exception 'INVALID_DURATION' using errcode = '22023'; end if;
    if p_duration_ms > (v_elapsed_ms + 5000) then raise exception 'DURATION_MISMATCH' using errcode = 'P0001'; end if;
    if p_peak_level is null or p_peak_level < 1 or p_peak_level > 8 then raise exception 'INVALID_LEVEL' using errcode = '22023'; end if;
    if p_tokens > pg_catalog.ceil(p_duration_ms / 1000.0) + 10 then raise exception 'INVALID_TOKENS' using errcode = '22023'; end if;
    if p_score > (p_tokens * 500) + 500 then raise exception 'INVALID_SCORE' using errcode = '22023'; end if;
  elsif p_mode = 'championship' then
    if p_round_scores is null or pg_catalog.jsonb_typeof(p_round_scores) <> 'object' then raise exception 'INCOMPLETE_CHAMPIONSHIP' using errcode = '22023'; end if;
    if not (p_round_scores ? 'token_rush' and p_round_scores ? 'combo_master' and p_round_scores ? 'survival_trial' and p_round_scores ? 'grand_finale') then
      raise exception 'INCOMPLETE_CHAMPIONSHIP' using errcode = '22023';
    end if;
    if v_elapsed_ms < 190000 then raise exception 'RUN_TOO_SHORT' using errcode = 'P0001'; end if;
    if pg_catalog.jsonb_typeof(p_round_scores -> 'token_rush') <> 'number'
       or pg_catalog.jsonb_typeof(p_round_scores -> 'combo_master') <> 'number'
       or pg_catalog.jsonb_typeof(p_round_scores -> 'survival_trial') <> 'number'
       or pg_catalog.jsonb_typeof(p_round_scores -> 'grand_finale') <> 'number' then
      raise exception 'INVALID_SCORE' using errcode = '22023';
    end if;
    begin
      v_r1 := (p_round_scores ->> 'token_rush')::integer; v_r2 := (p_round_scores ->> 'combo_master')::integer;
      v_r3 := (p_round_scores ->> 'survival_trial')::integer; v_r4 := (p_round_scores ->> 'grand_finale')::integer;
    exception when others then raise exception 'INVALID_SCORE' using errcode = '22023'; end;
    if v_r1 is null or v_r2 is null
       or v_r3 is null or v_r4 is null then
      raise exception 'INVALID_SCORE' using errcode = '22023';
    end if;
    if v_r1 < 0 or v_r1 > 200 or v_r2 < 0 or v_r2 > 200 or v_r3 < 0 or v_r3 > 250 or v_r4 < 0 or v_r4 > 350 or (v_r1+v_r2+v_r3+v_r4) <> p_score or p_score > 1000 then
      raise exception 'INVALID_SCORE' using errcode = '22023';
    end if;
    if p_best_round is not null and p_best_round not in ('token_rush','combo_master','survival_trial','grand_finale') then raise exception 'INVALID_ROUND' using errcode = '22023'; end if;
    if p_score >= 800 then v_medal := 'gold'; v_medal_rank := 3; elsif p_score >= 550 then v_medal := 'silver'; v_medal_rank := 2; else v_medal := 'bronze'; v_medal_rank := 1; end if;
  end if;
  update public.leaderboard_runs set submitted = true where run_id = p_run_id;
  insert into public.leaderboard_submissions (run_id, user_id, mode, score, tokens, duration_ms, peak_level, medal, medal_rank, best_round, round_scores, week_start, completed_at)
  values (p_run_id, v_uid, p_mode, p_score, p_tokens, p_duration_ms, coalesce(p_peak_level, 1), v_medal, v_medal_rank,
    case when p_mode = 'championship' then p_best_round else null end,
    case when p_mode = 'championship' then pg_catalog.jsonb_build_object('token_rush', v_r1, 'combo_master', v_r2, 'survival_trial', v_r3, 'grand_finale', v_r4) else null end,
    v_week, v_now);
  return pg_catalog.jsonb_build_object('accepted', true, 'mode', p_mode, 'score', p_score, 'medal', v_medal, 'week_start', v_week, 'completed_at', v_now);
end; $$;
revoke execute on function public.submit_leaderboard_score(uuid, text, integer, integer, integer, smallint, jsonb, text) from public, anon;
grant execute on function public.submit_leaderboard_score(uuid, text, integer, integer, integer, smallint, jsonb, text) to authenticated;

create or replace function public.get_leaderboard_page(p_mode text, p_period text default 'weekly', p_limit integer default 25, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid()); v_week date := private.current_utc_week_start();
  v_limit integer := least(100, greatest(1, coalesce(p_limit, 25)));
  v_offset integer := least(99, greatest(0, coalesce(p_offset, 0)));
  v_rows jsonb; v_total integer;
begin
  if p_mode is null or p_mode not in ('time_trial', 'survival', 'championship') then raise exception 'INVALID_MODE' using errcode = '22023'; end if;
  if p_period is null or p_period not in ('weekly', 'all_time') then raise exception 'INVALID_PERIOD' using errcode = '22023'; end if;
  with best_per_player as (
    select s.user_id, s.score, s.tokens, s.duration_ms, s.peak_level, s.medal, s.medal_rank, s.best_round, s.completed_at,
      pg_catalog.row_number() over (partition by s.user_id order by
        case when p_mode = 'survival' then s.duration_ms else s.score end desc,
        case when p_mode = 'survival' then s.score when p_mode = 'time_trial' then s.tokens else s.medal_rank end desc,
        s.completed_at asc) as rn
    from public.leaderboard_submissions s
    where s.mode = p_mode and (p_period = 'all_time' or s.week_start = v_week)
  ), ranked as (
    select pg_catalog.row_number() over (order by
        case when p_mode = 'survival' then b.duration_ms else b.score end desc,
        case when p_mode = 'survival' then b.score when p_mode = 'time_trial' then b.tokens else b.medal_rank end desc,
        b.completed_at asc)::integer as rank,
      p.display_name, p.avatar_id, b.score, b.tokens, b.duration_ms, b.peak_level, b.medal, b.best_round, b.completed_at,
      (v_uid is not null and b.user_id = v_uid) as is_me
    from best_per_player b join public.leaderboard_profiles p on p.user_id = b.user_id where b.rn = 1
  )
  select pg_catalog.count(*)::integer,
    coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'rank', r.rank, 'display_name', r.display_name, 'avatar_id', r.avatar_id, 'score', r.score, 'tokens', r.tokens,
      'duration_ms', r.duration_ms, 'peak_level', r.peak_level, 'medal', r.medal, 'best_round', r.best_round,
      'completed_at', r.completed_at, 'is_me', r.is_me) order by r.rank asc)
      from ranked r where r.rank > v_offset and r.rank <= least(100, v_offset + v_limit)), '[]'::jsonb)
  into v_total, v_rows from ranked;
  return pg_catalog.jsonb_build_object('mode', p_mode, 'period', p_period, 'week_start', v_week, 'server_now', pg_catalog.now(), 'total_players', v_total, 'offset', v_offset, 'limit', v_limit, 'rows', v_rows);
end; $$;
revoke execute on function public.get_leaderboard_page(text, text, integer, integer) from public;
grant execute on function public.get_leaderboard_page(text, text, integer, integer) to anon, authenticated;

create or replace function public.get_my_leaderboard_entry(p_mode text, p_period text default 'weekly')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid()); v_week date := private.current_utc_week_start();
  v_prof public.leaderboard_profiles%rowtype; v_me record;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  if p_mode is null or p_mode not in ('time_trial', 'survival', 'championship') then raise exception 'INVALID_MODE' using errcode = '22023'; end if;
  if p_period is null or p_period not in ('weekly', 'all_time') then raise exception 'INVALID_PERIOD' using errcode = '22023'; end if;
  select * into v_prof from public.leaderboard_profiles where user_id = v_uid;
  if not found then return pg_catalog.jsonb_build_object('has_profile', false, 'has_entry', false, 'week_start', v_week, 'server_now', pg_catalog.now()); end if;
  with best_per_player as (
    select s.user_id, s.score, s.tokens, s.duration_ms, s.peak_level, s.medal, s.medal_rank, s.best_round, s.completed_at,
      pg_catalog.row_number() over (partition by s.user_id order by
        case when p_mode = 'survival' then s.duration_ms else s.score end desc,
        case when p_mode = 'survival' then s.score when p_mode = 'time_trial' then s.tokens else s.medal_rank end desc,
        s.completed_at asc) as rn
    from public.leaderboard_submissions s
    where s.mode = p_mode and (p_period = 'all_time' or s.week_start = v_week)
  ), ranked as (
    select pg_catalog.row_number() over (order by
        case when p_mode = 'survival' then b.duration_ms else b.score end desc,
        case when p_mode = 'survival' then b.score when p_mode = 'time_trial' then b.tokens else b.medal_rank end desc,
        b.completed_at asc)::integer as rank, b.*
    from best_per_player b where b.rn = 1
  )
  select
    (select pg_catalog.count(*)::integer from ranked) as total_players,
    r.user_id, r.rank, r.score, r.tokens, r.duration_ms, r.peak_level, r.medal, r.best_round, r.completed_at
  into v_me
  from (select 1) dummy left join ranked r on r.user_id = v_uid;
  if v_me.user_id is null then
    return pg_catalog.jsonb_build_object('has_profile', true, 'display_name', v_prof.display_name, 'avatar_id', v_prof.avatar_id, 'has_entry', false, 'total_players', coalesce(v_me.total_players, 0), 'week_start', v_week, 'server_now', pg_catalog.now());
  end if;
  return pg_catalog.jsonb_build_object('has_profile', true, 'display_name', v_prof.display_name, 'avatar_id', v_prof.avatar_id, 'has_entry', true, 'rank', v_me.rank, 'total_players', coalesce(v_me.total_players, 0), 'score', v_me.score, 'tokens', v_me.tokens, 'duration_ms', v_me.duration_ms, 'peak_level', v_me.peak_level, 'medal', v_me.medal, 'best_round', v_me.best_round, 'completed_at', v_me.completed_at, 'week_start', v_week, 'server_now', pg_catalog.now());
end; $$;
revoke execute on function public.get_my_leaderboard_entry(text, text) from public, anon;
grant execute on function public.get_my_leaderboard_entry(text, text) to authenticated;

-- ============================================================================
-- FRIENDS & RIVALRY SYSTEM V1 (Additive Section — Beta)
-- Mirrored verbatim from supabase/migrations/20261228_friends_rivalry_v1.sql
-- ============================================================================

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ----------------------------------------------------------------------------
-- 1. Tables (all public tables locked by RLS with zero direct client grants)
-- ----------------------------------------------------------------------------

-- A. Friend requests (mutual uniqueness enforced for pending pairs)
create table if not exists public.player_friend_requests (
  request_id   uuid primary key default pg_catalog.gen_random_uuid(),
  requester_id uuid not null references public.leaderboard_profiles(user_id) on delete cascade,
  recipient_id uuid not null references public.leaderboard_profiles(user_id) on delete cascade,
  status       text not null default 'pending'
               check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at   timestamptz not null default pg_catalog.now(),
  updated_at   timestamptz not null default pg_catalog.now(),
  check (requester_id <> recipient_id)
);

create unique index if not exists idx_pfr_unique_pending_pair
  on public.player_friend_requests (least(requester_id, recipient_id), greatest(requester_id, recipient_id))
  where status = 'pending';

create index if not exists idx_pfr_recipient_status
  on public.player_friend_requests (recipient_id, status, created_at desc);

create index if not exists idx_pfr_requester_status
  on public.player_friend_requests (requester_id, status, created_at desc);

-- B. Mutual friendships (canonical pair user_low < user_high prevents duplicates)
create table if not exists public.player_friendships (
  user_low   uuid not null references public.leaderboard_profiles(user_id) on delete cascade,
  user_high  uuid not null references public.leaderboard_profiles(user_id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (user_low, user_high),
  check (user_low < user_high)
);

create index if not exists idx_pf_user_high
  on public.player_friendships (user_high, user_low);

-- C. Player blocks (enforced bidirectionally by helpers & RPCs)
create table if not exists public.player_blocks (
  blocker_id uuid not null references public.leaderboard_profiles(user_id) on delete cascade,
  blocked_id uuid not null references public.leaderboard_profiles(user_id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index if not exists idx_pb_blocked
  on public.player_blocks (blocked_id, blocker_id);

-- D. Friend race invitations tied to genuine active Online Kite Race rooms
create table if not exists public.friend_race_invites (
  invite_id  uuid primary key default pg_catalog.gen_random_uuid(),
  inviter_id uuid not null references public.leaderboard_profiles(user_id) on delete cascade,
  invitee_id uuid not null references public.leaderboard_profiles(user_id) on delete cascade,
  room_code  text not null references public.race_rooms(room_code) on delete cascade,
  status     text not null default 'pending'
             check (status in ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
  created_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null,
  updated_at timestamptz not null default pg_catalog.now(),
  check (inviter_id <> invitee_id)
);

create unique index if not exists idx_fri_unique_pending_room_invitee
  on public.friend_race_invites (room_code, invitee_id)
  where status = 'pending';

create index if not exists idx_fri_invitee_status
  on public.friend_race_invites (invitee_id, status, expires_at desc);

create index if not exists idx_fri_inviter_status
  on public.friend_race_invites (inviter_id, status, created_at desc);

-- Private search rate-limit log (NOT in public schema, zero client grants)
create table if not exists private.friend_search_events (
  id          bigint generated always as identity primary key,
  user_id     uuid not null,
  searched_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_fse_user_time
  on private.friend_search_events (user_id, searched_at desc);

alter table private.friend_search_events enable row level security;
revoke all on private.friend_search_events from public, anon, authenticated;

-- Strict Row Level Security: NO direct client access on any new public table
alter table public.player_friend_requests enable row level security;
alter table public.player_friendships enable row level security;
alter table public.player_blocks enable row level security;
alter table public.friend_race_invites enable row level security;

revoke all on public.player_friend_requests from public, anon, authenticated;
revoke all on public.player_friendships from public, anon, authenticated;
revoke all on public.player_blocks from public, anon, authenticated;
revoke all on public.friend_race_invites from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Private helpers (ungranted to public/anon/authenticated)
-- ----------------------------------------------------------------------------

create or replace function private.are_friends(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.player_friendships pf
    where pf.user_low = least(p_a, p_b)
      and pf.user_high = greatest(p_a, p_b)
  );
$$;

revoke execute on function private.are_friends(uuid, uuid) from public, anon, authenticated;

create or replace function private.is_blocked_either_way(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.player_blocks pb
    where (pb.blocker_id = p_a and pb.blocked_id = p_b)
       or (pb.blocker_id = p_b and pb.blocked_id = p_a)
  );
$$;

revoke execute on function private.is_blocked_either_way(uuid, uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Public SECURITY DEFINER RPCs (zero raw user_id UUIDs returned)
-- ----------------------------------------------------------------------------

-- RPC 1: Exact normalized nickname search (rate-limited, never browses directory)
create or replace function public.search_friend_candidates(p_query text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_now      timestamptz := pg_catalog.now();
  v_q        text := pg_catalog.btrim(coalesce(p_query, ''));
  v_norm     text := pg_catalog.lower(v_q);
  v_recent   integer;
  v_target   public.leaderboard_profiles%rowtype;
  v_rel      text := 'none';
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;

  -- Bounded opportunistic cleanup of old rate-limit rows
  delete from private.friend_search_events
  where id in (
    select id from private.friend_search_events
    where searched_at < (v_now - interval '1 hour')
    limit 50
  );

  select pg_catalog.count(*) into v_recent
  from private.friend_search_events
  where user_id = v_uid
    and searched_at > (v_now - interval '10 minutes');

  if v_recent >= 30 then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  insert into private.friend_search_events (user_id, searched_at)
  values (v_uid, v_now);

  -- Invalid nicknames return safe empty result rather than probing hints
  if v_q !~ '^[A-Za-z0-9_]{3,16}$' then
    return pg_catalog.jsonb_build_object('found', false);
  end if;

  select * into v_target
  from public.leaderboard_profiles
  where display_name_norm = v_norm
    and user_id <> v_uid;

  if not found or private.is_blocked_either_way(v_uid, v_target.user_id) then
    return pg_catalog.jsonb_build_object('found', false);
  end if;

  if private.are_friends(v_uid, v_target.user_id) then
    v_rel := 'friends';
  elsif exists (
    select 1 from public.player_friend_requests
    where requester_id = v_uid and recipient_id = v_target.user_id and status = 'pending'
  ) then
    v_rel := 'pending_sent';
  elsif exists (
    select 1 from public.player_friend_requests
    where requester_id = v_target.user_id and recipient_id = v_uid and status = 'pending'
  ) then
    v_rel := 'pending_received';
  end if;

  return pg_catalog.jsonb_build_object(
    'found',        true,
    'display_name', v_target.display_name,
    'avatar_id',    v_target.avatar_id,
    'relation',     v_rel
  );
end;
$$;

revoke execute on function public.search_friend_candidates(text) from public, anon;
grant execute on function public.search_friend_candidates(text) to authenticated;

-- RPC 2: Send friend request by exact display name (serialized per canonical pair)
create or replace function public.send_friend_request(p_target_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_now      timestamptz := pg_catalog.now();
  v_name     text := pg_catalog.btrim(coalesce(p_target_name, ''));
  v_norm     text := pg_catalog.lower(v_name);
  v_recent   integer;
  v_target   public.leaderboard_profiles%rowtype;
  v_req      public.player_friend_requests%rowtype;
  v_pair_key bigint;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;
  if v_name !~ '^[A-Za-z0-9_]{3,16}$' then
    raise exception 'PLAYER_UNAVAILABLE' using errcode = 'P0002';
  end if;

  select pg_catalog.count(*) into v_recent
  from public.player_friend_requests
  where requester_id = v_uid
    and created_at > (v_now - interval '10 minutes');

  if v_recent >= 15 then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  select * into v_target
  from public.leaderboard_profiles
  where display_name_norm = v_norm;

  if not found then
    raise exception 'PLAYER_UNAVAILABLE' using errcode = 'P0002';
  end if;
  if v_target.user_id = v_uid then
    raise exception 'CANNOT_REQUEST_SELF' using errcode = '22023';
  end if;
  if private.is_blocked_either_way(v_uid, v_target.user_id) then
    raise exception 'PLAYER_UNAVAILABLE' using errcode = 'P0001';
  end if;

  -- Serialize simultaneous requests in opposite directions for the same pair
  v_pair_key := pg_catalog.hashtextextended(
    least(v_uid, v_target.user_id)::text || ':' || greatest(v_uid, v_target.user_id)::text,
    0
  );
  perform pg_catalog.pg_advisory_xact_lock(v_pair_key);

  if private.are_friends(v_uid, v_target.user_id) then
    raise exception 'ALREADY_FRIENDS' using errcode = '23505';
  end if;
  if exists (
    select 1 from public.player_friend_requests
    where least(requester_id, recipient_id) = least(v_uid, v_target.user_id)
      and greatest(requester_id, recipient_id) = greatest(v_uid, v_target.user_id)
      and status = 'pending'
  ) then
    raise exception 'DUPLICATE_REQUEST' using errcode = '23505';
  end if;

  insert into public.player_friend_requests (requester_id, recipient_id, status, created_at, updated_at)
  values (v_uid, v_target.user_id, 'pending', v_now, v_now)
  returning * into v_req;

  return pg_catalog.jsonb_build_object(
    'request_id',   v_req.request_id,
    'display_name', v_target.display_name,
    'avatar_id',    v_target.avatar_id,
    'status',       v_req.status,
    'created_at',   v_req.created_at
  );
end;
$$;

revoke execute on function public.send_friend_request(text) from public, anon;
grant execute on function public.send_friend_request(text) to authenticated;

-- RPC 3: Fetch caller's incoming and outgoing pending friend requests
create or replace function public.get_friend_requests()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_incoming jsonb;
  v_outgoing jsonb;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;

  select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'request_id',   r.request_id,
      'display_name', p.display_name,
      'avatar_id',    p.avatar_id,
      'status',       r.status,
      'created_at',   r.created_at
    ) order by r.created_at desc
  ), '[]'::jsonb)
  into v_incoming
  from public.player_friend_requests r
  join public.leaderboard_profiles p on p.user_id = r.requester_id
  where r.recipient_id = v_uid
    and r.status = 'pending'
    and not private.is_blocked_either_way(v_uid, r.requester_id);

  select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'request_id',   r.request_id,
      'display_name', p.display_name,
      'avatar_id',    p.avatar_id,
      'status',       r.status,
      'created_at',   r.created_at
    ) order by r.created_at desc
  ), '[]'::jsonb)
  into v_outgoing
  from public.player_friend_requests r
  join public.leaderboard_profiles p on p.user_id = r.recipient_id
  where r.requester_id = v_uid
    and r.status = 'pending'
    and not private.is_blocked_either_way(v_uid, r.recipient_id);

  return pg_catalog.jsonb_build_object(
    'incoming',       v_incoming,
    'outgoing',       v_outgoing,
    'incoming_count', pg_catalog.jsonb_array_length(v_incoming)
  );
end;
$$;

revoke execute on function public.get_friend_requests() from public, anon;
grant execute on function public.get_friend_requests() to authenticated;

-- RPC 4: Respond to friend request (accept/decline recipient-only; cancel requester-only)
create or replace function public.respond_friend_request(p_request_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_now    timestamptz := pg_catalog.now();
  v_req    public.player_friend_requests%rowtype;
  v_target uuid;
  v_status text;
  v_prof   public.leaderboard_profiles%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;
  if p_action is null or p_action not in ('accept', 'decline', 'cancel') then
    raise exception 'INVALID_ACTION' using errcode = '22023';
  end if;
  if p_request_id is null then
    raise exception 'REQUEST_NOT_FOUND' using errcode = 'P0002';
  end if;

  select * into v_req
  from public.player_friend_requests
  where request_id = p_request_id
  for update;

  if not found then
    raise exception 'REQUEST_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_req.requester_id <> v_uid and v_req.recipient_id <> v_uid then
    raise exception 'REQUEST_FORBIDDEN' using errcode = '42501';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'REQUEST_NOT_PENDING' using errcode = 'P0001';
  end if;

  if p_action in ('accept', 'decline') and v_req.recipient_id <> v_uid then
    raise exception 'RECIPIENT_ONLY' using errcode = '42501';
  end if;
  if p_action = 'cancel' and v_req.requester_id <> v_uid then
    raise exception 'REQUESTER_ONLY' using errcode = '42501';
  end if;

  v_target := case when v_req.requester_id = v_uid then v_req.recipient_id else v_req.requester_id end;
  if p_action = 'accept' then
    if private.is_blocked_either_way(v_uid, v_target) then
      raise exception 'PLAYER_UNAVAILABLE' using errcode = 'P0001';
    end if;
    v_status := 'accepted';
    insert into public.player_friendships (user_low, user_high, created_at)
    values (least(v_uid, v_target), greatest(v_uid, v_target), v_now)
    on conflict (user_low, user_high) do nothing;
  elsif p_action = 'decline' then
    v_status := 'declined';
  else
    v_status := 'cancelled';
  end if;

  update public.player_friend_requests
  set status = v_status,
      updated_at = v_now
  where request_id = v_req.request_id;

  select * into v_prof
  from public.leaderboard_profiles
  where user_id = v_target;

  return pg_catalog.jsonb_build_object(
    'request_id',   v_req.request_id,
    'status',       v_status,
    'display_name', v_prof.display_name,
    'avatar_id',    v_prof.avatar_id
  );
end;
$$;

revoke execute on function public.respond_friend_request(uuid, text) from public, anon;
grant execute on function public.respond_friend_request(uuid, text) to authenticated;

-- RPC 5: Get caller's mutual friends list and caller's own block list
create or replace function public.get_friends()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_friends jsonb;
  v_blocked jsonb;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;

  select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'display_name', p.display_name,
      'avatar_id',    p.avatar_id,
      'since',        f.created_at
    ) order by p.display_name_norm asc
  ), '[]'::jsonb)
  into v_friends
  from (
    select
      case when user_low = v_uid then user_high else user_low end as friend_id,
      created_at
    from public.player_friendships
    where user_low = v_uid or user_high = v_uid
  ) f
  join public.leaderboard_profiles p on p.user_id = f.friend_id
  where not private.is_blocked_either_way(v_uid, f.friend_id);

  select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'display_name', p.display_name,
      'avatar_id',    p.avatar_id,
      'created_at',   b.created_at
    ) order by b.created_at desc
  ), '[]'::jsonb)
  into v_blocked
  from public.player_blocks b
  join public.leaderboard_profiles p on p.user_id = b.blocked_id
  where b.blocker_id = v_uid;

  return pg_catalog.jsonb_build_object(
    'friends', v_friends,
    'blocked', v_blocked,
    'count',   pg_catalog.jsonb_array_length(v_friends)
  );
end;
$$;

revoke execute on function public.get_friends() from public, anon;
grant execute on function public.get_friends() to authenticated;

-- RPC 6: Remove an existing mutual friend (also cancels pending invites between pair)
create or replace function public.remove_friend(p_friend_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_now     timestamptz := pg_catalog.now();
  v_name    text := pg_catalog.btrim(coalesce(p_friend_name, ''));
  v_norm    text := pg_catalog.lower(v_name);
  v_target  public.leaderboard_profiles%rowtype;
  v_deleted integer;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;

  select * into v_target
  from public.leaderboard_profiles
  where display_name_norm = v_norm;

  if not found or v_target.user_id = v_uid then
    raise exception 'NOT_FRIENDS' using errcode = 'P0002';
  end if;

  delete from public.player_friendships
  where user_low = least(v_uid, v_target.user_id)
    and user_high = greatest(v_uid, v_target.user_id);

  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then
    raise exception 'NOT_FRIENDS' using errcode = 'P0002';
  end if;

  update public.friend_race_invites
  set status = 'cancelled',
      updated_at = v_now
  where status = 'pending'
    and ((inviter_id = v_uid and invitee_id = v_target.user_id)
      or (inviter_id = v_target.user_id and invitee_id = v_uid));

  return pg_catalog.jsonb_build_object(
    'removed',      true,
    'display_name', v_target.display_name
  );
end;
$$;

revoke execute on function public.remove_friend(text) from public, anon;
grant execute on function public.remove_friend(text) to authenticated;

-- RPC 7: Block player (removes friendship & cancels pending requests/invites both ways)
create or replace function public.block_player(p_target_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_now    timestamptz := pg_catalog.now();
  v_name   text := pg_catalog.btrim(coalesce(p_target_name, ''));
  v_norm   text := pg_catalog.lower(v_name);
  v_target public.leaderboard_profiles%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;

  select * into v_target
  from public.leaderboard_profiles
  where display_name_norm = v_norm;

  if not found then
    raise exception 'PLAYER_UNAVAILABLE' using errcode = 'P0002';
  end if;
  if v_target.user_id = v_uid then
    raise exception 'CANNOT_BLOCK_SELF' using errcode = '22023';
  end if;

  insert into public.player_blocks (blocker_id, blocked_id, created_at)
  values (v_uid, v_target.user_id, v_now)
  on conflict (blocker_id, blocked_id) do nothing;

  delete from public.player_friendships
  where user_low = least(v_uid, v_target.user_id)
    and user_high = greatest(v_uid, v_target.user_id);

  update public.player_friend_requests
  set status = 'cancelled',
      updated_at = v_now
  where status = 'pending'
    and ((requester_id = v_uid and recipient_id = v_target.user_id)
      or (requester_id = v_target.user_id and recipient_id = v_uid));

  update public.friend_race_invites
  set status = 'cancelled',
      updated_at = v_now
  where status = 'pending'
    and ((inviter_id = v_uid and invitee_id = v_target.user_id)
      or (inviter_id = v_target.user_id and invitee_id = v_uid));

  return pg_catalog.jsonb_build_object(
    'blocked',      true,
    'display_name', v_target.display_name
  );
end;
$$;

revoke execute on function public.block_player(text) from public, anon;
grant execute on function public.block_player(text) to authenticated;

-- RPC 8: Unblock a player previously blocked by caller
create or replace function public.unblock_player(p_target_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_name    text := pg_catalog.btrim(coalesce(p_target_name, ''));
  v_norm    text := pg_catalog.lower(v_name);
  v_target  public.leaderboard_profiles%rowtype;
  v_deleted integer;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;

  select * into v_target
  from public.leaderboard_profiles
  where display_name_norm = v_norm;

  if not found then
    raise exception 'NOT_BLOCKED' using errcode = 'P0002';
  end if;

  delete from public.player_blocks
  where blocker_id = v_uid
    and blocked_id = v_target.user_id;

  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then
    raise exception 'NOT_BLOCKED' using errcode = 'P0002';
  end if;

  return pg_catalog.jsonb_build_object(
    'unblocked',    true,
    'display_name', v_target.display_name
  );
end;
$$;

revoke execute on function public.unblock_player(text) from public, anon;
grant execute on function public.unblock_player(text) to authenticated;

-- RPC 9: Friends Leaderboard (exact Global Leaderboard metrics & tiebreakers)
create or replace function public.get_friends_leaderboard(
  p_mode   text,
  p_period text default 'weekly'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_week          date := private.current_utc_week_start();
  v_total_friends integer;
  v_total_ranked  integer;
  v_my_rank       integer;
  v_rows          jsonb;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;
  if p_mode is null or p_mode not in ('time_trial', 'survival', 'championship') then
    raise exception 'INVALID_MODE' using errcode = '22023';
  end if;
  if p_period is null or p_period not in ('weekly', 'all_time') then
    raise exception 'INVALID_PERIOD' using errcode = '22023';
  end if;

  select pg_catalog.count(*)::integer into v_total_friends
  from (
    select case when user_low = v_uid then user_high else user_low end as fid
    from public.player_friendships
    where user_low = v_uid or user_high = v_uid
  ) f
  where not private.is_blocked_either_way(v_uid, f.fid);

  with circle as (
    select v_uid as user_id
    union
    select case when user_low = v_uid then user_high else user_low end as user_id
    from public.player_friendships
    where user_low = v_uid or user_high = v_uid
  ),
  active_circle as (
    select c.user_id
    from circle c
    where c.user_id = v_uid
       or not private.is_blocked_either_way(v_uid, c.user_id)
  ),
  best_per_player as (
    select
      s.user_id, s.score, s.tokens, s.duration_ms, s.peak_level,
      s.medal, s.medal_rank, s.best_round, s.completed_at,
      pg_catalog.row_number() over (
        partition by s.user_id
        order by
          case when p_mode = 'survival' then s.duration_ms else s.score end desc,
          case when p_mode = 'survival' then s.score when p_mode = 'time_trial' then s.tokens else s.medal_rank end desc,
          s.completed_at asc
      ) as rn
    from public.leaderboard_submissions s
    join active_circle ac on ac.user_id = s.user_id
    where s.mode = p_mode
      and (p_period = 'all_time' or s.week_start = v_week)
  ),
  ranked as (
    select
      pg_catalog.row_number() over (
        order by
          case when p_mode = 'survival' then b.duration_ms else b.score end desc,
          case when p_mode = 'survival' then b.score when p_mode = 'time_trial' then b.tokens else b.medal_rank end desc,
          b.completed_at asc
      )::integer as rank,
      b.user_id,
      p.display_name,
      p.avatar_id,
      b.score,
      b.tokens,
      b.duration_ms,
      b.peak_level,
      b.medal,
      b.best_round,
      b.completed_at,
      (b.user_id = v_uid) as is_me
    from best_per_player b
    join public.leaderboard_profiles p on p.user_id = b.user_id
    where b.rn = 1
  )
  select
    pg_catalog.count(*)::integer,
    (select r2.rank from ranked r2 where r2.is_me limit 1),
    coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'rank',         r.rank,
          'display_name', r.display_name,
          'avatar_id',    r.avatar_id,
          'score',        r.score,
          'tokens',       r.tokens,
          'duration_ms',  r.duration_ms,
          'peak_level',   r.peak_level,
          'medal',        r.medal,
          'best_round',   r.best_round,
          'completed_at', r.completed_at,
          'is_me',        r.is_me
        ) order by r.rank asc
      )
      from ranked r
    ), '[]'::jsonb)
  into v_total_ranked, v_my_rank, v_rows
  from ranked;

  return pg_catalog.jsonb_build_object(
    'mode',          p_mode,
    'period',        p_period,
    'week_start',    case when p_period = 'weekly' then v_week else null end,
    'total_friends', coalesce(v_total_friends, 0),
    'total_ranked',  coalesce(v_total_ranked, 0),
    'my_rank',       v_my_rank,
    'rows',          v_rows
  );
end;
$$;

revoke execute on function public.get_friends_leaderboard(text, text) from public, anon;
grant execute on function public.get_friends_leaderboard(text, text) to authenticated;

-- RPC 10: Closest rivalry summary derived strictly from real submissions
create or replace function public.get_my_rivalry_summary(p_period text default 'weekly')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid           uuid := (select auth.uid());
  v_week          date := private.current_utc_week_start();
  v_modes         text[] := array['time_trial', 'survival', 'championship'];
  v_mode          text;
  v_items         jsonb := '[]'::jsonb;
  v_closest       jsonb := null;
  v_best_rel_gap  double precision := null;
  v_me            record;
  v_rival         record;
  v_total_ranked  integer;
  v_my_metric     bigint;
  v_rv_metric     bigint;
  v_delta         bigint;
  v_status        text;
  v_entry         jsonb;
  v_rel_gap       double precision;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;
  if p_period is null or p_period not in ('weekly', 'all_time') then
    raise exception 'INVALID_PERIOD' using errcode = '22023';
  end if;

  foreach v_mode in array v_modes loop
    with circle as (
      select v_uid as user_id
      union
      select case when user_low = v_uid then user_high else user_low end as user_id
      from public.player_friendships
      where user_low = v_uid or user_high = v_uid
    ),
    active_circle as (
      select c.user_id
      from circle c
      where c.user_id = v_uid
         or not private.is_blocked_either_way(v_uid, c.user_id)
    ),
    best_per_player as (
      select
        s.user_id, s.score, s.tokens, s.duration_ms, s.medal_rank, s.completed_at,
        pg_catalog.row_number() over (
          partition by s.user_id
          order by
            case when v_mode = 'survival' then s.duration_ms else s.score end desc,
            case when v_mode = 'survival' then s.score when v_mode = 'time_trial' then s.tokens else s.medal_rank end desc,
            s.completed_at asc
        ) as rn
      from public.leaderboard_submissions s
      join active_circle ac on ac.user_id = s.user_id
      where s.mode = v_mode
        and (p_period = 'all_time' or s.week_start = v_week)
    ),
    ranked as (
      select
        pg_catalog.row_number() over (
          order by
            case when v_mode = 'survival' then b.duration_ms else b.score end desc,
            case when v_mode = 'survival' then b.score when v_mode = 'time_trial' then b.tokens else b.medal_rank end desc,
            b.completed_at asc
        )::integer as rank,
        b.user_id,
        p.display_name,
        p.avatar_id,
        b.score,
        b.tokens,
        b.duration_ms,
        b.medal_rank,
        (b.user_id = v_uid) as is_me
      from best_per_player b
      join public.leaderboard_profiles p on p.user_id = b.user_id
      where b.rn = 1
    )
    select pg_catalog.count(*)::integer into v_total_ranked from ranked;

    select r.* into v_me
    from (
      with circle as (
        select v_uid as user_id
        union
        select case when user_low = v_uid then user_high else user_low end as user_id
        from public.player_friendships
        where user_low = v_uid or user_high = v_uid
      ),
      active_circle as (
        select c.user_id from circle c
        where c.user_id = v_uid or not private.is_blocked_either_way(v_uid, c.user_id)
      ),
      best_per_player as (
        select
          s.user_id, s.score, s.tokens, s.duration_ms, s.medal_rank, s.completed_at,
          pg_catalog.row_number() over (
            partition by s.user_id
            order by
              case when v_mode = 'survival' then s.duration_ms else s.score end desc,
              case when v_mode = 'survival' then s.score when v_mode = 'time_trial' then s.tokens else s.medal_rank end desc,
              s.completed_at asc
          ) as rn
        from public.leaderboard_submissions s
        join active_circle ac on ac.user_id = s.user_id
        where s.mode = v_mode
          and (p_period = 'all_time' or s.week_start = v_week)
      )
      select
        pg_catalog.row_number() over (
          order by
            case when v_mode = 'survival' then b.duration_ms else b.score end desc,
            case when v_mode = 'survival' then b.score when v_mode = 'time_trial' then b.tokens else b.medal_rank end desc,
            b.completed_at asc
        )::integer as rank,
        b.user_id, b.score, b.duration_ms
      from best_per_player b
      where b.rn = 1
    ) r
    where r.user_id = v_uid;

    if found then
      v_my_metric := case when v_mode = 'survival' then v_me.duration_ms else v_me.score end;
      select r.* into v_rival
      from (
        with circle as (
          select case when user_low = v_uid then user_high else user_low end as user_id
          from public.player_friendships
          where user_low = v_uid or user_high = v_uid
        ),
        active_circle as (
          select c.user_id from circle c
          where not private.is_blocked_either_way(v_uid, c.user_id)
        ),
        best_per_player as (
          select
            s.user_id, s.score, s.duration_ms, s.tokens, s.medal_rank, s.completed_at,
            pg_catalog.row_number() over (
              partition by s.user_id
              order by
                case when v_mode = 'survival' then s.duration_ms else s.score end desc,
                case when v_mode = 'survival' then s.score when v_mode = 'time_trial' then s.tokens else s.medal_rank end desc,
                s.completed_at asc
            ) as rn
          from public.leaderboard_submissions s
          join active_circle ac on ac.user_id = s.user_id
          where s.mode = v_mode
            and (p_period = 'all_time' or s.week_start = v_week)
        )
        select p.display_name, p.avatar_id, b.score, b.duration_ms,
               case when v_mode = 'survival' then b.duration_ms else b.score end as metric
        from best_per_player b
        join public.leaderboard_profiles p on p.user_id = b.user_id
        where b.rn = 1
      ) r
      order by pg_catalog.abs(r.metric - v_my_metric) asc, (r.metric > v_my_metric) desc, r.display_name asc
      limit 1;

      if found then
        v_rv_metric := v_rival.metric;
        v_delta := pg_catalog.abs(v_rv_metric - v_my_metric);
        v_status := case
          when v_my_metric > v_rv_metric then 'ahead'
          when v_my_metric < v_rv_metric then 'behind'
          else 'tied'
        end;
        v_entry := pg_catalog.jsonb_build_object(
          'mode',            v_mode,
          'has_rival',       true,
          'status',          v_status,
          'my_rank',         v_me.rank,
          'total_ranked',    coalesce(v_total_ranked, 0),
          'my_best',         v_my_metric,
          'rival_best',      v_rv_metric,
          'delta',           v_delta,
          'rival_name',      v_rival.display_name,
          'rival_avatar_id', v_rival.avatar_id
        );
        v_rel_gap := case
          when greatest(v_my_metric, v_rv_metric) > 0
            then v_delta::double precision / greatest(v_my_metric, v_rv_metric)::double precision
          else 0
        end;
        if v_best_rel_gap is null or v_rel_gap < v_best_rel_gap then
          v_best_rel_gap := v_rel_gap;
          v_closest := v_entry;
        end if;
        v_items := v_items || pg_catalog.jsonb_build_array(v_entry);
      end if;
    else
      -- Caller unranked in this mode; surface leading friend only if one actually exists
      select r.* into v_rival
      from (
        with circle as (
          select case when user_low = v_uid then user_high else user_low end as user_id
          from public.player_friendships
          where user_low = v_uid or user_high = v_uid
        ),
        active_circle as (
          select c.user_id from circle c
          where not private.is_blocked_either_way(v_uid, c.user_id)
        ),
        best_per_player as (
          select
            s.user_id, s.score, s.duration_ms, s.tokens, s.medal_rank, s.completed_at,
            pg_catalog.row_number() over (
              partition by s.user_id
              order by
                case when v_mode = 'survival' then s.duration_ms else s.score end desc,
                case when v_mode = 'survival' then s.score when v_mode = 'time_trial' then s.tokens else s.medal_rank end desc,
                s.completed_at asc
            ) as rn
          from public.leaderboard_submissions s
          join active_circle ac on ac.user_id = s.user_id
          where s.mode = v_mode
            and (p_period = 'all_time' or s.week_start = v_week)
        )
        select p.display_name, p.avatar_id,
               case when v_mode = 'survival' then b.duration_ms else b.score end as metric
        from best_per_player b
        join public.leaderboard_profiles p on p.user_id = b.user_id
        where b.rn = 1
        order by metric desc, b.completed_at asc
        limit 1
      ) r;

      if found then
        v_entry := pg_catalog.jsonb_build_object(
          'mode',            v_mode,
          'has_rival',       true,
          'status',          'unranked',
          'my_rank',         null,
          'total_ranked',    coalesce(v_total_ranked, 0),
          'my_best',         null,
          'rival_best',      v_rival.metric,
          'delta',           v_rival.metric,
          'rival_name',      v_rival.display_name,
          'rival_avatar_id', v_rival.avatar_id
        );
        v_items := v_items || pg_catalog.jsonb_build_array(v_entry);
      end if;
    end if;
  end loop;

  return pg_catalog.jsonb_build_object(
    'period',        p_period,
    'week_start',    case when p_period = 'weekly' then v_week else null end,
    'closest_rival', v_closest,
    'categories',    v_items
  );
end;
$$;

revoke execute on function public.get_my_rivalry_summary(text) from public, anon;
grant execute on function public.get_my_rivalry_summary(text) to authenticated;

-- RPC 11: Create friend race invitation tied to an active waiting race_rooms row
create or replace function public.create_friend_race_invite(
  p_friend_name text,
  p_room_code   text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_now        timestamptz := pg_catalog.now();
  v_name       text := pg_catalog.btrim(coalesce(p_friend_name, ''));
  v_norm       text := pg_catalog.lower(v_name);
  v_code       text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_room_code, '')));
  v_target     public.leaderboard_profiles%rowtype;
  v_room       public.race_rooms%rowtype;
  v_member_cnt integer;
  v_recent     integer;
  v_inv        public.friend_race_invites%rowtype;
  v_exp        timestamptz;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;
  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'INVALID_CODE' using errcode = '22023';
  end if;

  select pg_catalog.count(*) into v_recent
  from public.friend_race_invites
  where inviter_id = v_uid
    and created_at > (v_now - interval '10 minutes');

  if v_recent >= 12 then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  select * into v_target
  from public.leaderboard_profiles
  where display_name_norm = v_norm;

  if not found or v_target.user_id = v_uid then
    raise exception 'NOT_FRIENDS' using errcode = 'P0001';
  end if;
  if private.is_blocked_either_way(v_uid, v_target.user_id) then
    raise exception 'PLAYER_UNAVAILABLE' using errcode = 'P0001';
  end if;
  if not private.are_friends(v_uid, v_target.user_id) then
    raise exception 'NOT_FRIENDS' using errcode = 'P0001';
  end if;

  select * into v_room
  from public.race_rooms
  where room_code = v_code
  for update;

  if not found or v_room.status <> 'waiting' or v_room.expires_at <= v_now then
    raise exception 'ROOM_UNAVAILABLE' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.race_members
    where room_code = v_code and user_id = v_uid
  ) then
    raise exception 'ROOM_FORBIDDEN' using errcode = '42501';
  end if;

  select pg_catalog.count(*) into v_member_cnt
  from public.race_members
  where room_code = v_code;

  if v_member_cnt >= 2 then
    raise exception 'ROOM_FULL' using errcode = 'P0001';
  end if;

  -- Mark any expired pending invite for this room/friend before checking uniqueness
  update public.friend_race_invites
  set status = 'expired',
      updated_at = v_now
  where room_code = v_code
    and invitee_id = v_target.user_id
    and status = 'pending'
    and expires_at <= v_now;

  if exists (
    select 1 from public.friend_race_invites
    where room_code = v_code
      and invitee_id = v_target.user_id
      and status = 'pending'
      and expires_at > v_now
  ) then
    raise exception 'DUPLICATE_INVITE' using errcode = '23505';
  end if;

  v_exp := least(v_room.expires_at, v_now + interval '10 minutes');

  insert into public.friend_race_invites (inviter_id, invitee_id, room_code, status, created_at, expires_at, updated_at)
  values (v_uid, v_target.user_id, v_code, 'pending', v_now, v_exp, v_now)
  returning * into v_inv;

  return pg_catalog.jsonb_build_object(
    'invite_id',    v_inv.invite_id,
    'display_name', v_target.display_name,
    'avatar_id',    v_target.avatar_id,
    'room_code',    v_inv.room_code,
    'status',       v_inv.status,
    'expires_at',   v_inv.expires_at
  );
end;
$$;

revoke execute on function public.create_friend_race_invite(text, text) from public, anon;
grant execute on function public.create_friend_race_invite(text, text) to authenticated;

-- RPC 12: Fetch caller's active incoming & outgoing race invitations
create or replace function public.get_friend_race_invites()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_now      timestamptz := pg_catalog.now();
  v_incoming jsonb;
  v_outgoing jsonb;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;

  select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'invite_id',    i.invite_id,
      'display_name', p.display_name,
      'avatar_id',    p.avatar_id,
      'room_code',    i.room_code,
      'status',       i.status,
      'created_at',   i.created_at,
      'expires_at',   i.expires_at
    ) order by i.created_at desc
  ), '[]'::jsonb)
  into v_incoming
  from public.friend_race_invites i
  join public.leaderboard_profiles p on p.user_id = i.inviter_id
  join public.race_rooms r on r.room_code = i.room_code
  where i.invitee_id = v_uid
    and i.status = 'pending'
    and i.expires_at > v_now
    and r.status = 'waiting'
    and r.expires_at > v_now
    and private.are_friends(v_uid, i.inviter_id)
    and not private.is_blocked_either_way(v_uid, i.inviter_id);

  select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'invite_id',    i.invite_id,
      'display_name', p.display_name,
      'avatar_id',    p.avatar_id,
      'room_code',    i.room_code,
      'status',       case when i.expires_at <= v_now or r.status <> 'waiting' or r.expires_at <= v_now then 'expired' else i.status end,
      'created_at',   i.created_at,
      'expires_at',   i.expires_at
    ) order by i.created_at desc
  ), '[]'::jsonb)
  into v_outgoing
  from public.friend_race_invites i
  join public.leaderboard_profiles p on p.user_id = i.invitee_id
  join public.race_rooms r on r.room_code = i.room_code
  where i.inviter_id = v_uid
    and i.status = 'pending'
    and i.created_at > (v_now - interval '20 minutes')
    and not private.is_blocked_either_way(v_uid, i.invitee_id);

  return pg_catalog.jsonb_build_object(
    'incoming',       v_incoming,
    'outgoing',       v_outgoing,
    'incoming_count', pg_catalog.jsonb_array_length(v_incoming)
  );
end;
$$;

revoke execute on function public.get_friend_race_invites() from public, anon;
grant execute on function public.get_friend_race_invites() to authenticated;

-- RPC 13: Respond to a race invitation (recipient accept/decline; inviter cancel)
create or replace function public.respond_friend_race_invite(p_invite_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_now        timestamptz := pg_catalog.now();
  v_inv        public.friend_race_invites%rowtype;
  v_room       public.race_rooms%rowtype;
  v_member_cnt integer;
  v_status     text;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;
  if p_action is null or p_action not in ('accept', 'decline', 'cancel') then
    raise exception 'INVALID_ACTION' using errcode = '22023';
  end if;
  if p_invite_id is null then
    raise exception 'INVITE_NOT_FOUND' using errcode = 'P0002';
  end if;

  select * into v_inv
  from public.friend_race_invites
  where invite_id = p_invite_id
  for update;

  if not found then
    raise exception 'INVITE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_inv.inviter_id <> v_uid and v_inv.invitee_id <> v_uid then
    raise exception 'INVITE_FORBIDDEN' using errcode = '42501';
  end if;
  if v_inv.status <> 'pending' then
    raise exception 'INVITE_NOT_PENDING' using errcode = 'P0001';
  end if;
  if p_action in ('accept', 'decline') and v_inv.invitee_id <> v_uid then
    raise exception 'RECIPIENT_ONLY' using errcode = '42501';
  end if;
  if p_action = 'cancel' and v_inv.inviter_id <> v_uid then
    raise exception 'INVITER_ONLY' using errcode = '42501';
  end if;

  if p_action = 'accept' then
    if v_inv.expires_at <= v_now then
      raise exception 'INVITE_EXPIRED' using errcode = 'P0001';
    end if;
    if private.is_blocked_either_way(v_inv.inviter_id, v_inv.invitee_id)
       or not private.are_friends(v_inv.inviter_id, v_inv.invitee_id) then
      raise exception 'PLAYER_UNAVAILABLE' using errcode = 'P0001';
    end if;

    select * into v_room
    from public.race_rooms
    where room_code = v_inv.room_code
    for update;

    if not found or v_room.status <> 'waiting' or v_room.expires_at <= v_now then
      raise exception 'ROOM_UNAVAILABLE' using errcode = 'P0001';
    end if;

    select pg_catalog.count(*) into v_member_cnt
    from public.race_members
    where room_code = v_inv.room_code;

    if v_member_cnt >= 2 then
      raise exception 'ROOM_FULL' using errcode = 'P0001';
    end if;
    v_status := 'accepted';
  elsif p_action = 'decline' then
    v_status := 'declined';
  else
    v_status := 'cancelled';
  end if;

  update public.friend_race_invites
  set status = v_status,
      updated_at = v_now
  where invite_id = v_inv.invite_id;

  return pg_catalog.jsonb_build_object(
    'invite_id', v_inv.invite_id,
    'status',    v_status,
    'room_code', case when v_status = 'accepted' then v_inv.room_code else null end
  );
end;
$$;

revoke execute on function public.respond_friend_race_invite(uuid, text) from public, anon;
grant execute on function public.respond_friend_race_invite(uuid, text) to authenticated;
