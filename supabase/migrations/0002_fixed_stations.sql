-- Chowkitty 0002: stations and shifts come from a fixed list (2026-12-13, James).
--
-- James: "station 1-11 and shifts A B C, so we dont get random names in databases ... so if
-- we want to do a department recap it will all be consistent". Each department lists its
-- stations and shifts once, here; the app reads the list instead of hard-coding it. One kitty
-- per station and shift: a second person picking a taken one is told to ask that shift's
-- treasurer for an invite. Nobody can rename a shift's station or shift after it starts.
-- Isolation is unchanged: no one reads another shift's books, and nothing here lists them.
--
-- Run once in the Supabase SQL editor after 0001. The last statement records it in the ledger.

create table public.departments (
  id text primary key,
  name text not null,
  -- Stations are "Station 1" to "Station <station_count>".
  station_count integer not null check (station_count between 1 and 200),
  -- Shift letters, shown as "A Shift", "B Shift", ...
  shift_letters text[] not null check (cardinality(shift_letters) between 1 and 10)
);
alter table public.departments enable row level security;
insert into public.departments (id, name, station_count, shift_letters)
values ('main', 'Department', 11, array['A', 'B', 'C']);

alter table public.shifts add column department_id text not null default 'main' references public.departments (id);

-- Shifts started before this list, when station and shift were typed (James typed "5" and "A"
-- on 2026-12-13), are converted to the list's names: the station's number, the shift's first
-- letter. The version goes up so open phones reload. Anything that still isn't on the list
-- stops the file at the checks below, and nothing in it is kept.
update public.shifts
set station = 'Station ' || ltrim((regexp_match(station, '[0-9]+'))[1], '0')
where station !~ '^Station [1-9][0-9]*$' and station ~ '[1-9]';
update public.shifts
set name = upper(left(trim(regexp_replace(name, 'shift', '', 'i')), 1)) || ' Shift'
where name !~ '^[A-Z] Shift$' and trim(regexp_replace(name, 'shift', '', 'i')) ~ '^[A-Za-z]$';
update public.shifts
set doc = jsonb_set(jsonb_set(doc, '{station}', to_jsonb(station)), '{name}', to_jsonb(name)),
    version = version + 1
where doc ->> 'station' is distinct from station or doc ->> 'name' is distinct from name;

-- Stops here if a shift was already started with a typed name that isn't on the list.
alter table public.shifts add constraint shifts_station_on_list
  check (station ~ '^Station [1-9][0-9]*$');
alter table public.shifts add constraint shifts_shift_on_list
  check (name ~ '^[A-Z] Shift$');
alter table public.shifts add constraint shifts_one_kitty_per_shift
  unique (department_id, station, name);

-- Is this station and shift on the department's list?
create function public.on_department_list(p_department text, p_station text, p_shift text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.departments d
    where d.id = p_department
      and p_station ~ '^Station [1-9][0-9]*$'
      and substring(p_station from 9)::integer between 1 and d.station_count
      and p_shift ~ '^[A-Z] Shift$'
      and left(p_shift, 1) = any (d.shift_letters)
  )
$$;

-- What "Start Your Shift" offers: the stations and shifts of the department.
create function public.start_options(p_department text default 'main')
returns table (stations text[], shifts text[])
language sql stable security definer set search_path = '' as $$
  select
    array(select 'Station ' || n from generate_series(1, d.station_count) n),
    array(select l || ' Shift' from unnest(d.shift_letters) l)
  from public.departments d where d.id = p_department
$$;

-- create_shift: as in 0001, plus the station and shift must be on the list, and taken ones
-- get a sentence that says what to do.
create or replace function public.create_shift(p_doc jsonb, p_tz text default 'America/Los_Angeles') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  perform public.check_doc(p_doc);
  if not public.on_department_list('main', trim(p_doc ->> 'station'), trim(p_doc ->> 'name')) then
    raise exception 'Pick your station and shift from the list.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.shifts s
    where s.department_id = 'main' and s.station = trim(p_doc ->> 'station') and s.name = trim(p_doc ->> 'name')
  ) then
    raise exception '% % already has a kitty. Ask its treasurer for an invite link.', trim(p_doc ->> 'station'), trim(p_doc ->> 'name')
      using errcode = '23505';
  end if;
  if p_tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz) then
    p_tz := 'America/Los_Angeles';
  end if;
  insert into public.shifts (station, name, tz, doc, created_by, updated_by)
  values (trim(p_doc ->> 'station'), trim(p_doc ->> 'name'), p_tz, p_doc, auth.uid(), auth.uid())
  returning id into v_id;
  insert into public.shift_members (shift_id, user_id, member_id)
  values (v_id, auth.uid(), p_doc ->> 'treasurerId');
  return v_id;
end
$$;

