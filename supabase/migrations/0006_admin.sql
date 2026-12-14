-- Chowkitty 0006: admin dashboard for James and Gary (2026-12-14, James).
--
-- James: "an admin dashboard for Gary and I. With separate logins from our normal ones ... track
-- usage data such as number of logins, login attempts, failed logins and errors, concurrent
-- users ... create new departments and other stations and shifts, as well as somewhere to
-- manually reset people's passwords".
--
-- Who is an admin lives in public.admin_users. Nothing in the app can add a row: the table has no
-- grants to anon or authenticated, and there is no function that inserts into it. Only someone in
-- the Supabase SQL editor can (see the comment at the bottom). Every admin_* function below runs
-- only for service_role, which only the server (api/admin.ts, with the secret key kept in Vercel)
-- holds. The server checks the sign-in, the 2FA level of the session and this list on every call.
--
-- Admins see counts, people and departments. Nothing here reads a shift's books (no money, no
-- meals): the only things read from public.shifts are its station, shift, department and when it
-- was last saved.
--
-- Run once in the Supabase SQL editor after 0005. The last statement records it in the ledger.

create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  added_at timestamptz not null default now()
);
alter table public.admin_users enable row level security;

-- What the app reports: sign-ins, failed sign-ins, sign-ups, reset requests, sign-outs and errors.
-- Written only by the server (api/event.ts). email is kept for failed sign-ins only, so an admin can
-- see who is stuck and reset their password. ip_hash is a one-way hash, used to slow down floods.
create table public.app_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('sign_in', 'sign_in_failed', 'sign_up', 'reset_asked', 'sign_out', 'error')),
  user_id uuid references auth.users (id) on delete set null,
  email text check (length(email) <= 200),
  device text check (length(device) <= 64),
  detail text check (length(detail) <= 500),
  path text check (length(path) <= 100),
  build text check (length(build) <= 40),
  ip_hash text check (length(ip_hash) <= 64)
);
create index app_events_at_idx on public.app_events (at);
create index app_events_kind_at_idx on public.app_events (kind, at);
create index app_events_ip_at_idx on public.app_events (ip_hash, at);
alter table public.app_events enable row level security;

-- Who has the app open: one row per phone or computer per five minutes it was open.
-- Online now, peak online and daily active people come from here.
create table public.app_presence (
  bucket timestamptz not null,
  device text not null check (length(device) between 8 and 64),
  user_id uuid references auth.users (id) on delete set null,
  primary key (bucket, device)
);
create index app_presence_user_idx on public.app_presence (user_id, bucket);
alter table public.app_presence enable row level security;

-- Every change an admin makes, with the reference shown on their screen.
create table public.admin_actions (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  admin_id uuid references auth.users (id) on delete set null,
  action text not null check (length(action) <= 60),
  target text check (length(target) <= 200),
  ref text check (length(ref) <= 20)
);
create index admin_actions_at_idx on public.admin_actions (at);
alter table public.admin_actions enable row level security;

-- No policies on any of the four tables, and no table grants: only these functions reach them.
revoke all on public.admin_users, public.app_events, public.app_presence, public.admin_actions from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'revoke all on public.admin_users, public.app_events, public.app_presence, public.admin_actions from service_role';
  end if;
end $$;

-- ---------------------------------------------------------------- the server's questions

