-- BRAIN ARENA — THE MYSTERY BOX : database setup
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again (it keeps existing data).
--
-- Security model:
--   * All tables live in schema "ba", which the public API cannot reach.
--   * The app can only call the public.ba_* functions below.
--   * Players (anon) may only: look up a join code, register, read their own
--     team state, submit a code. Secret codes are never returned to them.
--   * Host functions require a signed-in user listed in ba.hosts.

create schema if not exists ba;
revoke all on schema ba from public;

create table if not exists ba.hosts (
  user_id uuid primary key
);

create table if not exists ba.events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  mode text not null check (mode in ('test','competition')),
  total_rounds int not null default 5 check (total_rounds between 1 and 50),
  expected_teams int not null default 10 check (expected_teams between 1 and 100),
  duration_seconds int not null default 1200 check (duration_seconds between 10 and 7200),
  cooldown_seconds int not null default 5 check (cooldown_seconds between 0 and 600),
  penalty_after int not null default 5 check (penalty_after between 0 and 1000),
  penalty_cooldown_seconds int not null default 30 check (penalty_cooldown_seconds between 0 and 600),
  max_attempts int not null default 0 check (max_attempts between 0 and 1000),
  unsuccessful_time_seconds int check (unsuccessful_time_seconds between 0 and 86400),
  created_at timestamptz not null default clock_timestamp()
);

create table if not exists ba.challenge_sets (
  event_id uuid not null references ba.events(id),
  label text not null check (label ~ '^[A-Z0-9-]{1,8}$'),
  code text not null check (code ~ '^[0-9]{3}$'),
  active boolean not null default true,
  primary key (event_id, label)
);

create table if not exists ba.rounds (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references ba.events(id),
  number int not null,
  join_code text not null unique,
  phase text not null default 'registration' check (phase in ('registration','briefing','ready','running','ended')),
  voided boolean not null default false,
  duration_seconds int not null,
  started_at timestamptz,
  ends_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create unique index if not exists rounds_number_live on ba.rounds(event_id, number) where not voided;

create table if not exists ba.registrations (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references ba.rounds(id),
  team_code text not null check (team_code ~ '^[A-Z0-9-]{1,12}$'),
  set_label text not null,
  token_hash text unique,
  attempts int not null default 0,
  next_allowed_at timestamptz,
  removed_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create unique index if not exists registrations_team_live on ba.registrations(round_id, team_code) where removed_at is null;

create table if not exists ba.submissions (
  id bigint generated always as identity primary key,
  registration_id uuid not null references ba.registrations(id),
  code text not null,
  correct boolean not null,
  submitted_at timestamptz not null
);

create table if not exists ba.results (
  registration_id uuid primary key references ba.registrations(id),
  completed_at timestamptz not null,
  elapsed_ms bigint not null,
  points int not null default 1 check (points = 1)
);

alter table ba.hosts enable row level security;
alter table ba.events enable row level security;
alter table ba.challenge_sets enable row level security;
alter table ba.rounds enable row level security;
alter table ba.registrations enable row level security;
alter table ba.submissions enable row level security;
alter table ba.results enable row level security;

-- ---------- internal helpers ----------

create or replace function ba.fail(p_code text) returns void language plpgsql set search_path = '' as $$
begin raise exception using message = 'BA:' || p_code, errcode = 'P0001'; end $$;

create or replace function ba.require_host() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from ba.hosts where user_id = auth.uid()) then
    perform ba.fail('NOT_HOST');
  end if;
end $$;

create or replace function ba.ms(t timestamptz) returns bigint language sql immutable set search_path = '' as
$$ select floor(extract(epoch from t) * 1000)::bigint $$;

create or replace function ba.phase_of(r ba.rounds) returns text language sql volatile set search_path = '' as $$
  select case
    when r.voided or r.ended_at is not null then 'ended'
    when r.started_at is not null and clock_timestamp() >= r.ends_at then 'ended'
    else r.phase end
$$;

create or replace function ba.round_json(r ba.rounds) returns jsonb language sql volatile set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'number', r.number, 'phase', ba.phase_of(r), 'voided', r.voided,
    'duration_seconds', r.duration_seconds, 'started_at', ba.ms(r.started_at),
    'ends_at', ba.ms(r.ends_at), 'ended_at', ba.ms(r.ended_at))
