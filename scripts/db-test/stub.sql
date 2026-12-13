-- A local stand-in for the parts of Supabase the migration relies on: the anon and
-- authenticated roles, auth.users, auth.uid() read from the request's user id, and
-- Supabase's default privileges (new tables and functions handed to anon and authenticated),
-- so the migration's revokes and grant assertions are tested against the same defaults.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'), -- tA: treasurer of shift A
  ('00000000-0000-0000-0000-00000000000c'), -- cA: crew on shift A
  ('00000000-0000-0000-0000-0000000000c0'), -- coA: co-treasurer on shift A
  ('00000000-0000-0000-0000-00000000000b'), -- tB: treasurer of shift B
  ('00000000-0000-0000-0000-0000000000ff'); -- x: signed in, on no shift