-- Is this sign-in an admin? Their name, or null.
create function public.admin_whoami(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select name from public.admin_users where user_id = p_user
$$;

-- Record what the app reported. Returns false when this address sent too much in the last minute.
create function public.log_app_event(
  p_kind text, p_user uuid, p_email text, p_device text, p_detail text, p_path text, p_build text, p_ip_hash text
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_ip_hash is not null and (
    select count(*) from public.app_events where ip_hash = p_ip_hash and at > now() - interval '1 minute'
  ) >= 30 then
    return false;
  end if;
  if p_kind = 'heartbeat' then
    if p_device is null or length(p_device) not between 8 and 64 then
      return false;
    end if;
    insert into public.app_presence (bucket, device, user_id)
    values (date_bin('5 minutes', now(), timestamptz '2000-01-01'), p_device, p_user)
    on conflict (bucket, device) do update set user_id = coalesce(excluded.user_id, public.app_presence.user_id);
  else
    insert into public.app_events (kind, user_id, email, device, detail, path, build, ip_hash)
    values (p_kind, p_user,
      case when p_kind in ('sign_in_failed', 'reset_asked') then left(lower(trim(p_email)), 200) end,
      left(p_device, 64), left(p_detail, 500), left(p_path, 100), left(p_build, 40), p_ip_hash);
  end if;
  -- Keep about six months.
  if random() < 0.005 then
    delete from public.app_events where at < now() - interval '180 days';
    delete from public.app_presence where bucket < now() - interval '180 days';
  end if;
  return true;
end
$$;

-- Everything on the Usage tab, as one answer. Days are counted in p_tz.
create function public.admin_usage(p_tz text default 'America/Los_Angeles') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text := case when exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz) then p_tz else 'America/Los_Angeles' end;
  v_today date := (now() at time zone v_tz)::date;
  v_out jsonb;
begin
  with
  admins as (select user_id from public.admin_users),
  users as (
    select u.id, u.created_at, u.last_sign_in_at from auth.users u
    where u.id not in (select user_id from admins)
  ),
  ev as (
    select e.*, (e.at at time zone v_tz)::date as day from public.app_events e
    where e.at > now() - interval '31 days' and (e.user_id is null or e.user_id not in (select user_id from admins))
  ),
  pres as (
    select p.*, (p.bucket at time zone v_tz)::date as day from public.app_presence p
    where p.bucket > now() - interval '31 days' and (p.user_id is null or p.user_id not in (select user_id from admins))
  ),
  per_bucket as (select bucket, day, count(*) as n from pres group by bucket, day),
  days as (select (v_today - g)::date as day from generate_series(0, 29) g)
  select jsonb_build_object(
    'today', v_today,
    'accounts', jsonb_build_object(
      'total', (select count(*) from users),
      'new7', (select count(*) from users where created_at > now() - interval '7 days'),
      'new30', (select count(*) from users where created_at > now() - interval '30 days'),
      'signedIn1', (select count(*) from users where last_sign_in_at > now() - interval '1 day'),
      'signedIn7', (select count(*) from users where last_sign_in_at > now() - interval '7 days'),
      'signedIn30', (select count(*) from users where last_sign_in_at > now() - interval '30 days')
    ),
    'online', jsonb_build_object(
      'now', (select count(distinct device) from pres where bucket >= now() - interval '10 minutes'),
      'nowSignedIn', (select count(distinct user_id) from pres where bucket >= now() - interval '10 minutes'),
      'peakToday', coalesce((select max(n) from per_bucket where day = v_today), 0),
      'peak30', coalesce((select max(n) from per_bucket), 0),
      'peak30At', (select bucket from per_bucket order by n desc, bucket desc limit 1)
    ),
    'active', jsonb_build_object(
      'day', (select count(distinct user_id) from pres where day = v_today),
      'week', (select count(distinct user_id) from pres where day > v_today - 7),
      'month', (select count(distinct user_id) from pres where day > v_today - 30),
      'visitorsWeek', (select count(distinct device) from pres where user_id is null and day > v_today - 7)
    ),
    'events', jsonb_build_object(
      'signIns1', (select count(*) from ev where kind = 'sign_in' and at > now() - interval '1 day'),
      'signIns7', (select count(*) from ev where kind = 'sign_in' and day > v_today - 7),
      'failed1', (select count(*) from ev where kind = 'sign_in_failed' and at > now() - interval '1 day'),
      'failed7', (select count(*) from ev where kind = 'sign_in_failed' and day > v_today - 7),
      'signUps7', (select count(*) from ev where kind = 'sign_up' and day > v_today - 7),
      'resets7', (select count(*) from ev where kind = 'reset_asked' and day > v_today - 7),
      'errors1', (select count(*) from ev where kind = 'error' and at > now() - interval '1 day'),
      'errors7', (select count(*) from ev where kind = 'error' and day > v_today - 7)
    ),
    'kitties', jsonb_build_object(
      'total', (select count(*) from public.shifts),
      'withCrew', (select count(*) from (select shift_id from public.shift_members group by shift_id having count(*) >= 2) x),
      'saved7', (select count(*) from public.shifts where updated_at > now() - interval '7 days'),
      'remindersOn', (select count(distinct user_id) from public.push_subscriptions)
    ),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', d.day,
        'active', (select count(distinct user_id) from pres p where p.day = d.day),
        'peakOnline', coalesce((select max(n) from per_bucket b where b.day = d.day), 0),
        'signIns', (select count(*) from ev e where e.day = d.day and e.kind = 'sign_in'),
        'failed', (select count(*) from ev e where e.day = d.day and e.kind = 'sign_in_failed'),
        'signUps', (select count(*) from ev e where e.day = d.day and e.kind = 'sign_up'),
        'errors', (select count(*) from ev e where e.day = d.day and e.kind = 'error')
      ) order by d.day), '[]'::jsonb)
      from days d
    ),
    'failedByEmail', (
      select coalesce(jsonb_agg(x order by x.n desc, x.last desc), '[]'::jsonb) from (
        select e.email, count(*) as n, max(e.at) as last,
          exists (select 1 from auth.users u where lower(u.email) = e.email) as "hasAccount"
        from ev e where e.kind = 'sign_in_failed' and e.email is not null and e.day > v_today - 7
        group by e.email order by count(*) desc limit 20
      ) x
    ),
    'recentErrors', (
      select coalesce(jsonb_agg(x order by x.at desc), '[]'::jsonb) from (
        select e.at, e.detail, e.path, e.build, u.email
        from public.app_events e left join auth.users u on u.id = e.user_id
        where e.kind = 'error' order by e.at desc limit 30
      ) x
    )
  ) into v_out;
  return v_out;
