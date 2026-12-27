-- ============================================================================
-- Sankranti Skykeeper — Global Festival Leaderboard V1 (Additive Migration)
-- File: supabase/migrations/20261227_global_leaderboard_v1.sql
--
-- STATUS: MANUAL REVIEW & EXECUTION REQUIRED in Supabase SQL Editor.
--         Committing this file to GitHub does NOT modify the live database.
--
-- AFTER RUNNING THIS MIGRATION:
--   1. Verify RPCs in Supabase Dashboard -> Database -> Functions.
--   2. Enable `leaderboardEnabled: true` inside js/supabase-config.js.
--   3. Test live profile creation, run registration, submission & rankings.
--
-- ANTI-CHEAT / BETA LIMITATION NOTE:
--   Because gameplay simulation runs client-side in the browser (no dedicated
--   authoritative game server), these server-side bounds, run-registration
--   timestamps, rate limits, and dedupe constraints deter obvious tampering
--   but are NOT cryptographically cheat-proof. V1 rankings are labeled BETA.
-- ============================================================================

begin;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- 1. Public player profiles (user_id NEVER exposed to public read queries)
create table if not exists public.leaderboard_profiles (
  user_id           uuid primary key,
  display_name      text not null
                    check (display_name ~ '^[A-Za-z0-9_]{3,16}$'),
  display_name_norm text not null unique
                    check (display_name_norm = pg_catalog.lower(display_name)),
  avatar_id         text not null
                    check (avatar_id in (
                      'surya_kite', 'peacock_feather', 'bhogi_flame', 'marigold_star',
                      'muggu_lotus', 'sugarcane_crest', 'diya_glow', 'royal_patang'
                    )),
  created_at        timestamptz not null default pg_catalog.now(),
  updated_at        timestamptz not null default pg_catalog.now()
);

-- 2. Server-registered runs (one valid submission per run_id, owned by auth.uid())
create table if not exists public.leaderboard_runs (
  run_id     uuid primary key default pg_catalog.gen_random_uuid(),
  user_id    uuid not null references public.leaderboard_profiles(user_id) on delete cascade,
  mode       text not null check (mode in ('time_trial', 'survival', 'championship')),
  started_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null,
  submitted  boolean not null default false
);

create index if not exists idx_lb_runs_user_started
  on public.leaderboard_runs (user_id, started_at desc);

-- 3. Immutable score submissions (UTC Monday week_start computed server-side)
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

create index if not exists idx_lb_sub_tt
  on public.leaderboard_submissions (score desc, tokens desc, completed_at asc)
  where mode = 'time_trial';

create index if not exists idx_lb_sub_sv
  on public.leaderboard_submissions (duration_ms desc, score desc, completed_at asc)
  where mode = 'survival';

create index if not exists idx_lb_sub_ch
  on public.leaderboard_submissions (score desc, medal_rank desc, completed_at asc)
  where mode = 'championship';

create index if not exists idx_lb_sub_mode_week_user
  on public.leaderboard_submissions (mode, week_start, user_id);

-- 4. Strict Row Level Security (NO direct client INSERT/UPDATE/DELETE access!)
alter table public.leaderboard_profiles enable row level security;
alter table public.leaderboard_runs enable row level security;
alter table public.leaderboard_submissions enable row level security;

revoke all on public.leaderboard_profiles from public, anon, authenticated;
revoke all on public.leaderboard_runs from public, anon, authenticated;
revoke all on public.leaderboard_submissions from public, anon, authenticated;

-- Public reads go strictly through SECURITY DEFINER RPCs so user_id is never exposed.

-- 5. Private helper for UTC Monday week start
create or replace function private.current_utc_week_start()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.date_trunc('week', pg_catalog.now() at time zone 'UTC')::date;
$$;

revoke execute on function private.current_utc_week_start() from public, anon, authenticated;