$$;

create or replace function ba.token_hash(p_token text) returns text language sql immutable set search_path = '' as
$$ select encode(sha256(convert_to(p_token, 'UTF8')), 'hex') $$;

create or replace function ba.new_join_code() returns text language plpgsql set search_path = '' as $$
declare alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; v text; h bytea;
begin
  loop
    h := sha256(convert_to(gen_random_uuid()::text, 'UTF8'));
    v := '';
    for i in 0..5 loop v := v || substr(alphabet, 1 + get_byte(h, i) % length(alphabet), 1); end loop;
    exit when not exists (select 1 from ba.rounds where join_code = v);
  end loop;
  return v;
end $$;

create or replace function ba.official_started(p_event uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from ba.events e join ba.rounds r on r.event_id = e.id
    where e.id = p_event and e.mode = 'competition' and not r.voided and r.started_at is not null)
$$;

create or replace function ba.has_open_round(p_event uuid) returns boolean language sql volatile set search_path = '' as $$
  select exists (select 1 from ba.rounds r where r.event_id = p_event and not r.voided and ba.phase_of(r) <> 'ended')
$$;

-- ---------- host functions ----------

create or replace function public.ba_is_host() returns boolean language sql stable security definer set search_path = '' as
$$ select auth.uid() is not null and exists (select 1 from ba.hosts where user_id = auth.uid()) $$;

create or replace function public.ba_list_events() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform ba.require_host();
  return coalesce((select jsonb_agg(to_jsonb(e) || jsonb_build_object('locked', ba.official_started(e.id)) order by e.created_at)
    from ba.events e), '[]'::jsonb);
end $$;