end
$$;

-- The People tab: everyone with a sign-in, newest sign-in first. Names, emails, which shifts
-- they're on and how they sign in. Nothing from the books.
create function public.admin_people(p_search text default '') returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x."lastSignIn" desc nulls last, x."createdAt" desc), '[]'::jsonb) from (
    select
      u.id,
      u.email,
      coalesce(p.name, u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name') as name,
      coalesce(u.raw_app_meta_data ->> 'provider', 'email') as provider,
      u.created_at as "createdAt",
      u.last_sign_in_at as "lastSignIn",
      (select max(pr.bucket) from public.app_presence pr where pr.user_id = u.id) as "lastSeen",
      (select coalesce(jsonb_agg(d.name || ', ' || s.station || ' ' || s.name order by d.name, s.station, s.name), '[]'::jsonb)
         from public.shift_members sm join public.shifts s on s.id = sm.shift_id join public.departments d on d.id = s.department_id
        where sm.user_id = u.id) as shifts,
      (select count(*) from public.app_events e
        where e.kind = 'sign_in_failed' and e.email = lower(u.email) and e.at > now() - interval '7 days') as "failed7",
      exists (select 1 from public.admin_users a where a.user_id = u.id) as "isAdmin"
    from auth.users u
    left join public.people p on p.user_id = u.id
    where coalesce(trim(p_search), '') = ''
       or u.email ilike '%' || trim(p_search) || '%'
       or p.name ilike '%' || trim(p_search) || '%'
    order by u.last_sign_in_at desc nulls last
    limit 200
  ) x
$$;

-- The Departments tab.
create function public.admin_departments() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', d.id,
    'name', d.name,
    'stationCount', d.station_count,
    'shiftLetters', to_jsonb(d.shift_letters),
    'kitties', (select count(*) from public.shifts s where s.department_id = d.id),
    'people', (select count(*) from public.people p where p.department_id = d.id),
    'highestStation', (select max(substring(s.station from 9)::integer) from public.shifts s where s.department_id = d.id),
    'lettersInUse', (select coalesce(jsonb_agg(distinct left(s.name, 1)), '[]'::jsonb) from public.shifts s where s.department_id = d.id)
  ) order by d.name), '[]'::jsonb)
  from public.departments d
