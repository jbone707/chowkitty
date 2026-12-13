-- Chowkitty 0001: shared crew accounts (2026-12-13).
--
-- Each shift at each station is one row in public.shifts, holding that shift's books as one
-- document (the same shape the app kept on the phone in v1). Nobody can read a row unless
-- public.shift_members links their sign-in to a person on that shift. Nobody writes a table
-- directly: every write goes through a function below that checks the caller's role on the
-- server. The treasurer and active co-treasurers run the books; crew can only add receipts,
-- set a menu, ask for a meal, heart a meal, and say "I'm cooking".
--
-- Run once in the Supabase SQL editor. The last statement records this file in the ledger.

-- Ledger: one row per migration that ran to completion, with the hash of the file above
-- its ledger marker.
create table if not exists public.migration_ledger (
  name text primary key,
  sha256 text not null,
  applied_at timestamptz not null default now()
);

create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  station text not null,
  name text not null,
  -- Calendar dates in the books (a co-treasurer's end date) are read in this zone.
  tz text not null default 'America/Los_Angeles',
  doc jsonb not null,
  version integer not null default 1,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

-- Which sign-in is which person on a shift. One sign-in per person, one person per sign-in.
create table public.shift_members (
  shift_id uuid not null references public.shifts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  member_id text not null,
  joined_at timestamptz not null default now(),
  primary key (shift_id, user_id),
  unique (shift_id, member_id)
);
create index shift_members_user_idx on public.shift_members (user_id);

-- A personal invite link for one person on one shift. Used once, good for 14 days.
create table public.invites (
  token text primary key,
  shift_id uuid not null references public.shifts (id) on delete cascade,
  member_id text not null,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz
);
create index invites_shift_idx on public.invites (shift_id);

alter table public.migration_ledger enable row level security;
alter table public.shifts enable row level security;
alter table public.shift_members enable row level security;
alter table public.invites enable row level security;

-- ---------------------------------------------------------------- helpers

-- The person the signed-in user is on this shift, or null. Bypasses row security on purpose,
-- so the policies below can use it without looping.
create function public.my_member_id(p_shift uuid) returns text
language sql stable security definer set search_path = '' as $$
  select sm.member_id from public.shift_members sm
  where sm.shift_id = p_shift and sm.user_id = auth.uid()
$$;

create function public.is_shift_member(p_shift uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shift_members sm where sm.shift_id = p_shift and sm.user_id = auth.uid())
$$;

-- 'main' (the treasurer), 'co' (a co-treasurer whose end date has not passed), or 'crew'.
-- Mirrors src/lib/roles.ts: an end date is the last day they can act.
create function public.shift_role(p_doc jsonb, p_member text, p_today date) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_member is null then null
    when p_doc ->> 'treasurerId' = p_member then 'main'
    when exists (
      select 1 from jsonb_array_elements(coalesce(p_doc -> 'coTreasurers', '[]'::jsonb)) c
      where c ->> 'memberId' = p_member
        and (c ->> 'until' is null or (c ->> 'until')::date >= p_today)
    ) and exists (
      select 1 from jsonb_array_elements(coalesce(p_doc -> 'members', '[]'::jsonb)) m
      where m ->> 'id' = p_member
    ) then 'co'
    else 'crew'
  end
$$;

-- The books with everything crew may change taken out. A crew save is allowed only when
-- this is the same before and after. Crew may change: their own hearts, and on meals that
-- are still open, the receipts, menu and meal requests. "I'm cooking" is checked apart.
create function public.crew_locked_part(p_doc jsonb, p_me text) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  d jsonb := p_doc;
  t jsonb;
begin
  d := jsonb_set(d, '{favorites}', coalesce((
    select jsonb_agg(f order by n)
    from jsonb_array_elements(coalesce(d -> 'favorites', '[]'::jsonb)) with ordinality as x(f, n)
    where f ->> 'by' is distinct from p_me
  ), '[]'::jsonb));
  t := d -> 'tour';
  if t is not null and jsonb_typeof(t) = 'object' then
    t := t - 'cooks' - 'cookConfirmed';
    t := jsonb_set(t, '{meals}', coalesce((
      select jsonb_agg(case when m ->> 'status' = 'open' then m - 'receipts' - 'menu' - 'requests' else m end order by n)
      from jsonb_array_elements(coalesce(t -> 'meals', '[]'::jsonb)) with ordinality as x(m, n)
    ), '[]'::jsonb));
    d := jsonb_set(d, '{tour}', t);
  end if;
  return d;
end
$$;

-- Basic shape every saved book must have, so a bad save can't lock a shift out.
create function public.check_doc(p_doc jsonb) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_doc is null or jsonb_typeof(p_doc) <> 'object'
     or jsonb_typeof(p_doc -> 'members') is distinct from 'array'
     or coalesce(p_doc ->> 'treasurerId', '') = ''
     or coalesce(trim(p_doc ->> 'station'), '') = ''
     or coalesce(trim(p_doc ->> 'name'), '') = '' then
    raise exception 'The shift is missing its station, name or treasurer.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(p_doc -> 'members') m where m ->> 'id' = p_doc ->> 'treasurerId'
  ) then
    raise exception 'The treasurer has to be on the crew list.' using errcode = '22023';
  end if;