-- 6. SECURITY DEFINER RPC: Create or update caller's profile
create or replace function public.upsert_leaderboard_profile(
  p_display_name text,
  p_avatar_id    text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_name  text := pg_catalog.btrim(coalesce(p_display_name, ''));
  v_norm  text := pg_catalog.lower(v_name);
  v_row   public.leaderboard_profiles%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if v_name !~ '^[A-Za-z0-9_]{3,16}$' then
    raise exception 'INVALID_DISPLAY_NAME' using errcode = '22023';
  end if;
  if p_avatar_id is null or p_avatar_id not in (
    'surya_kite', 'peacock_feather', 'bhogi_flame', 'marigold_star',
    'muggu_lotus', 'sugarcane_crest', 'diya_glow', 'royal_patang'
  ) then
    raise exception 'INVALID_AVATAR' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.leaderboard_profiles lp
    where lp.display_name_norm = v_norm
      and lp.user_id <> v_uid
  ) then
    raise exception 'NAME_TAKEN' using errcode = '23505';
  end if;

  insert into public.leaderboard_profiles (user_id, display_name, display_name_norm, avatar_id)
  values (v_uid, v_name, v_norm, p_avatar_id)
  on conflict (user_id) do update
  set display_name = excluded.display_name,
      display_name_norm = excluded.display_name_norm,
      avatar_id = excluded.avatar_id,
      updated_at = pg_catalog.now()
  returning * into v_row;

  return pg_catalog.jsonb_build_object(
    'display_name', v_row.display_name,
    'avatar_id',    v_row.avatar_id,
    'created_at',   v_row.created_at,
    'updated_at',   v_row.updated_at
  );
end;
$$;

revoke execute on function public.upsert_leaderboard_profile(text, text) from public, anon;
grant execute on function public.upsert_leaderboard_profile(text, text) to authenticated;

-- 7. SECURITY DEFINER RPC: Read caller's own profile (no user_id exposed)
create or replace function public.get_my_leaderboard_profile()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.leaderboard_profiles%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  select * into v_row
  from public.leaderboard_profiles
  where user_id = v_uid;

  if not found then
    return pg_catalog.jsonb_build_object('has_profile', false);
  end if;

  return pg_catalog.jsonb_build_object(
    'has_profile',  true,
    'display_name', v_row.display_name,
    'avatar_id',    v_row.avatar_id,
    'created_at',   v_row.created_at,
    'updated_at',   v_row.updated_at
  );
end;
$$;

revoke execute on function public.get_my_leaderboard_profile() from public, anon;
grant execute on function public.get_my_leaderboard_profile() to authenticated;