$$;

-- Add a department (p_id null) or change one: its name, how many stations, which shift letters.
-- Stations and shifts that already have a kitty can't be taken away.
create function public.admin_save_department(
  p_admin uuid, p_id text, p_name text, p_station_count integer, p_letters text[], p_ref text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := trim(coalesce(p_name, ''));
  v_letters text[];
  v_id text := p_id;
  v_high integer;
  v_gone text;
begin
  if not exists (select 1 from public.admin_users where user_id = p_admin) then
    raise exception 'Only an admin can do that.' using errcode = '42501';
  end if;
  if length(v_name) not between 2 and 60 then
    raise exception 'Give the department a name, like Santa Rosa Fire.' using errcode = '22023';
  end if;
  if p_station_count is null or p_station_count not between 1 and 200 then
    raise exception 'A department has between 1 and 200 stations.' using errcode = '22023';
  end if;
  select array_agg(distinct upper(trim(l)) order by upper(trim(l))) into v_letters
  from unnest(coalesce(p_letters, '{}')) l where trim(l) <> '';
  if v_letters is null or cardinality(v_letters) not between 1 and 10
     or exists (select 1 from unnest(v_letters) l where l !~ '^[A-Z]$') then
    raise exception 'Shifts are single letters, like A, B and C (up to 10).' using errcode = '22023';
  end if;
  if exists (select 1 from public.departments where lower(name) = lower(v_name) and id is distinct from p_id) then
    raise exception 'There is already a department called %.', v_name using errcode = '23505';
  end if;

  if p_id is null then
    v_id := trim(both '-' from regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g'));
    if v_id = '' or exists (select 1 from public.departments where id = v_id) then
      v_id := v_id || '-' || left(replace(gen_random_uuid()::text, '-', ''), 6);
    end if;
    insert into public.departments (id, name, station_count, shift_letters)
    values (left(v_id, 60), v_name, p_station_count, v_letters)
    returning id into v_id;
    insert into public.admin_actions (admin_id, action, target, ref)
    values (p_admin, 'Added a department', v_name || ' (' || p_station_count || ' stations, shifts ' || array_to_string(v_letters, ', ') || ')', p_ref);
    return v_id;
  end if;

  perform 1 from public.departments where id = p_id for update;
  if not found then
    raise exception 'That department is gone. Reload the page.' using errcode = 'P0002';
  end if;
  select max(substring(station from 9)::integer) into v_high from public.shifts where department_id = p_id;
  if v_high is not null and p_station_count < v_high then
    raise exception 'Station % already has a kitty, so keep at least % stations.', v_high, v_high using errcode = '22023';
  end if;
  select string_agg(distinct left(s.name, 1), ', ') into v_gone from public.shifts s
  where s.department_id = p_id and not (left(s.name, 1) = any (v_letters));
  if v_gone is not null then
    raise exception 'Shift % already has a kitty, so it has to stay.', v_gone using errcode = '22023';
  end if;
  insert into public.admin_actions (admin_id, action, target, ref)
  select p_admin, 'Changed a department',
    v_name || ': ' || concat_ws('; ',
      case when d.name <> v_name then 'was ' || d.name end,
      case when d.station_count <> p_station_count then d.station_count || ' to ' || p_station_count || ' stations' end,
      case when d.shift_letters <> v_letters then 'shifts ' || array_to_string(d.shift_letters, ', ') || ' to ' || array_to_string(v_letters, ', ') end),
    p_ref
  from public.departments d where d.id = p_id;
  update public.departments set name = v_name, station_count = p_station_count, shift_letters = v_letters where id = p_id;
  return p_id;
end
$$;

-- An admin action done outside the database (a password reset), for the Activity tab.
create function public.admin_log(p_admin uuid, p_action text, p_target text, p_ref text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.admin_users where user_id = p_admin) then
    raise exception 'Only an admin can do that.' using errcode = '42501';
  end if;
  insert into public.admin_actions (admin_id, action, target, ref)
  values (p_admin, left(p_action, 60), left(p_target, 200), left(p_ref, 20));
end
$$;

-- The Activity tab: the last 100 admin changes, newest first.
create function public.admin_activity() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.at desc), '[]'::jsonb) from (
    select a.at, coalesce(au.name, 'Removed admin') as admin, a.action, a.target, a.ref
    from public.admin_actions a left join public.admin_users au on au.user_id = a.admin_id
    order by a.at desc limit 100
  ) x