end
$$;

-- ---------------------------------------------------------------- row security

-- Read: only people linked to that shift. No policy allows insert, update or delete, so
-- every write goes through the functions below.
create policy shifts_read on public.shifts
  for select to authenticated using (public.is_shift_member(id));

create policy shift_members_read on public.shift_members
  for select to authenticated using (public.is_shift_member(shift_id));

-- invites and migration_ledger have row security on and no policies: nobody reads them directly.

-- ---------------------------------------------------------------- actions

-- Start a new shift. The caller becomes its treasurer.
create function public.create_shift(p_doc jsonb, p_tz text default 'America/Los_Angeles') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  perform public.check_doc(p_doc);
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

-- Save the shift's books. p_version is the version the phone last read; if someone else
-- saved since, this refuses with 40001 and the phone reloads and tries its change again.
create function public.save_shift(p_shift uuid, p_doc jsonb, p_version integer) returns integer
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
      station = trim(p_doc ->> 'station'),
      name = trim(p_doc ->> 'name'),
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

-- Treasurer (or active co-treasurer): make a personal invite link for one person on the crew.
-- Any earlier unused link for that person stops working.
create function public.create_invite(p_shift uuid, p_member text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  s public.shifts;
  v_me text;
  v_token text;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  select * into s from public.shifts where id = p_shift;
  v_me := public.my_member_id(p_shift);
  if not found or v_me is null or public.shift_role(s.doc, v_me, (now() at time zone s.tz)::date) = 'crew' then
    raise exception 'Only the treasurer can invite people.' using errcode = '42501';
  end if;
  if not exists (select 1 from jsonb_array_elements(s.doc -> 'members') m where m ->> 'id' = p_member) then
    raise exception 'Add them to the crew first.' using errcode = '22023';
  end if;
  if exists (select 1 from public.shift_members sm where sm.shift_id = p_shift and sm.member_id = p_member) then
    raise exception 'They already joined.' using errcode = '23505';
  end if;
  delete from public.invites i where i.shift_id = p_shift and i.member_id = p_member and i.used_at is null;
  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.invites (token, shift_id, member_id, created_by)
  values (v_token, p_shift, p_member, auth.uid());
  return v_token;
end
$$;

-- What an invite link is for, so the join screen can say "Join Station 7 C Shift as Mike R."
-- Works before sign-in; the token is the secret.
create function public.invite_info(p_token text)
returns table (station text, shift_name text, member_name text, status text)
language sql stable security definer set search_path = '' as $$
  select s.station, s.name,
    (select m ->> 'name' from jsonb_array_elements(s.doc -> 'members') m where m ->> 'id' = i.member_id limit 1),
    case
      when i.used_at is not null then 'used'
      when i.expires_at < now() then 'expired'
      else 'ok'
    end
  from public.invites i join public.shifts s on s.id = i.shift_id
  where i.token = p_token
$$;

-- The signed-in person takes their invite: their sign-in becomes that person on that shift.
create function public.accept_invite(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  i public.invites;
  v_linked text;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  select * into i from public.invites where token = p_token for update;
  if not found then
    raise exception 'That invite link doesn''t work. Ask your treasurer for a new one.' using errcode = 'P0002';
  end if;
  if i.used_at is not null then
    if i.used_by = auth.uid() then
      return i.shift_id;
    end if;
    raise exception 'That invite link was already used. Ask your treasurer for a new one.' using errcode = '22023';
  end if;
  if i.expires_at < now() then
    raise exception 'That invite link ran out. Ask your treasurer for a new one.' using errcode = '22023';
  end if;
  select sm.member_id into v_linked from public.shift_members sm where sm.shift_id = i.shift_id and sm.user_id = auth.uid();
  if v_linked is not null and v_linked <> i.member_id then
    raise exception 'You''re already on this shift under another name.' using errcode = '23505';
  end if;
  if exists (select 1 from public.shift_members sm where sm.shift_id = i.shift_id and sm.member_id = i.member_id and sm.user_id <> auth.uid()) then
    raise exception 'Someone already joined as that person. Ask your treasurer.' using errcode = '23505';
  end if;
  insert into public.shift_members (shift_id, user_id, member_id)
  values (i.shift_id, auth.uid(), i.member_id)
  on conflict do nothing;
  update public.invites set used_by = auth.uid(), used_at = now() where token = p_token;
  return i.shift_id;
end
$$;

-- Treasurer: turn off one person's sign-in to this shift (a lost phone, the wrong person).
-- They stay on the crew list. The main treasurer's own sign-in can't be removed this way.
create function public.remove_access(p_shift uuid, p_member text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.shifts;
  v_me text;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  select * into s from public.shifts where id = p_shift;
  v_me := public.my_member_id(p_shift);
  if not found or v_me is null or public.shift_role(s.doc, v_me, (now() at time zone s.tz)::date) = 'crew' then
    raise exception 'Only the treasurer can do that.' using errcode = '42501';
  end if;
  if p_member = s.doc ->> 'treasurerId' then
    raise exception 'The treasurer''s own sign-in stays on.' using errcode = '22023';
  end if;
  delete from public.shift_members where shift_id = p_shift and member_id = p_member;
  delete from public.invites where shift_id = p_shift and member_id = p_member and used_at is null;
end
$$;

-- ---------------------------------------------------------------- grants, named one by one

revoke all on table public.migration_ledger from public, anon, authenticated;
revoke all on table public.shifts from public, anon, authenticated;
revoke all on table public.shift_members from public, anon, authenticated;
revoke all on table public.invites from public, anon, authenticated;
grant select on table public.shifts to authenticated;
grant select on table public.shift_members to authenticated;

revoke execute on function public.my_member_id(uuid) from public, anon, authenticated;
revoke execute on function public.is_shift_member(uuid) from public, anon;
grant execute on function public.is_shift_member(uuid) to authenticated;
revoke execute on function public.shift_role(jsonb, text, date) from public, anon, authenticated;
revoke execute on function public.crew_locked_part(jsonb, text) from public, anon, authenticated;
revoke execute on function public.check_doc(jsonb) from public, anon, authenticated;
revoke execute on function public.create_shift(jsonb, text) from public, anon;
grant execute on function public.create_shift(jsonb, text) to authenticated;
revoke execute on function public.save_shift(uuid, jsonb, integer) from public, anon;
grant execute on function public.save_shift(uuid, jsonb, integer) to authenticated;
revoke execute on function public.create_invite(uuid, text) from public, anon;
grant execute on function public.create_invite(uuid, text) to authenticated;
revoke execute on function public.invite_info(text) from public;
grant execute on function public.invite_info(text) to anon, authenticated;
revoke execute on function public.accept_invite(text) from public, anon;
grant execute on function public.accept_invite(text) to authenticated;
revoke execute on function public.remove_access(uuid, text) from public, anon;
grant execute on function public.remove_access(uuid, text) to authenticated;

-- Live updates between phones. Supabase checks the read policy above before sending a change.
do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.shifts;
  end if;
end
$$;

-- Assert the grants. Supabase can hand new tables and functions to anon by default; this
-- stops the file before its ledger row if anything is wider than intended.
do $$
declare
  t text;
  p text;
begin
  foreach t in array array['public.shifts', 'public.shift_members', 'public.invites', 'public.migration_ledger'] loop
    foreach p in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
      if has_table_privilege('anon', t, p) then
        raise exception 'grant check: anon has % on %', p, t;
      end if;
      if has_table_privilege('authenticated', t, p)
         and not (p = 'SELECT' and t in ('public.shifts', 'public.shift_members')) then
        raise exception 'grant check: authenticated has % on %', p, t;
      end if;
    end loop;
  end loop;
  foreach p in array array[
    'public.my_member_id(uuid)', 'public.shift_role(jsonb,text,date)',
    'public.crew_locked_part(jsonb,text)', 'public.check_doc(jsonb)'
  ] loop
    if has_function_privilege('anon', p, 'EXECUTE') or has_function_privilege('authenticated', p, 'EXECUTE') then
      raise exception 'grant check: % is callable from the app', p;
    end if;
  end loop;
  foreach p in array array[
    'public.is_shift_member(uuid)', 'public.create_shift(jsonb,text)', 'public.save_shift(uuid,jsonb,integer)',
    'public.create_invite(uuid,text)', 'public.accept_invite(text)', 'public.remove_access(uuid,text)'
  ] loop
    if has_function_privilege('anon', p, 'EXECUTE') then
      raise exception 'grant check: anon can call %', p;
    end if;
  end loop;
  foreach t in array array['public.shifts', 'public.shift_members', 'public.invites', 'public.migration_ledger'] loop
    if not (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = t::regclass) then
      raise exception 'grant check: row security is off on %', t;
    end if;
  end loop;
end
$$;

-- ledger: everything above this line is hashed (scripts/migration-hash.mjs)
insert into public.migration_ledger (name, sha256) values ('0001_shared_crews', 'df22caf1d4b479178fd91b0127586052a26021fa8d6f49d726d9430f28c278e7');
