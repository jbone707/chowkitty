-- Chowkitty 0005: departments by name, picked at first sign-in (2026-12-13, James).
--
-- James: "add a department name for the first time signin. Santa Rosa Fire is the first".
-- The one department from 0002 ('main') gets its real name. Start Your Shift now picks the
-- department first, then a station and shift from that department's list. A shift's books stay
-- isolated exactly as before; a department only groups stations for the list and a later recap.
--
-- James, same day: "they just get added to that shift. the idea being that its slowly building up
-- the department and people need the ability to change stations or shifts." So anyone signed in
-- who picks a station and shift that already has a kitty joins it as crew right away (join_shift);
-- if the crew list already has their name and nobody has claimed it, it becomes theirs. They can
-- leave a shift (leave_shift) and join another. The treasurer job is handed over in the books
-- (Settings > Crew > Make treasurer), which save_shift already allows the main treasurer.
-- Trade-off James chose: anyone in the department can open any shift's books by picking it.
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

-- Which stations and shifts already have a kitty, so the picker can say "Join" or "Start".
create function public.kitties_in(p_department text)
returns table (station text, shift text)
language sql stable security definer set search_path = '' as $$
  select s.station, s.name from public.shifts s
  where s.department_id = p_department and auth.uid() is not null
  order by s.station, s.name
$$;

-- Join a shift's kitty as crew. Claims an unclaimed name on the crew list that matches,
-- or adds the person to the crew list and the end of the cook rotation.
create function public.join_shift(p_department text, p_station text, p_shift text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  s public.shifts;
  v_name text := trim(coalesce(p_name, ''));
  v_member text;
  v_doc jsonb;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  if length(v_name) not between 1 and 60 then
    raise exception 'Enter your name the way the crew knows it, like Mike R.' using errcode = '22023';
  end if;
  select * into s from public.shifts
  where department_id = p_department and station = trim(p_station) and name = trim(p_shift)
  for update;
  if s.id is null then
    raise exception 'That shift has no kitty yet.' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.shift_members where shift_id = s.id and user_id = auth.uid()) then
    return s.id;
  end if;
  select m ->> 'id' into v_member
  from jsonb_array_elements(s.doc -> 'members') m
  where lower(trim(m ->> 'name')) = lower(v_name)
    and not exists (select 1 from public.shift_members sm where sm.shift_id = s.id and sm.member_id = m ->> 'id')
  limit 1;
  v_doc := s.doc;
  if v_member is null then
    v_member := 'member-' || replace(gen_random_uuid()::text, '-', '');
    v_doc := jsonb_set(v_doc, '{members}', coalesce(v_doc -> 'members', '[]'::jsonb)
      || jsonb_build_array(jsonb_build_object('id', v_member, 'name', v_name, 'role', 'Crew')));
    v_doc := jsonb_set(v_doc, '{rotation}', coalesce(v_doc -> 'rotation', '[]'::jsonb) || to_jsonb(v_member));
    update public.shifts set doc = v_doc, version = version + 1, updated_by = auth.uid(), updated_at = now()
    where id = s.id;
  end if;
  insert into public.shift_members (shift_id, user_id, member_id) values (s.id, auth.uid(), v_member);
  return s.id;
end
$$;

-- Leave a shift (moving to another station or shift). Their name stays in the books for the
-- meals they were part of. The main treasurer hands the job over first.
create function public.leave_shift(p_shift uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me text := public.my_member_id(p_shift);
begin
  if v_me is null then
    return;
  end if;
  if v_me = (select doc ->> 'treasurerId' from public.shifts where id = p_shift) then
    raise exception 'Make someone else treasurer first (Settings, then Crew).' using errcode = '22023';
  end if;
  delete from public.shift_members where shift_id = p_shift and user_id = auth.uid();
end
$$;

-- ---------------------------------------------------------------- grants, named one by one

revoke execute on function public.department_options() from public, anon;
grant execute on function public.department_options() to authenticated;
revoke execute on function public.kitties_in(text) from public, anon;
grant execute on function public.kitties_in(text) to authenticated;
revoke execute on function public.join_shift(text, text, text, text) from public, anon;
grant execute on function public.join_shift(text, text, text, text) to authenticated;
revoke execute on function public.leave_shift(uuid) from public, anon;
grant execute on function public.leave_shift(uuid) to authenticated;
revoke execute on function public.create_shift(jsonb, text) from public, anon;
grant execute on function public.create_shift(jsonb, text) to authenticated;

do $$
declare
  p text;
begin
  foreach p in array array['public.department_options()', 'public.create_shift(jsonb,text)', 'public.kitties_in(text)',
                           'public.join_shift(text,text,text,text)', 'public.leave_shift(uuid)'] loop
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
insert into public.migration_ledger (name, sha256) values ('0005_departments', 'd1c11de5105f4a531374dc341007974da840de7d2668a608e26e6516f9f4e21f');