-- 8. SECURITY DEFINER RPC: Register a leaderboard run (rate-limited)
create or replace function public.register_leaderboard_run(p_mode text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_recent integer;
  v_row    public.leaderboard_runs%rowtype;
  v_ttl    interval;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if p_mode is null or p_mode not in ('time_trial', 'survival', 'championship') then
    raise exception 'INVALID_MODE' using errcode = '22023';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;

  select pg_catalog.count(*) into v_recent
  from public.leaderboard_runs
  where user_id = v_uid
    and started_at > (pg_catalog.now() - interval '10 minutes');

  if v_recent >= 12 then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  v_ttl := case when p_mode = 'championship' then interval '48 hours' else interval '4 hours' end;

  insert into public.leaderboard_runs (user_id, mode, expires_at)
  values (v_uid, p_mode, pg_catalog.now() + v_ttl)
  returning * into v_row;

  return pg_catalog.jsonb_build_object(
    'run_id',     v_row.run_id,
    'mode',       v_row.mode,
    'started_at', v_row.started_at,
    'expires_at', v_row.expires_at,
    'server_now', pg_catalog.now()
  );
end;
$$;

revoke execute on function public.register_leaderboard_run(text) from public, anon;
grant execute on function public.register_leaderboard_run(text) to authenticated;

-- 9. SECURITY DEFINER RPC: Submit a completed leaderboard run (validated, one-time)
create or replace function public.submit_leaderboard_score(
  p_run_id       uuid,
  p_mode         text,
  p_score        integer,
  p_tokens       integer,
  p_duration_ms  integer,
  p_peak_level   smallint default 1,
  p_round_scores jsonb    default null,
  p_best_round   text     default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_run        public.leaderboard_runs%rowtype;
  v_now        timestamptz := pg_catalog.now();
  v_elapsed_ms double precision;
  v_recent_sub integer;
  v_week       date := private.current_utc_week_start();
  v_medal      text := null;
  v_medal_rank smallint := 0;
  v_r1         integer;
  v_r2         integer;
  v_r3         integer;
  v_r4         integer;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if p_mode is null or p_mode not in ('time_trial', 'survival', 'championship') then
    raise exception 'INVALID_MODE' using errcode = '22023';
  end if;
  if not exists (select 1 from public.leaderboard_profiles where user_id = v_uid) then
    raise exception 'PROFILE_REQUIRED' using errcode = 'P0001';
  end if;

  select pg_catalog.count(*) into v_recent_sub
  from public.leaderboard_submissions
  where user_id = v_uid
    and completed_at > (v_now - interval '10 minutes');

  if v_recent_sub >= 10 then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  select * into v_run
  from public.leaderboard_runs
  where run_id = p_run_id
  for update;

  if not found then
    raise exception 'RUN_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_run.user_id <> v_uid then
    raise exception 'RUN_FORBIDDEN' using errcode = '42501';
  end if;
  if v_run.mode <> p_mode then
    raise exception 'MODE_MISMATCH' using errcode = '22023';
  end if;
  if v_run.submitted then
    raise exception 'DUPLICATE_SUBMISSION' using errcode = '23505';
  end if;
  if v_run.expires_at < v_now then
    raise exception 'RUN_EXPIRED' using errcode = 'P0001';
  end if;

  v_elapsed_ms := extract(epoch from (v_now - v_run.started_at)) * 1000.0;

  if p_score is null or p_tokens is null or p_duration_ms is null
     or p_score < 0 or p_tokens < 0 or p_duration_ms < 0 then
    raise exception 'INVALID_SCORE' using errcode = '22023';
  end if;

  if p_mode = 'time_trial' then
    if p_duration_ms < 58000 or p_duration_ms > 65000 then
      raise exception 'INCOMPLETE_RUN' using errcode = '22023';
    end if;
    if v_elapsed_ms < 55000 then
      raise exception 'RUN_TOO_SHORT' using errcode = 'P0001';
    end if;
    if p_tokens > 120 or p_score > 18000 then
      raise exception 'INVALID_SCORE' using errcode = '22023';
    end if;
  elsif p_mode = 'survival' then
    if p_duration_ms < 1000 or p_duration_ms > 7200000 then
      raise exception 'INVALID_DURATION' using errcode = '22023';
    end if;
    if p_duration_ms > (v_elapsed_ms + 5000) then
      raise exception 'DURATION_MISMATCH' using errcode = 'P0001';
    end if;
    if p_peak_level is null or p_peak_level < 1 or p_peak_level > 8 then
      raise exception 'INVALID_LEVEL' using errcode = '22023';
    end if;
    if p_tokens > pg_catalog.ceil(p_duration_ms / 1000.0) + 10 then
      raise exception 'INVALID_TOKENS' using errcode = '22023';
    end if;
    if p_score > (p_tokens * 500) + 500 then
      raise exception 'INVALID_SCORE' using errcode = '22023';
    end if;
  elsif p_mode = 'championship' then
    if p_round_scores is null or pg_catalog.jsonb_typeof(p_round_scores) <> 'object' then
      raise exception 'INCOMPLETE_CHAMPIONSHIP' using errcode = '22023';
    end if;
    if not (
      p_round_scores ? 'token_rush' and p_round_scores ? 'combo_master'
      and p_round_scores ? 'survival_trial' and p_round_scores ? 'grand_finale'
    ) then
      raise exception 'INCOMPLETE_CHAMPIONSHIP' using errcode = '22023';
    end if;
    if v_elapsed_ms < 190000 then
      raise exception 'RUN_TOO_SHORT' using errcode = 'P0001';
    end if;
    if pg_catalog.jsonb_typeof(p_round_scores -> 'token_rush') <> 'number'
       or pg_catalog.jsonb_typeof(p_round_scores -> 'combo_master') <> 'number'
       or pg_catalog.jsonb_typeof(p_round_scores -> 'survival_trial') <> 'number'
       or pg_catalog.jsonb_typeof(p_round_scores -> 'grand_finale') <> 'number' then
      raise exception 'INVALID_SCORE' using errcode = '22023';
    end if;
    begin
      v_r1 := (p_round_scores ->> 'token_rush')::integer;
      v_r2 := (p_round_scores ->> 'combo_master')::integer;
      v_r3 := (p_round_scores ->> 'survival_trial')::integer;
      v_r4 := (p_round_scores ->> 'grand_finale')::integer;
    exception when others then
      raise exception 'INVALID_SCORE' using errcode = '22023';
    end;
    if v_r1 is null or v_r2 is null
       or v_r3 is null or v_r4 is null then
      raise exception 'INVALID_SCORE' using errcode = '22023';
    end if;
    if v_r1 < 0 or v_r1 > 200 or v_r2 < 0 or v_r2 > 200
       or v_r3 < 0 or v_r3 > 250 or v_r4 < 0 or v_r4 > 350 then
      raise exception 'INVALID_SCORE' using errcode = '22023';
    end if;
    if (v_r1 + v_r2 + v_r3 + v_r4) <> p_score or p_score > 1000 then
      raise exception 'INVALID_SCORE' using errcode = '22023';
    end if;
    if p_best_round is not null and p_best_round not in ('token_rush', 'combo_master', 'survival_trial', 'grand_finale') then
      raise exception 'INVALID_ROUND' using errcode = '22023';
    end if;
    if p_score >= 800 then
      v_medal := 'gold'; v_medal_rank := 3;
    elsif p_score >= 550 then
      v_medal := 'silver'; v_medal_rank := 2;
    else
      v_medal := 'bronze'; v_medal_rank := 1;
    end if;
  end if;

  update public.leaderboard_runs set submitted = true where run_id = p_run_id;

  insert into public.leaderboard_submissions (
    run_id, user_id, mode, score, tokens, duration_ms, peak_level,
    medal, medal_rank, best_round, round_scores, week_start, completed_at
  ) values (
    p_run_id, v_uid, p_mode, p_score, p_tokens, p_duration_ms,
    coalesce(p_peak_level, 1), v_medal, v_medal_rank,
    case when p_mode = 'championship' then p_best_round else null end,
    case when p_mode = 'championship' then pg_catalog.jsonb_build_object(
      'token_rush', v_r1, 'combo_master', v_r2, 'survival_trial', v_r3, 'grand_finale', v_r4
    ) else null end,
    v_week, v_now
  );

  return pg_catalog.jsonb_build_object(
    'accepted',     true,
    'mode',         p_mode,
    'score',        p_score,
    'medal',        v_medal,
    'week_start',   v_week,
    'completed_at', v_now
  );
end;
$$;

revoke execute on function public.submit_leaderboard_score(uuid, text, integer, integer, integer, smallint, jsonb, text) from public, anon;
grant execute on function public.submit_leaderboard_score(uuid, text, integer, integer, integer, smallint, jsonb, text) to authenticated;

-- 10. SECURITY DEFINER RPC: Public Top-100 Leaderboard (best entry per player)
create or replace function public.get_leaderboard_page(
  p_mode   text,
  p_period text    default 'weekly',
  p_limit  integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_week   date := private.current_utc_week_start();
  v_limit  integer := least(100, greatest(1, coalesce(p_limit, 25)));
  v_offset integer := least(99, greatest(0, coalesce(p_offset, 0)));
  v_rows   jsonb;
  v_total  integer;
begin
  if p_mode is null or p_mode not in ('time_trial', 'survival', 'championship') then
    raise exception 'INVALID_MODE' using errcode = '22023';
  end if;
  if p_period is null or p_period not in ('weekly', 'all_time') then
    raise exception 'INVALID_PERIOD' using errcode = '22023';
  end if;

  with best_per_player as (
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
      p.display_name,
      p.avatar_id,
      b.score,
      b.tokens,
      b.duration_ms,
      b.peak_level,
      b.medal,
      b.best_round,
      b.completed_at,
      (v_uid is not null and b.user_id = v_uid) as is_me
    from best_per_player b
    join public.leaderboard_profiles p on p.user_id = b.user_id
    where b.rn = 1
  )
  select
    pg_catalog.count(*)::integer,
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
      where r.rank > v_offset and r.rank <= least(100, v_offset + v_limit)
    ), '[]'::jsonb)
  into v_total, v_rows
  from ranked;

  return pg_catalog.jsonb_build_object(
    'mode',          p_mode,
    'period',        p_period,
    'week_start',    v_week,
    'server_now',    pg_catalog.now(),
    'total_players', v_total,
    'offset',        v_offset,
    'limit',         v_limit,
    'rows',          v_rows
  );
end;
$$;

revoke execute on function public.get_leaderboard_page(text, text, integer, integer) from public;
grant execute on function public.get_leaderboard_page(text, text, integer, integer) to anon, authenticated;

-- 11. SECURITY DEFINER RPC: Authenticated player's exact rank (even outside Top 100)
create or replace function public.get_my_leaderboard_entry(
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
  v_uid  uuid := (select auth.uid());
  v_week date := private.current_utc_week_start();
  v_prof public.leaderboard_profiles%rowtype;
  v_me   record;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if p_mode is null or p_mode not in ('time_trial', 'survival', 'championship') then
    raise exception 'INVALID_MODE' using errcode = '22023';
  end if;
  if p_period is null or p_period not in ('weekly', 'all_time') then
    raise exception 'INVALID_PERIOD' using errcode = '22023';
  end if;

  select * into v_prof from public.leaderboard_profiles where user_id = v_uid;
  if not found then
    return pg_catalog.jsonb_build_object(
      'has_profile', false, 'has_entry', false, 'week_start', v_week, 'server_now', pg_catalog.now()
    );
  end if;

  with best_per_player as (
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
      b.*
    from best_per_player b
    where b.rn = 1
  )
  select
    (select pg_catalog.count(*)::integer from ranked) as total_players,
    r.user_id,
    r.rank,
    r.score,
    r.tokens,
    r.duration_ms,
    r.peak_level,
    r.medal,
    r.best_round,
    r.completed_at
  into v_me
  from (select 1) dummy
  left join ranked r on r.user_id = v_uid;

  if v_me.user_id is null then
    return pg_catalog.jsonb_build_object(
      'has_profile', true, 'display_name', v_prof.display_name, 'avatar_id', v_prof.avatar_id,
      'has_entry', false, 'total_players', coalesce(v_me.total_players, 0), 'week_start', v_week, 'server_now', pg_catalog.now()
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'has_profile',   true,
    'display_name',  v_prof.display_name,
    'avatar_id',     v_prof.avatar_id,
    'has_entry',     true,
    'rank',          v_me.rank,
    'total_players', coalesce(v_me.total_players, 0),
    'score',         v_me.score,
    'tokens',        v_me.tokens,
    'duration_ms',   v_me.duration_ms,
    'peak_level',    v_me.peak_level,
    'medal',         v_me.medal,
    'best_round',    v_me.best_round,
    'completed_at',  v_me.completed_at,
    'week_start',    v_week,
    'server_now',    pg_catalog.now()
  );
end;
$$;

revoke execute on function public.get_my_leaderboard_entry(text, text) from public, anon;
grant execute on function public.get_my_leaderboard_entry(text, text) to authenticated;

commit;
