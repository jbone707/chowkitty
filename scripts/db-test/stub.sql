-- A local stand-in for the parts of Supabase the migration relies on: the anon and
-- authenticated roles, auth.users, auth.uid() read from the request's user id, and
-- Supabase's default privileges (new tables and functions handed to anon and authenticated),
-- so the migration's revokes and grant assertions are tested against the same defaults.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
alter role service_role bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  created_at timestamptz default now(),
  last_sign_in_at timestamptz,
  raw_app_meta_data jsonb default '{}',
  raw_user_meta_data jsonb default '{}'
);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
grant usage on schema public to service_role;
insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'), -- tA: treasurer of shift A
  ('00000000-0000-0000-0000-00000000000c'), -- cA: crew on shift A
  ('00000000-0000-0000-0000-0000000000c0'), -- coA: co-treasurer on shift A
  ('00000000-0000-0000-0000-00000000000b'), -- tB: treasurer of shift B
  ('00000000-0000-0000-0000-0000000000ff'), -- x: signed in, on no shift
  ('00000000-0000-0000-0000-0000000000ad'); -- ad: an admin account (0006)
update auth.users set email = left(id::text, 4) || right(id::text, 2) || '@example.com', last_sign_in_at = now();
