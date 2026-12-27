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
