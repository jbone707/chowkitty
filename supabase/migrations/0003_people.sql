-- Chowkitty 0003: find people by name, invite anyone new (2026-12-13, James).
--
-- James: "when a name gets typed in for like an cover person or something it should pull the
-- person from the database and if they dont appear a general invitation link should be
-- created that can be sent to them".
--
-- public.people is the department's list of firefighters: a name, the shift they belong to,
-- and their sign-in once they have one. It holds no money and no meals. It is the one thing
-- shared across shifts, and only through search_people, which returns names and home
-- station and shift to people signed in to a shift in the same department. Every shift's books
-- stay private exactly as before.
--
-- Run once in the Supabase SQL editor after 0002. The last statement records it in the ledger.

create table public.people (
  id uuid primary key default gen_random_uuid(),
  department_id text not null default 'main' references public.departments (id),
  user_id uuid unique references auth.users (id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 60),
  -- The shift they belong to (their first one), to tell two people with the same name apart.
  home_shift_id uuid references public.shifts (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index people_department_idx on public.people (department_id);
alter table public.people enable row level security;

-- A general invite: for someone not in the list yet. Joining gives them a sign-in in the
-- department, not access to the shift that invited them.
create table public.person_invites (
  token text primary key,
  person_id uuid not null references public.people (id) on delete cascade,
  shift_id uuid references public.shifts (id) on delete set null,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz
);
alter table public.person_invites enable row level security;

-- Everyone who joins a shift is in the list, under the name on that shift's crew list.
create function public.person_on_join() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.people (department_id, user_id, name, home_shift_id, created_by)
  select s.department_id, new.user_id,
    left(coalesce((select trim(m ->> 'name') from jsonb_array_elements(s.doc -> 'members') m where m ->> 'id' = new.member_id limit 1), 'Firefighter'), 60),
    s.id, new.user_id
  from public.shifts s where s.id = new.shift_id
  on conflict (user_id) do update
    set home_shift_id = coalesce(public.people.home_shift_id, excluded.home_shift_id);
  return new;
end
$$;
create trigger shift_members_person after insert on public.shift_members
  for each row execute function public.person_on_join();

-- People already signed in before this file.
insert into public.people (department_id, user_id, name, home_shift_id, created_by)
select distinct on (sm.user_id) s.department_id, sm.user_id,
  left(coalesce((select trim(m ->> 'name') from jsonb_array_elements(s.doc -> 'members') m where m ->> 'id' = sm.member_id limit 1), 'Firefighter'), 60),
  s.id, sm.user_id
from public.shift_members sm join public.shifts s on s.id = sm.shift_id
order by sm.user_id, sm.joined_at
on conflict (user_id) do nothing;

-- Names that match what's typed, for someone signed in to the department.
-- Two letters at least, eight answers at most. Names and home station and shift only.
create function public.search_people(p_query text)
returns table (id uuid, name text, home text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_dept text;
  q text := trim(coalesce(p_query, ''));
begin
  -- Signed in to a shift, or joined the department through a general invite.
  select coalesce(
    (select s.department_id from public.shift_members sm join public.shifts s on s.id = sm.shift_id
     where sm.user_id = auth.uid() limit 1),
    (select p.department_id from public.people p where p.user_id = auth.uid()))
  into v_dept;
  if v_dept is null or length(q) < 2 then
    return;
  end if;
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
    select p.id, p.name, case when h.id is null then null else h.station || ' ' || h.name end
    from public.people p left join public.shifts h on h.id = p.home_shift_id
    where p.department_id = v_dept
      and (p.name ilike q || '%' or p.name ilike '% ' || q || '%')
    order by p.name, h.station, h.name
    limit 8;
end
$$;

-- Treasurer: a general invite for someone who isn't in the list yet.
-- Gives back the link's token and the new person's id, so the shift can remember who it is.
create function public.invite_person(p_shift uuid, p_name text)
returns table (token text, person_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  s public.shifts;
  v_me text;
  v_person uuid;
  v_token text;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  select * into s from public.shifts where id = p_shift;
  v_me := public.my_member_id(p_shift);
  if s.id is null or v_me is null or public.shift_role(s.doc, v_me, (now() at time zone s.tz)::date) = 'crew' then
    raise exception 'Only the treasurer can invite people.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'Enter their name, like Alex P.' using errcode = '22023';
  end if;
  insert into public.people (department_id, name, created_by)
  values (s.department_id, trim(p_name), auth.uid())
  returning id into v_person;
  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.person_invites (token, person_id, shift_id, created_by)
  values (v_token, v_person, p_shift, auth.uid());
  return query select v_token, v_person;
end
$$;

-- What a general invite is for, so the sign-in screen can greet them. Works before sign-in.
create function public.person_invite_info(p_token text)
returns table (person_name text, from_shift text, status text)
language sql stable security definer set search_path = '' as $$
  select p.name,
    case when s.id is null then null else s.station || ' ' || s.name end,
    case
      when i.used_at is not null then 'used'
      when i.expires_at < now() then 'expired'
      else 'ok'
    end
  from public.person_invites i
  join public.people p on p.id = i.person_id
  left join public.shifts s on s.id = i.shift_id
  where i.token = p_token
$$;

-- The signed-in person takes a general invite: the name in the list becomes theirs. Someone
-- already in the list keeps their own entry, and the invite is simply used up.
create function public.accept_person_invite(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  i public.person_invites;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  select * into i from public.person_invites where token = p_token for update;
  if not found then
    raise exception 'That invite link doesn''t work. Ask for a new one.' using errcode = 'P0002';
  end if;
  if i.used_at is not null then
    if i.used_by = auth.uid() then
      return;
    end if;
    raise exception 'That invite link was already used. Ask for a new one.' using errcode = '22023';
  end if;
  if i.expires_at < now() then
    raise exception 'That invite link ran out. Ask for a new one.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.people where user_id = auth.uid()) then
    update public.people set user_id = auth.uid() where id = i.person_id and user_id is null;
  end if;
  update public.person_invites set used_by = auth.uid(), used_at = now() where token = p_token;
end
$$;

-- ---------------------------------------------------------------- grants, named one by one

revoke all on table public.people from public, anon, authenticated;
revoke all on table public.person_invites from public, anon, authenticated;
revoke execute on function public.person_on_join() from public, anon, authenticated;
revoke execute on function public.search_people(text) from public, anon;
grant execute on function public.search_people(text) to authenticated;
revoke execute on function public.invite_person(uuid, text) from public, anon;
grant execute on function public.invite_person(uuid, text) to authenticated;
revoke execute on function public.person_invite_info(text) from public;
grant execute on function public.person_invite_info(text) to anon, authenticated;
revoke execute on function public.accept_person_invite(text) from public, anon;
grant execute on function public.accept_person_invite(text) to authenticated;

do $$
declare
  t text;
  p text;
begin
  foreach t in array array['public.people', 'public.person_invites'] loop
    foreach p in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
      if has_table_privilege('anon', t, p) or has_table_privilege('authenticated', t, p) then
        raise exception 'grant check: % has % for the app', t, p;
      end if;
    end loop;
    if not (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = t::regclass) then
      raise exception 'grant check: row security is off on %', t;
    end if;
  end loop;
  if has_function_privilege('authenticated', 'public.person_on_join()', 'EXECUTE') then
    raise exception 'grant check: person_on_join is callable from the app';
  end if;
  foreach p in array array['public.search_people(text)', 'public.invite_person(uuid,text)', 'public.accept_person_invite(text)'] loop
    if has_function_privilege('anon', p, 'EXECUTE') then
      raise exception 'grant check: anon can call %', p;
    end if;
    if not has_function_privilege('authenticated', p, 'EXECUTE') then
      raise exception 'grant check: the app cannot call %', p;
    end if;
  end loop;
end
$$;

-- ledger: everything above this line is hashed (scripts/migration-hash.mjs)
insert into public.migration_ledger (name, sha256) values ('0003_people', 'c052ea6c0b834819582fb5aba6b3ff9644349297a9c243fbd57b232c53f3c0fc');
