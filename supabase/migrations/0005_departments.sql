-- Chowkitty 0005: departments by name, picked at first sign-in (2026-12-13, James).
--
-- James: "add a department name for the first time signin. Santa Rosa Fire is the first".
-- The one department from 0002 ('main') gets its real name. Start Your Shift now picks the
-- department first, then a station and shift from that department's list. A shift's books stay
-- isolated exactly as before; a department only groups stations for the list and a later recap.
--
-- Run once in the Supabase SQL editor after 0004. The last statement records it in the ledger.

update public.departments set name = 'Santa Rosa Fire' where id = 'main';

alter table public.departments add constraint departments_name_unique unique (name);

-- The departments someone can pick at first sign-in, by name.
create function public.department_options()
returns table (id text, name text)
language sql stable security definer set search_path = '' as $$
  select d.id, d.name from public.departments d order by d.name
$$;

-- create_shift: as in 0002, but the station and shift come from the department the person
-- picked (departmentId in the books; 'main' when an older app leaves it out).
create or replace function public.create_shift(p_doc jsonb, p_tz text default 'America/Los_Angeles') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_dept text := coalesce(nullif(trim(p_doc ->> 'departmentId'), ''), 'main');
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  perform public.check_doc(p_doc);
  if not exists (select 1 from public.departments where id = v_dept) then
    raise exception 'Pick your department from the list.' using errcode = '22023';
  end if;
  if not public.on_department_list(v_dept, trim(p_doc ->> 'station'), trim(p_doc ->> 'name')) then
    raise exception 'Pick your station and shift from the list.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.shifts s
    where s.department_id = v_dept and s.station = trim(p_doc ->> 'station') and s.name = trim(p_doc ->> 'name')
  ) then
    raise exception '% % already has a kitty. Ask its treasurer for an invite link.', trim(p_doc ->> 'station'), trim(p_doc ->> 'name')
      using errcode = '23505';
  end if;
  if p_tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz) then
    p_tz := 'America/Los_Angeles';
  end if;
  insert into public.shifts (department_id, station, name, tz, doc, created_by, updated_by)
  values (v_dept, trim(p_doc ->> 'station'), trim(p_doc ->> 'name'), p_tz, p_doc, auth.uid(), auth.uid())
  returning id into v_id;
  insert into public.shift_members (shift_id, user_id, member_id)
  values (v_id, auth.uid(), p_doc ->> 'treasurerId');
  return v_id;
end
$$;

-- ---------------------------------------------------------------- grants, named one by one

revoke execute on function public.department_options() from public, anon;
grant execute on function public.department_options() to authenticated;
revoke execute on function public.create_shift(jsonb, text) from public, anon;
grant execute on function public.create_shift(jsonb, text) to authenticated;

do $$
declare
  p text;
begin
  foreach p in array array['public.department_options()', 'public.create_shift(jsonb,text)'] loop
    if has_function_privilege('anon', p, 'EXECUTE') then
      raise exception 'grant check: anon can call %', p;
    end if;
    if not has_function_privilege('authenticated', p, 'EXECUTE') then
      raise exception 'grant check: the app cannot call %', p;
    end if;
  end loop;
  if (select name from public.departments where id = 'main') <> 'Santa Rosa Fire' then
    raise exception 'check: the first department is not named Santa Rosa Fire';
  end if;
  if position('v_dept' in (select prosrc from pg_proc where oid = 'public.create_shift(jsonb,text)'::regprocedure)) = 0 then
    raise exception 'body check: create_shift is not the 0005 version';
  end if;
end
$$;

-- ledger: everything above this line is hashed (scripts/migration-hash.mjs)
insert into public.migration_ledger (name, sha256) values ('0005_departments', 'a0e0c3ae9b03eda910be87d3f2252f1b3e2889be33062959cc06c52b726d8a47');