-- save_shift: as in 0001 (live body taken from the project after 0001 ran), plus the station
-- and shift can't change once the shift exists.
create or replace function public.save_shift(p_shift uuid, p_doc jsonb, p_version integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  s public.shifts;
  v_me text;
  v_role text;
  old_cooks jsonb;
  new_cooks jsonb;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  select * into s from public.shifts where id = p_shift for update;
  if not found then
    raise exception 'That shift is gone.' using errcode = 'P0002';
  end if;
  v_me := public.my_member_id(p_shift);
  if v_me is null then
    raise exception 'You are not on this shift.' using errcode = '42501';
  end if;
  if s.version <> p_version then
    raise exception 'Someone else saved first.' using errcode = '40001';
  end if;
  perform public.check_doc(p_doc);
  if trim(p_doc ->> 'station') <> s.station or trim(p_doc ->> 'name') <> s.name then
    raise exception 'The station and shift can''t be changed.' using errcode = '22023';
  end if;

  -- The role comes from the books as they were, never from what is being saved.
  v_role := public.shift_role(s.doc, v_me, (now() at time zone s.tz)::date);

  if v_role = 'crew' then
    if public.crew_locked_part(s.doc, v_me) is distinct from public.crew_locked_part(p_doc, v_me) then
      raise exception 'Only the treasurer can change that.' using errcode = '42501';
    end if;
    old_cooks := jsonb_build_object('cooks', s.doc -> 'tour' -> 'cooks', 'ok', s.doc -> 'tour' -> 'cookConfirmed');
    new_cooks := jsonb_build_object('cooks', p_doc -> 'tour' -> 'cooks', 'ok', p_doc -> 'tour' -> 'cookConfirmed');
    if old_cooks is distinct from new_cooks then
      -- The only cook change crew can make: "I'm cooking" puts themselves on day 1 and confirms.
      if not (
        jsonb_typeof(p_doc -> 'tour' -> 'cooks') = 'array'
        and jsonb_typeof(s.doc -> 'tour' -> 'cooks') = 'array'
        and p_doc -> 'tour' -> 'cooks' ->> 0 = v_me
        and (p_doc -> 'tour' ->> 'cookConfirmed')::boolean is true
        and coalesce((s.doc -> 'tour' ->> 'cookConfirmed')::boolean, false) is false
        and ((p_doc -> 'tour' -> 'cooks') - 0) = ((s.doc -> 'tour' -> 'cooks') - 0)
      ) then
        raise exception 'Only the treasurer can change who cooks.' using errcode = '42501';
      end if;
    end if;
  elsif v_role = 'co' then
    if (s.doc -> 'treasurerId', s.doc -> 'coTreasurers') is distinct from (p_doc -> 'treasurerId', p_doc -> 'coTreasurers') then
      raise exception 'Only the main treasurer can change who runs the books.' using errcode = '42501';
    end if;
  end if;

  update public.shifts
  set doc = p_doc,
      version = s.version + 1,
      updated_at = now(),
      updated_by = auth.uid()
  where id = p_shift;

  -- Someone taken off the crew list loses their sign-in to this shift too.
  delete from public.shift_members sm
  where sm.shift_id = p_shift
    and not exists (select 1 from jsonb_array_elements(p_doc -> 'members') m where m ->> 'id' = sm.member_id);
  delete from public.invites i
  where i.shift_id = p_shift and i.used_at is null
    and not exists (select 1 from jsonb_array_elements(p_doc -> 'members') m where m ->> 'id' = i.member_id);

  return s.version + 1;
end
$$;

-- ---------------------------------------------------------------- grants, named one by one

revoke all on table public.departments from public, anon, authenticated;
revoke execute on function public.on_department_list(text, text, text) from public, anon, authenticated;
revoke execute on function public.start_options(text) from public, anon;
grant execute on function public.start_options(text) to authenticated;
-- A replace keeps grants; restated so this file holds them too.
revoke execute on function public.create_shift(jsonb, text) from public, anon;
grant execute on function public.create_shift(jsonb, text) to authenticated;
revoke execute on function public.save_shift(uuid, jsonb, integer) from public, anon;
grant execute on function public.save_shift(uuid, jsonb, integer) to authenticated;

do $$
declare
  p text;
begin
  foreach p in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
    if has_table_privilege('anon', 'public.departments', p) or has_table_privilege('authenticated', 'public.departments', p) then
      raise exception 'grant check: departments has % for the app', p;
    end if;
  end loop;
  if has_function_privilege('anon', 'public.on_department_list(text,text,text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.on_department_list(text,text,text)', 'EXECUTE') then
    raise exception 'grant check: on_department_list is callable from the app';
  end if;
  foreach p in array array['public.start_options(text)', 'public.create_shift(jsonb,text)', 'public.save_shift(uuid,jsonb,integer)'] loop
    if has_function_privilege('anon', p, 'EXECUTE') then
      raise exception 'grant check: anon can call %', p;
    end if;
    if not has_function_privilege('authenticated', p, 'EXECUTE') then
      raise exception 'grant check: the app cannot call %', p;
    end if;
  end loop;
  if not (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = 'public.departments'::regclass) then
    raise exception 'grant check: row security is off on departments';
  end if;
  -- The bodies this file added are really live.
  if position('on_department_list' in (select prosrc from pg_proc where oid = 'public.create_shift(jsonb,text)'::regprocedure)) = 0
     or position('already has a kitty' in (select prosrc from pg_proc where oid = 'public.create_shift(jsonb,text)'::regprocedure)) = 0
     or position('can''''t be changed' in (select prosrc from pg_proc where oid = 'public.save_shift(uuid,jsonb,integer)'::regprocedure)) = 0
     or position('crew_locked_part' in (select prosrc from pg_proc where oid = 'public.save_shift(uuid,jsonb,integer)'::regprocedure)) = 0 then
    raise exception 'body check: create_shift or save_shift is not the 0002 version';
  end if;
end
$$;

-- ledger: everything above this line is hashed (scripts/migration-hash.mjs)
insert into public.migration_ledger (name, sha256) values ('0002_fixed_stations', 'fa32d2eab796441332827be9295197d5f8d8acd363a6d9d960516e68010c0122');
