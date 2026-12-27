-- ============================================================================
-- Sankranti Skykeeper — Friends & Rivalry System V1 (Additive Migration)
-- File: supabase/migrations/20261228_friends_rivalry_v1.sql
--
-- STATUS: MANUAL REVIEW & EXECUTION REQUIRED in Supabase SQL Editor.
--         Committing this file to GitHub does NOT modify the live database.
--
-- PREREQUISITES:
--   1. Online Kite Race V1 schema (race_rooms, race_members) is applied.
--   2. Global Festival Leaderboard V1 migration is applied.
--
-- AFTER RUNNING THIS MIGRATION:
--   1. Verify the 4 new public tables & 13 public RPCs in Supabase Dashboard.
--   2. Set `friendsEnabled: true` inside js/supabase-config.js.
--   3. Complete live 2-account integration & security verification before push.
--
-- PRIVACY & ANTI-ABUSE NOTES:
--   - Exact normalized nickname search only (no public player directory browse).
--   - Raw auth/user UUIDs are NEVER returned in any public RPC response.
--   - Direct table SELECT/INSERT/UPDATE/DELETE is revoked from all client roles.
--   - Server-side rate limits apply to searches, friend requests & race invites.
--   - Bidirectional blocking prevents search, requests, rankings & invites.
-- ============================================================================

begin;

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

commit;
