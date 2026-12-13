-- Chowkitty 0004: pay in the app with free apps, "I paid", and pay reminders by push (2026-12-13, James).
--
-- James: "what if the app sends a push notification to the person to pay with a link of the users
-- choice and then has the ability somehow to confirm thru that push that they paid and then the app
-- tracks that and the treasurer can find people who didnt later in the month thru a check".
--
-- Chowkitty never holds or moves money. Crew can now, through the normal save:
--   * set their own pay usernames (members[].pay, their own entry only);
--   * say "I paid": add, change or take back their OWN payments that carry a claim and are not
--     confirmed yet (settlements with "claim", from = them);
--   * answer a claim made to them (to = them, never the kitty): confirm it, or take it off and
--     add a dispute about it (disputes with to = them).
-- Everything else stays the treasurer's, exactly as in 0001. Confirming payments to the kitty is
-- the treasurer's (and co-treasurers') job, which they could already do.
--
-- Push: one row per phone that turned on pay reminders. Nobody reads the table directly. A phone
-- saves its own subscription; the push sender (api/push.ts, running as the signed-in person who
-- asked) gets the subscriptions of people on a shift only if that person is on the shift too.
--
-- crew_locked_part starts from its live body (0001; 0002 and 0003 did not change it). Check before
-- running: select pg_get_functiondef('public.crew_locked_part(jsonb,text)'::regprocedure);
-- Run once in the Supabase SQL editor after 0003. The last statement records it in the ledger.

create or replace function public.crew_locked_part(p_doc jsonb, p_me text) returns jsonb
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
  -- 0004: their own pay usernames.
  d := jsonb_set(d, '{members}', coalesce((
    select jsonb_agg(case when m ->> 'id' = p_me then m - 'pay' else m end order by n)
    from jsonb_array_elements(coalesce(d -> 'members', '[]'::jsonb)) with ordinality as x(m, n)
  ), '[]'::jsonb));
  -- 0004: their own unconfirmed "I paid", and claims made to them (not to the kitty).
  d := jsonb_set(d, '{settlements}', coalesce((
    select jsonb_agg(s order by n)
    from jsonb_array_elements(coalesce(d -> 'settlements', '[]'::jsonb)) with ordinality as x(s, n)
    where not coalesce(
      jsonb_typeof(s -> 'claim') = 'object' and (
        (s ->> 'from' = p_me and coalesce((s -> 'claim' ->> 'confirmed')::boolean, false) is false)
        or (s ->> 'to' = p_me and s ->> 'to' <> 'kitty')
      ), false)
  ), '[]'::jsonb));
  -- 0004: disputes about payments made to them.
  if d ? 'disputes' then
    d := jsonb_set(d, '{disputes}', coalesce((
      select jsonb_agg(x order by n)
      from jsonb_array_elements(d -> 'disputes') with ordinality as y(x, n)
      where coalesce(x ->> 'to' is distinct from p_me or x ->> 'to' = 'kitty', true)
    ), '[]'::jsonb));
    if d -> 'disputes' = '[]'::jsonb then d := d - 'disputes'; end if;
  end if;
  return d;
end
$$;

-- ---------------------------------------------------------------- push reminders

create table public.push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://' and length(endpoint) < 1000),
  user_id uuid not null,
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 8 and 100),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
-- No policies: nobody reads or writes the table directly.

-- This phone turned on pay reminders. A phone that changes hands moves to the new sign-in.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end
$$;

-- This phone turned reminders off (or signed out).
create function public.forget_push_subscription(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- Does this sign-in have reminders on, on any phone? (Shown on screen; read from the server.)
create function public.my_push_count() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.push_subscriptions where user_id = auth.uid()
$$;

-- For the push sender: the phones of these people on this shift. Only for someone on that shift.
create function public.push_targets(p_shift uuid, p_members text[])
returns table (member_id text, endpoint text, p256dh text, auth text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_member_id(p_shift) is null then
    raise exception 'You are not on this shift.' using errcode = '42501';
  end if;
  return query
    select sm.member_id, ps.endpoint, ps.p256dh, ps.auth
    from public.shift_members sm
    join public.push_subscriptions ps on ps.user_id = sm.user_id
    where sm.shift_id = p_shift and sm.member_id = any (p_members);
end
$$;

-- For the push sender: a phone the push service says is gone. Only phones of people on a shift
-- the caller is on.
create function public.drop_push_endpoint(p_shift uuid, p_endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_member_id(p_shift) is null then
    raise exception 'You are not on this shift.' using errcode = '42501';
  end if;
  delete from public.push_subscriptions ps
  where ps.endpoint = p_endpoint
    and exists (select 1 from public.shift_members sm where sm.shift_id = p_shift and sm.user_id = ps.user_id);
end
$$;

-- ---------------------------------------------------------------- grants, named one by one

revoke all on table public.push_subscriptions from public, anon, authenticated;
revoke execute on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
revoke execute on function public.forget_push_subscription(text) from public, anon;
grant execute on function public.forget_push_subscription(text) to authenticated;
revoke execute on function public.my_push_count() from public, anon;
grant execute on function public.my_push_count() to authenticated;
revoke execute on function public.push_targets(uuid, text[]) from public, anon;
grant execute on function public.push_targets(uuid, text[]) to authenticated;
revoke execute on function public.drop_push_endpoint(uuid, text) from public, anon;
grant execute on function public.drop_push_endpoint(uuid, text) to authenticated;

do $$
declare
  p text;
  src text;
begin
  foreach p in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
    if has_table_privilege('anon', 'public.push_subscriptions', p) or has_table_privilege('authenticated', 'public.push_subscriptions', p) then
      raise exception 'grant check: push_subscriptions has % for the app', p;
    end if;
  end loop;
  if not (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = 'public.push_subscriptions'::regclass) then
    raise exception 'grant check: row security is off on push_subscriptions';
  end if;
  foreach p in array array['public.save_push_subscription(text,text,text)', 'public.forget_push_subscription(text)',
    'public.my_push_count()', 'public.push_targets(uuid,text[])', 'public.drop_push_endpoint(uuid,text)'] loop
    if has_function_privilege('anon', p, 'EXECUTE') then
      raise exception 'grant check: anon can call %', p;
    end if;
    if not has_function_privilege('authenticated', p, 'EXECUTE') then
      raise exception 'grant check: the app cannot call %', p;
    end if;
  end loop;
  -- The crew check still holds everything 0001 put in it, plus 0004's parts.
  select prosrc into src from pg_catalog.pg_proc where oid = 'public.crew_locked_part(jsonb,text)'::regprocedure;
  if src not like '%m - ''receipts'' - ''menu'' - ''requests''%' or src not like '%t - ''cooks'' - ''cookConfirmed''%'
     or src not like '%f ->> ''by'' is distinct from p_me%' or src not like '%then m - ''pay''%' then
    raise exception 'grant check: crew_locked_part lost a rule';
  end if;
end
$$;

-- ledger: everything above this line is hashed (scripts/migration-hash.mjs)
insert into public.migration_ledger (name, sha256) values ('0004_pay_and_push', '351861304b8d751b97d379d25794badcd119ce050d3bb97f7b52be26555dc0d9');
