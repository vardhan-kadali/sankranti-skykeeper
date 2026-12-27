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