create or replace function public.ba_save_event(p_id uuid, p_cfg jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v ba.events; v_id uuid;
begin
  perform ba.require_host();
  if coalesce(trim(p_cfg->>'name'), '') = '' then perform ba.fail('NAME_REQUIRED'); end if;
  if p_id is null then
    insert into ba.events (name, mode) values (left(trim(p_cfg->>'name'), 80), coalesce(p_cfg->>'mode', 'test'))
      returning id into v_id;
    if (select mode from ba.events where id = v_id) = 'test' then
      insert into ba.challenge_sets (event_id, label, code) values (v_id,'A','123'),(v_id,'B','047'),(v_id,'C','905'),(v_id,'D','318'),(v_id,'E','562');
    end if;
  else
    v_id := p_id;
  end if;
  select * into v from ba.events where id = v_id for update;
  if not found then perform ba.fail('NO_EVENT'); end if;
  if ba.official_started(v_id) and (
       coalesce((p_cfg->>'duration_seconds')::int, v.duration_seconds) <> v.duration_seconds
    or coalesce((p_cfg->>'cooldown_seconds')::int, v.cooldown_seconds) <> v.cooldown_seconds
    or coalesce((p_cfg->>'penalty_after')::int, v.penalty_after) <> v.penalty_after
    or coalesce((p_cfg->>'penalty_cooldown_seconds')::int, v.penalty_cooldown_seconds) <> v.penalty_cooldown_seconds
    or coalesce((p_cfg->>'max_attempts')::int, v.max_attempts) <> v.max_attempts) then
    perform ba.fail('LOCKED');
  end if;
  update ba.events set
    name = left(trim(p_cfg->>'name'), 80),
    total_rounds = coalesce((p_cfg->>'total_rounds')::int, total_rounds),
    expected_teams = coalesce((p_cfg->>'expected_teams')::int, expected_teams),
    duration_seconds = coalesce((p_cfg->>'duration_seconds')::int, duration_seconds),
    cooldown_seconds = coalesce((p_cfg->>'cooldown_seconds')::int, cooldown_seconds),
    penalty_after = coalesce((p_cfg->>'penalty_after')::int, penalty_after),
    penalty_cooldown_seconds = coalesce((p_cfg->>'penalty_cooldown_seconds')::int, penalty_cooldown_seconds),
    max_attempts = coalesce((p_cfg->>'max_attempts')::int, max_attempts),
    unsuccessful_time_seconds = case when p_cfg ? 'unsuccessful_time_seconds'
      then (p_cfg->>'unsuccessful_time_seconds')::int else unsuccessful_time_seconds end
  where id = v_id;
  return v_id;
end $$;

create or replace function public.ba_get_sets(p_event uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform ba.require_host();
  return coalesce((select jsonb_agg(jsonb_build_object('label', label, 'code', code) order by label)
    from ba.challenge_sets where event_id = p_event and active), '[]'::jsonb);
end $$;

create or replace function public.ba_save_sets(p_event uuid, p_sets jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare s jsonb;
begin
  perform ba.require_host();
  perform 1 from ba.events where id = p_event for update;
  if not found then perform ba.fail('NO_EVENT'); end if;
  if ba.official_started(p_event) then perform ba.fail('LOCKED'); end if;
  if ba.has_open_round(p_event) then perform ba.fail('ROUND_OPEN'); end if;
  if jsonb_array_length(p_sets) = 0 then perform ba.fail('BAD_SET'); end if;
  if (select count(distinct x->>'label') from jsonb_array_elements(p_sets) x) <> jsonb_array_length(p_sets) then
    perform ba.fail('BAD_SET');
  end if;
  update ba.challenge_sets set active = false where event_id = p_event;
  for s in select * from jsonb_array_elements(p_sets) loop
    if coalesce(s->>'label','') !~ '^[A-Z0-9-]{1,8}$' or coalesce(s->>'code','') !~ '^[0-9]{3}$' then
      perform ba.fail('BAD_SET');
    end if;
    insert into ba.challenge_sets (event_id, label, code) values (p_event, s->>'label', s->>'code')
      on conflict (event_id, label) do update set code = excluded.code, active = true;
  end loop;
end $$;

create or replace function public.ba_host_state(p_event uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare e ba.events; r ba.rounds; v_teams jsonb := '[]'; v_done int;
begin
  perform ba.require_host();
  select * into e from ba.events where id = p_event;
  if not found then perform ba.fail('NO_EVENT'); end if;
  select * into r from ba.rounds where event_id = p_event and not voided order by number desc limit 1;
  if found then
    select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'team', g.team_code, 'set', g.set_label,
        'attempts', g.attempts, 'device', g.token_hash is not null, 'solved', x.registration_id is not null,
        'elapsed_ms', x.elapsed_ms, 'points', coalesce(x.points, 0)) order by g.created_at), '[]'::jsonb)
      into v_teams
      from ba.registrations g left join ba.results x on x.registration_id = g.id where g.round_id = r.id and g.removed_at is null;
  end if;
  select count(*) into v_done from ba.rounds q where q.event_id = p_event and not q.voided and ba.phase_of(q) = 'ended';
  return jsonb_build_object('server_now', ba.ms(clock_timestamp()),
    'event', to_jsonb(e) || jsonb_build_object('locked', ba.official_started(e.id)),
    'round', case when r.id is null then null else ba.round_json(r) || jsonb_build_object('join_code', r.join_code) end,
    'rounds_done', v_done, 'teams', v_teams);
end $$;

create or replace function public.ba_open_registration(p_event uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare e ba.events; v_n int; v_id uuid;
begin
  perform ba.require_host();
  select * into e from ba.events where id = p_event for update;
  if not found then perform ba.fail('NO_EVENT'); end if;
  select id into v_id from ba.rounds q where q.event_id = p_event and not q.voided and ba.phase_of(q) <> 'ended';
  if found then return v_id; end if;
  if not exists (select 1 from ba.challenge_sets where event_id = p_event and active) then perform ba.fail('NO_SETS'); end if;
  select coalesce(max(number), 0) + 1 into v_n from ba.rounds where event_id = p_event and not voided;
  if v_n > e.total_rounds then perform ba.fail('ROUNDS_DONE'); end if;
  insert into ba.rounds (event_id, number, join_code, duration_seconds)
    values (p_event, v_n, ba.new_join_code(), e.duration_seconds) returning id into v_id;
  return v_id;
end $$;

create or replace function public.ba_set_phase(p_round uuid, p_phase text) returns void language plpgsql security definer set search_path = '' as $$
declare r ba.rounds;
begin
  perform ba.require_host();
  if p_phase not in ('registration','briefing','ready') then perform ba.fail('BAD_PHASE'); end if;
  select * into r from ba.rounds where id = p_round for update;
  if not found then perform ba.fail('NO_ROUND'); end if;
  if r.started_at is not null or r.voided then return; end if;
  update ba.rounds set phase = p_phase where id = p_round;
end $$;

create or replace function public.ba_start_mission(p_round uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r ba.rounds; v_now timestamptz;
begin
  perform ba.require_host();
  select * into r from ba.rounds where id = p_round for update;
  if not found or r.voided then perform ba.fail('NO_ROUND'); end if;
  if r.started_at is not null then return; end if;
  if not exists (select 1 from ba.registrations where round_id = p_round and removed_at is null) then perform ba.fail('NO_TEAMS'); end if;
  v_now := clock_timestamp();
  update ba.rounds set phase = 'running', started_at = v_now,
    ends_at = v_now + make_interval(secs => duration_seconds) where id = p_round;
end $$;

create or replace function public.ba_end_round(p_round uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r ba.rounds;
begin
  perform ba.require_host();
  select * into r from ba.rounds where id = p_round for update;
  if not found or r.voided then perform ba.fail('NO_ROUND'); end if;
  if r.started_at is null then perform ba.fail('NOT_STARTED'); end if;
  if r.ended_at is null then
    update ba.rounds set phase = 'ended', ended_at = least(clock_timestamp(), ends_at) where id = p_round;
  end if;
end $$;

-- Cancel a round (false start, technical failure). Nothing is deleted.
create or replace function public.ba_void_round(p_round uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ba.require_host();
  update ba.rounds set voided = true, ended_at = coalesce(ended_at, clock_timestamp()) where id = p_round;
end $$;

-- Remove a mistyped registration. Only before the mission starts.
create or replace function public.ba_remove_registration(p_reg uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r ba.rounds;
begin
  perform ba.require_host();
  select q.* into r from ba.rounds q join ba.registrations g on g.round_id = q.id where g.id = p_reg for update of q;
  if not found then return; end if;
  if r.started_at is not null or r.voided then perform ba.fail('ALREADY_STARTED'); end if;
  update ba.registrations set removed_at = clock_timestamp(), token_hash = null where id = p_reg;
end $$;

-- Let a team rejoin from another phone (keeps attempts and results).
create or replace function public.ba_release_device(p_reg uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ba.require_host();
  update ba.registrations set token_hash = null where id = p_reg and removed_at is null;
end $$;

-- Reset practice data: old test rounds are archived (marked voided), nothing is deleted.
create or replace function public.ba_reset_test_event(p_event uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ba.require_host();
  if (select mode from ba.events where id = p_event) is distinct from 'test' then perform ba.fail('NOT_TEST'); end if;
  update ba.rounds set voided = true, ended_at = coalesce(ended_at, clock_timestamp()) where event_id = p_event;
end $$;

create or replace function public.ba_export(p_event uuid, p_round_number int default null) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform ba.require_host();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'event_id', e.id, 'event_name', e.name, 'mode', e.mode, 'round', r.number, 'voided', r.voided,
      'team', g.team_code, 'set', g.set_label, 'solved', x.registration_id is not null,
      'round_over', ba.phase_of(r) = 'ended',
      'points', case when r.voided then 0 else coalesce(x.points, 0) end,
      'started_at', ba.ms(r.started_at), 'completed_at', ba.ms(x.completed_at), 'elapsed_ms', x.elapsed_ms,
      'attempts', g.attempts,
      'ranking_seconds', case when r.voided then null when x.registration_id is not null then x.elapsed_ms / 1000.0
         when ba.phase_of(r) = 'ended' then e.unsuccessful_time_seconds end)
    order by r.number, r.created_at, g.team_code)
    from ba.events e join ba.rounds r on r.event_id = e.id join ba.registrations g on g.round_id = r.id and g.removed_at is null
    left join ba.results x on x.registration_id = g.id
    where e.id = p_event and (p_round_number is null or r.number = p_round_number)), '[]'::jsonb);
end $$;

-- ---------- player functions ----------

create or replace function public.ba_join_info(p_join text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r ba.rounds; e ba.events;
begin
  select * into r from ba.rounds where join_code = upper(trim(p_join));
  if not found then perform ba.fail('BAD_JOIN'); end if;
  select * into e from ba.events where id = r.event_id;
  return jsonb_build_object('event_id', e.id, 'event_name', e.name, 'mode', e.mode, 'round', r.number,
    'open', ba.phase_of(r) in ('registration','briefing','ready'),
    'sets', (select coalesce(jsonb_agg(label order by label), '[]'::jsonb) from ba.challenge_sets where event_id = e.id and active));
end $$;

create or replace function public.ba_register(p_join text, p_team text, p_set text, p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r ba.rounds; e ba.events; g ba.registrations; v_team text; v_set text; v_hash text;
begin
  v_team := upper(regexp_replace(coalesce(p_team,''), '\s', '', 'g'));
  v_set := upper(regexp_replace(trim(coalesce(p_set,'')), '^set\s+', '', 'i'));
  if v_team !~ '^[A-Z0-9-]{1,12}$' then perform ba.fail('BAD_TEAM'); end if;
  if length(coalesce(p_token,'')) < 32 then perform ba.fail('BAD_TOKEN'); end if;
  v_hash := ba.token_hash(p_token);
  select * into r from ba.rounds where join_code = upper(trim(p_join)) for update;
  if not found then perform ba.fail('BAD_JOIN'); end if;
  select * into e from ba.events where id = r.event_id;
  -- same phone retrying after a lost reply
  select * into g from ba.registrations where round_id = r.id and token_hash = v_hash;
  if found and g.team_code = v_team then return jsonb_build_object('ok', true, 'event_id', e.id); end if;
  select * into g from ba.registrations where round_id = r.id and team_code = v_team and removed_at is null;
  if found then
    if g.token_hash is null and g.set_label = v_set then   -- released by host
      update ba.registrations set token_hash = v_hash where id = g.id;
      return jsonb_build_object('ok', true, 'event_id', e.id);
    end if;
    perform ba.fail('DUPLICATE_TEAM');
  end if;
  if ba.phase_of(r) not in ('registration','briefing','ready') then perform ba.fail('CLOSED'); end if;
  if not exists (select 1 from ba.challenge_sets where event_id = e.id and label = v_set and active) then perform ba.fail('BAD_SET_ID'); end if;
  if e.mode = 'competition' and exists (select 1 from ba.registrations q join ba.rounds o on o.id = q.round_id
       where o.event_id = e.id and not o.voided and q.removed_at is null and q.team_code = v_team) then
    perform ba.fail('TEAM_ALREADY_PLAYED');
  end if;
  if (select count(*) from ba.registrations where round_id = r.id and removed_at is null) >= e.expected_teams then perform ba.fail('ROUND_FULL'); end if;
  if exists (select 1 from ba.registrations where token_hash = v_hash) then perform ba.fail('BAD_TOKEN'); end if;
  insert into ba.registrations (round_id, team_code, set_label, token_hash) values (r.id, v_team, v_set, v_hash);
  return jsonb_build_object('ok', true, 'event_id', e.id);
end $$;

create or replace function public.ba_player_state(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g ba.registrations; r ba.rounds; e ba.events; x ba.results;
begin
  select * into g from ba.registrations where token_hash = ba.token_hash(p_token);
  if not found then return jsonb_build_object('gone', true, 'server_now', ba.ms(clock_timestamp())); end if;
  select * into r from ba.rounds where id = g.round_id;
  select * into e from ba.events where id = r.event_id;
  select * into x from ba.results where registration_id = g.id;
  return jsonb_build_object('server_now', ba.ms(clock_timestamp()), 'event_id', e.id, 'event_name', e.name, 'mode', e.mode,
    'join_code', r.join_code, 'round', ba.round_json(r), 'team', g.team_code, 'set', g.set_label,
    'attempts', g.attempts, 'max_attempts', e.max_attempts, 'next_allowed_at', ba.ms(g.next_allowed_at),
    'solved', x.registration_id is not null and not r.voided,
    'elapsed_ms', case when r.voided then null else x.elapsed_ms end,
    'points', case when r.voided then 0 else coalesce(x.points, 0) end);
end $$;

create or replace function public.ba_submit(p_token text, p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g ba.registrations; r ba.rounds; e ba.events; x ba.results; v_now timestamptz; v_ok boolean; v_wait int; v_ms bigint;
begin
  select * into g from ba.registrations where token_hash = ba.token_hash(p_token) for update;
  if not found then return jsonb_build_object('status', 'gone'); end if;
  select * into r from ba.rounds where id = g.round_id for share;
  if r.voided then return jsonb_build_object('status', 'closed'); end if;
  select * into x from ba.results where registration_id = g.id;
  if found then return jsonb_build_object('status', 'correct', 'elapsed_ms', x.elapsed_ms, 'points', 1); end if;
  select * into e from ba.events where id = r.event_id;
  v_now := clock_timestamp();   -- official time, taken after all locks
  if r.voided or r.ended_at is not null or (r.started_at is not null and v_now >= r.ends_at) then
    return jsonb_build_object('status', 'closed');
  end if;
  if r.started_at is null then return jsonb_build_object('status', 'not_started'); end if;
  if coalesce(p_code,'') !~ '^[0-9]{3}$' then return jsonb_build_object('status', 'invalid'); end if;
  if e.max_attempts > 0 and g.attempts >= e.max_attempts then return jsonb_build_object('status', 'locked'); end if;
  if g.next_allowed_at is not null and v_now < g.next_allowed_at then
    return jsonb_build_object('status', 'cooldown', 'next_allowed_at', ba.ms(g.next_allowed_at), 'server_now', ba.ms(v_now));
  end if;
  v_ok := exists (select 1 from ba.challenge_sets where event_id = e.id and label = g.set_label and code = p_code and active);
  insert into ba.submissions (registration_id, code, correct, submitted_at) values (g.id, p_code, v_ok, v_now);
  if v_ok then
    v_ms := floor(extract(epoch from (v_now - r.started_at)) * 1000)::bigint;
    update ba.registrations set attempts = attempts + 1, next_allowed_at = null where id = g.id;
    insert into ba.results (registration_id, completed_at, elapsed_ms) values (g.id, v_now, v_ms);
    return jsonb_build_object('status', 'correct', 'elapsed_ms', v_ms, 'points', 1);
  end if;
  v_wait := case when e.penalty_after > 0 and g.attempts + 1 >= e.penalty_after
                 then greatest(e.cooldown_seconds, e.penalty_cooldown_seconds) else e.cooldown_seconds end;
  update ba.registrations set attempts = attempts + 1, next_allowed_at = v_now + make_interval(secs => v_wait) where id = g.id;
  return jsonb_build_object('status', case when e.max_attempts > 0 and g.attempts + 1 >= e.max_attempts then 'locked' else 'wrong' end,
    'attempts', g.attempts + 1, 'next_allowed_at', ba.ms(v_now + make_interval(secs => v_wait)), 'server_now', ba.ms(v_now));
end $$;

-- ---------- permissions ----------

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'ba\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('ba_join_info','ba_register','ba_player_state','ba_submit') then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    else
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

-- ---------- first host ----------
-- If there is exactly one user account and no host yet, that user becomes the host.
insert into ba.hosts (user_id)
  select id from auth.users
  where not exists (select 1 from ba.hosts) and (select count(*) from auth.users) = 1;

select case when exists (select 1 from ba.hosts)
  then 'SUCCESS: database ready and host account registered.'
  else 'WAIT: no host yet. Create exactly ONE user (Authentication > Users), then run this file again.'
end as status;