$$;

-- ---------------------------------------------------------------- grants, named one by one

revoke execute on function public.admin_whoami(uuid) from public, anon, authenticated;
revoke execute on function public.log_app_event(text, uuid, text, text, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.admin_usage(text) from public, anon, authenticated;
revoke execute on function public.admin_people(text) from public, anon, authenticated;
revoke execute on function public.admin_departments() from public, anon, authenticated;
revoke execute on function public.admin_save_department(uuid, text, text, integer, text[], text) from public, anon, authenticated;
revoke execute on function public.admin_log(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.admin_activity() from public, anon, authenticated;
grant execute on function public.admin_whoami(uuid) to service_role;
grant execute on function public.log_app_event(text, uuid, text, text, text, text, text, text) to service_role;
grant execute on function public.admin_usage(text) to service_role;
grant execute on function public.admin_people(text) to service_role;
grant execute on function public.admin_departments() to service_role;
grant execute on function public.admin_save_department(uuid, text, text, integer, text[], text) to service_role;
grant execute on function public.admin_log(uuid, text, text, text) to service_role;
grant execute on function public.admin_activity() to service_role;

do $$
declare
  p text;
  t text;
  r text;
begin
  foreach p in array array['public.admin_whoami(uuid)', 'public.log_app_event(text,uuid,text,text,text,text,text,text)',
                           'public.admin_usage(text)', 'public.admin_people(text)', 'public.admin_departments()',
                           'public.admin_save_department(uuid,text,text,integer,text[],text)',
                           'public.admin_log(uuid,text,text,text)', 'public.admin_activity()'] loop
    foreach r in array array['anon', 'authenticated'] loop
      if has_function_privilege(r, p, 'EXECUTE') then
        raise exception 'grant check: % can call %', r, p;
      end if;
    end loop;
    if not has_function_privilege('service_role', p, 'EXECUTE') then
      raise exception 'grant check: the server cannot call %', p;
    end if;
  end loop;
  foreach t in array array['public.admin_users', 'public.app_events', 'public.app_presence', 'public.admin_actions'] loop
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      if has_table_privilege(r, t, 'SELECT') or has_table_privilege(r, t, 'INSERT')
         or has_table_privilege(r, t, 'UPDATE') or has_table_privilege(r, t, 'DELETE') then
        raise exception 'grant check: % can reach % directly', r, t;
      end if;
    end loop;
    if not (select relrowsecurity from pg_class where oid = t::regclass) then
      raise exception 'check: row security is off on %', t;
    end if;
  end loop;
  -- The dashboard's reads work against this database's auth tables (fails here, not on screen).
  perform public.admin_usage('America/Los_Angeles');
  perform public.admin_people('');
  perform public.admin_departments();
end
$$;

-- Making someone an admin is done here, by hand, never from the app or the dashboard:
-- 1. Supabase > Authentication > Users > Add user > Create new user, with a separate admin email.
-- 2. In the SQL editor:
--    insert into public.admin_users (user_id, name)
--    select id, 'James' from auth.users where email = 'admin-james@chowkitty.com';

-- ledger: everything above this line is hashed (scripts/migration-hash.mjs)
insert into public.migration_ledger (name, sha256) values ('0006_admin', 'c65a5613d5e6a68bb93322489034d3cf49b8c38e4496c627944e620ca6918d75');
