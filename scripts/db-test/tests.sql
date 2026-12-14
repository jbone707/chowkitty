-- Row security and server-side role checks for 0001_shared_crews, run as real roles.
-- Every block raises on a wrong answer; psql stops at the first one (ON_ERROR_STOP).
\set ON_ERROR_STOP on
\set QUIET on

create schema t;
grant usage on schema t to anon, authenticated, service_role;
-- Act as someone: set the role and the signed-in user id.
create function t.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case u
    when 'tA' then '00000000-0000-0000-0000-00000000000a'
    when 'cA' then '00000000-0000-0000-0000-00000000000c'
    when 'coA' then '00000000-0000-0000-0000-0000000000c0'
    when 'tB' then '00000000-0000-0000-0000-00000000000b'
    when 'x' then '00000000-0000-0000-0000-0000000000ff'
    when 'ad' then '00000000-0000-0000-0000-0000000000ad'
    else '' end, false)
$$;
-- Expect a statement to be refused with a given error code.
create function t.refused(stmt text, code text, label text) returns void language plpgsql as $$
begin
  execute stmt;
  raise exception 'FAIL %: was allowed', label;
exception when others then
  if sqlstate <> code then raise exception 'FAIL %: got % (%), wanted %', label, sqlstate, sqlerrm, code; end if;
  raise notice 'ok   %', label;
end $$;
-- Save a change to shift A as the current user, starting from what they can read.
create function t.save(shift uuid, change text) returns integer language plpgsql as $$
declare d jsonb; v integer;
begin
  select doc, version into d, v from public.shifts where id = shift;
  if d is null then raise exception 'cannot read shift' using errcode = 'P0002'; end if;
  execute format('select %s', change) using d into d;
  return public.save_shift(shift, d, v);
end $$;
create function t.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FAIL %', label; end if;
  raise notice 'ok   %', label;
end $$;
grant execute on all functions in schema t to anon, authenticated, service_role;

-- ---------------------------------------------------------- set up two shifts
set role authenticated;
select t.as_user('tA');
select set_config('t.a', public.create_shift('{
  "station": "Station 7", "name": "C Shift", "treasurerId": "t",
  "members": [{"id": "t", "name": "Tess A."}, {"id": "c", "name": "Cal B."}, {"id": "co", "name": "Cora D."}],
  "coTreasurers": [], "favorites": [], "settlements": [],
  "tour": {"cooks": [null, null], "cookConfirmed": false, "days": [],
    "meals": [{"id": "m1", "status": "open", "receipts": []}, {"id": "m2", "status": "done", "receipts": [{"id": "r0", "amount": 900}]}]}
}'::jsonb)::text, false);
select t.as_user('tB');
select set_config('t.b', public.create_shift('{"station": "Station 11", "name": "B Shift", "treasurerId": "b", "members": [{"id": "b", "name": "Bo E."}]}'::jsonb)::text, false);

-- ---------------------------------------------------------- fixed list of stations and shifts (0002)
select t.as_user('x');
select t.ok((select cardinality(stations) = 11 and stations[11] = 'Station 11' and shifts = array['A Shift','B Shift','C Shift'] from public.start_options()), 'start options are Station 1-11 and A, B, C');
select t.refused($$select public.create_shift('{"station": "Station 12", "name": "A Shift", "treasurerId": "q", "members": [{"id": "q"}]}')$$, '22023', 'a station off the list is refused');
select t.refused($$select public.create_shift('{"station": "Station 3", "name": "D Shift", "treasurerId": "q", "members": [{"id": "q"}]}')$$, '22023', 'a shift off the list is refused');
-- departments by name (0005)
select t.ok((select array_agg(name) = array['Santa Rosa Fire'] from public.department_options()), 'the department to pick is Santa Rosa Fire');
select t.refused($$select public.create_shift('{"departmentId": "nowhere", "station": "Station 3", "name": "A Shift", "treasurerId": "q", "members": [{"id": "q"}]}')$$, '22023', 'a department off the list is refused');
select t.refused($$select public.create_shift('{"station": "station 3", "name": "A shift", "treasurerId": "q", "members": [{"id": "q"}]}')$$, '22023', 'a typed lookalike is refused');
select t.refused($$select public.create_shift('{"station": "Station 7", "name": "C Shift", "treasurerId": "q", "members": [{"id": "q"}]}')$$, '23505', 'one kitty per station and shift');
select t.ok((select count(*) from public.shifts) = 0, 'a refused start leaves nothing behind');

-- ---------------------------------------------------------- isolation
select t.as_user('tA');
select t.ok((select count(*) from public.shifts) = 1 and (select station from public.shifts) = 'Station 7', 'treasurer A sees only shift A');
select t.as_user('tB');
select t.ok((select count(*) from public.shifts) = 1 and (select station from public.shifts) = 'Station 11', 'treasurer B sees only shift B');
select t.ok((select count(*) from public.shift_members) = 1, 'treasurer B sees only shift B''s sign-ins');
select t.refused(format('select t.save(%L, ''$1'')', current_setting('t.a')), 'P0002', 'treasurer B cannot read shift A to save it');
select t.refused(format('select public.save_shift(%L, ''{"station":"x","name":"y","treasurerId":"b","members":[{"id":"b"}]}'', 1)', current_setting('t.a')), '42501', 'treasurer B cannot overwrite shift A');
select t.refused(format('update public.shifts set doc = ''{}'' where id = %L', current_setting('t.a')), '42501', 'no direct update on shifts');
select t.refused(format('insert into public.shift_members values (%L, auth.uid(), ''t'')', current_setting('t.a')), '42501', 'no joining a shift by writing the table');
select t.refused('select * from public.invites', '42501', 'invites are not readable');
select t.as_user('x');
select t.ok((select count(*) from public.shifts) = 0, 'someone on no shift sees nothing');
select t.refused(format('select public.create_invite(%L, ''c'')', current_setting('t.a')), '42501', 'outsider cannot make an invite');

reset role;
set role anon;
select t.as_user('');
select t.refused('select * from public.shifts', '42501', 'signed-out cannot read shifts');
select t.refused(format('select public.save_shift(%L, ''{}'', 1)', current_setting('t.a')), '42501', 'signed-out cannot save');
reset role;
set role authenticated;

-- ---------------------------------------------------------- invites
select t.as_user('tA');
select set_config('t.inv', public.create_invite(current_setting('t.a')::uuid, 'c'), false);
select t.ok(length(current_setting('t.inv')) = 64, 'invite token is 64 characters');
select t.refused(format('select public.create_invite(%L, ''nobody'')', current_setting('t.a')), '22023', 'invite needs someone on the crew');
reset role;
set role anon;
select t.ok((select status = 'ok' and member_name = 'Cal B.' and station = 'Station 7' from public.invite_info(current_setting('t.inv'))), 'invite link shows who it is for before sign-in');
select t.refused(format('select public.accept_invite(%L)', current_setting('t.inv')), '42501', 'signed-out cannot take an invite');
reset role;
set role authenticated;
select t.as_user('cA');
select t.ok(public.accept_invite(current_setting('t.inv')) = current_setting('t.a')::uuid, 'crew takes their invite');
select t.ok(public.accept_invite(current_setting('t.inv')) = current_setting('t.a')::uuid, 'taking it twice is harmless');
select t.as_user('x');
select t.refused(format('select public.accept_invite(%L)', current_setting('t.inv')), '22023', 'a used invite cannot be reused by someone else');
select t.as_user('tA');
select t.refused(format('select public.create_invite(%L, ''c'')', current_setting('t.a')), '23505', 'no second invite for someone who joined');

-- ---------------------------------------------------------- crew limits
select t.as_user('cA');
select t.ok((select count(*) from public.shifts) = 1 and (select station from public.shifts) = 'Station 7', 'crew sees only their shift');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set($1, '{tour,meals,0,receipts}', '[{"id":"r1","by":"c","amount":2500}]')$$) = 2, 'crew adds a receipt to an open meal');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set($1, '{tour,meals,0,menu}', '"Chili"')$$) = 3, 'crew sets a menu');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set($1, '{favorites}', '[{"by":"c","mealId":"m2"}]')$$) = 4, 'crew hearts a meal');
select t.refused(format('select public.save_shift(%L, (select doc from public.shifts), 3)', current_setting('t.a')), '40001', 'a stale save is refused');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{favorites}', $1->'favorites' || '[{"by":"t","mealId":"m2"}]')$$), '42501', 'crew cannot heart for someone else');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{settlements}', '[{"id":"p","from":"c","to":"t","amount":100}]')$$), '42501', 'crew cannot mark paid');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{tour,meals,1,receipts}', '[]')$$), '42501', 'crew cannot change a closed meal');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{tour,meals,0,status}', '"done"')$$), '42501', 'crew cannot close a meal');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{coTreasurers}', '[{"memberId":"c","until":null}]')$$), '42501', 'crew cannot make themselves co-treasurer');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{treasurerId}', '"c"')$$), '42501', 'crew cannot make themselves treasurer');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{members}', ($1->'members') || '[{"id":"z","name":"Zed"}]')$$), '42501', 'crew cannot add people');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{tour,cooks,0}', '"t"')$$), '42501', 'crew cannot pick someone else to cook');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set(jsonb_set($1, '{tour,cooks,0}', '"c"'), '{tour,cookConfirmed}', 'true')$$) = 5, 'crew taps I''m cooking');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{tour,cooks,0}', '"co"')$$), '42501', 'crew cannot hand off a confirmed cook');
select t.refused(format('select public.create_invite(%L, ''co'')', current_setting('t.a')), '42501', 'crew cannot invite');
select t.refused(format('select public.remove_access(%L, ''t'')', current_setting('t.a')), '42501', 'crew cannot remove access');

-- ---------------------------------------------------------- co-treasurer
select t.as_user('tA');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set($1, '{coTreasurers}', '[{"memberId":"co","until":null}]')$$) = 6, 'treasurer adds a co-treasurer');
select set_config('t.inv2', public.create_invite(current_setting('t.a')::uuid, 'co'), false);
select t.as_user('coA');
select t.ok(public.accept_invite(current_setting('t.inv2')) = current_setting('t.a')::uuid, 'co-treasurer joins');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set($1, '{settlements}', '[{"id":"p","from":"c","to":"t","amount":100}]')$$) = 7, 'co-treasurer marks paid');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set($1, '{tour,meals,0,status}', '"done"')$$) = 8, 'co-treasurer closes a meal');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{coTreasurers}', '[]')$$), '42501', 'co-treasurer cannot change co-treasurers');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{treasurerId}', '"co"')$$), '42501', 'co-treasurer cannot take over');
select t.as_user('tA');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set($1, '{coTreasurers}', '[{"memberId":"co","until":"2020-01-01"}]')$$) = 9, 'treasurer sets an end date in the past');
select t.as_user('coA');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{settlements}', '[]')$$), '42501', 'after the end date they are crew again');

-- ---------------------------------------------------------- losing access
select t.as_user('tA');
select t.refused(format('select public.remove_access(%L, ''t'')', current_setting('t.a')), '22023', 'treasurer cannot remove their own sign-in');
select public.remove_access(current_setting('t.a')::uuid, 'co');
select t.as_user('coA');
select t.ok((select count(*) from public.shifts) = 0, 'removed sign-in sees nothing');
select t.as_user('tA');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set($1, '{members}', '[{"id":"t","name":"Tess A."},{"id":"co","name":"Cora D."}]')$$) = 10, 'treasurer takes someone off the crew');
select t.as_user('cA');
select t.ok((select count(*) from public.shifts) = 0, 'someone taken off the crew loses access');
select t.as_user('tA');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{treasurerId}', '"gone"')$$), '22023', 'the treasurer must stay on the crew list');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$$1 - 'station'$$), '22023', 'a save without a station is refused');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{name}', '"A Shift"')$$), '22023', 'the shift can''t be renamed');

-- ---------------------------------------------------------- people directory (0003)
select t.as_user('tA');
select t.ok((select count(*) from public.search_people('Bo')) = 1, 'shift A finds Bo from another station by name');
select t.ok((select home from public.search_people('bo')) = 'Station 11 B Shift', 'search shows home station and shift');
select t.ok((select count(*) from public.search_people('E')) = 0, 'one letter finds nothing');
select t.ok((select count(*) from public.search_people('%')) = 0, 'a wildcard is not a wildcard');
select t.ok((select count(*) from public.search_people('Tess')) = 1, 'people already signed in are in the list');
select t.refused($$select * from public.people$$, '42501', 'the people table itself is not readable');
select t.refused($$select * from public.person_invites$$, '42501', 'general invites are not readable');
select set_config('t.pinv', (select token from public.invite_person(current_setting('t.a')::uuid, '  Gus H. ')), false);
select t.ok((select person_name = 'Gus H.' and from_shift = 'Station 7 C Shift' and status = 'ok' from public.person_invite_info(current_setting('t.pinv'))), 'general invite says who it is for');
select t.ok((select count(*) from public.search_people('gus')) = 1, 'someone invited shows up in search before they join');
select t.refused(format('select public.invite_person(%L, '''')', current_setting('t.a')), '22023', 'a general invite needs a name');
select t.as_user('tB');
select t.refused(format('select public.invite_person(%L, ''Zed'')', current_setting('t.a')), '42501', 'another shift''s treasurer cannot invite from shift A');
select t.as_user('x');
select t.ok((select count(*) from public.search_people('Bo')) = 0, 'someone on no shift finds nobody');
select public.accept_person_invite(current_setting('t.pinv'));
select t.ok((select count(*) from public.search_people('Bo')) = 1, 'after joining the department they can search');
select t.ok((select count(*) from public.shifts) = 0, 'a general invite gives no shift''s books');
select t.ok((select status = 'used' from public.person_invite_info(current_setting('t.pinv'))), 'the general invite is used up');
select public.accept_person_invite(current_setting('t.pinv')); -- taking it twice is harmless
select t.as_user('tB');
select t.refused(format('select public.accept_person_invite(%L)', current_setting('t.pinv')), '22023', 'someone else cannot use a used general invite');
select t.refused($$select public.accept_person_invite('nope')$$, 'P0002', 'a made-up general invite is refused');
reset role;
select t.ok((select user_id = '00000000-0000-0000-0000-0000000000ff' from public.people where name = 'Gus H.'), 'the name in the list is now theirs');
set role anon;
select t.as_user('');
select t.refused($$select * from public.search_people('Bo')$$, '42501', 'signed-out phones cannot search');
select t.ok((select person_name = 'Gus H.' from public.person_invite_info(current_setting('t.pinv'))), 'the sign-in screen can read a general invite');
set role authenticated;
select t.as_user('tA');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set($1, '{members}', ($1 -> 'members') || '[{"id":"c","name":"Cal B."}]')$$) > 0, 'treasurer puts Cal back on the crew');
select set_config('t.inv3', public.create_invite(current_setting('t.a')::uuid, 'c'), false);
select t.as_user('cA');
select t.ok(public.accept_invite(current_setting('t.inv3')) = current_setting('t.a')::uuid, 'Cal joins again');
select t.ok((select count(*) from public.search_people('Gus')) = 1, 'crew can search too');
select t.refused(format('select public.invite_person(%L, ''Zed'')', current_setting('t.a')), '42501', 'crew cannot send a general invite');

-- ---------------------------------------------------------- pay in the app and push reminders (0004)
select t.as_user('cA');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set($1, '{members,2,pay}', '{"venmo":"Cal-B"}')$$) > 0, 'crew saves their own pay usernames');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{members,0,pay}', '{"venmo":"Thief"}')$$), '42501', 'crew cannot change someone else''s pay usernames');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set($1, '{settlements}', ($1 -> 'settlements') || '[{"id":"k1","from":"c","to":"kitty","amount":1500,"claim":{"at":"x"}}]')$$) > 0, 'crew says I paid the kitty');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set($1, '{settlements}', ($1 -> 'settlements') || '[{"id":"k2","from":"c","to":"t","amount":500,"claim":{"at":"x"}}]')$$) > 0, 'crew says I paid a person');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{settlements}', ($1 -> 'settlements') || '[{"id":"k3","from":"t","to":"co","amount":500,"claim":{"at":"x"}}]')$$), '42501', 'crew cannot add a payment between two other people');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{settlements}', ($1 -> 'settlements') || '[{"id":"k4","from":"c","to":"kitty","amount":1500}]')$$), '42501', 'crew still cannot mark paid without a claim');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{settlements}', (select jsonb_agg(case when s->>'id' = 'k1' then jsonb_set(s, '{claim,confirmed}', 'true') else s end) from jsonb_array_elements($1 -> 'settlements') s))$$), '42501', 'crew cannot confirm their own payment to the kitty');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{settlements}', '[]')$$), '42501', 'crew cannot take other payments off');
select t.as_user('tA');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set($1, '{settlements}', (select jsonb_agg(case when s->>'id' = 'k2' then jsonb_set(s, '{claim,confirmed}', 'true') else s end) from jsonb_array_elements($1 -> 'settlements') s))$$) > 0, 'the treasurer confirms what Cal paid them');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set($1, '{settlements}', ($1 -> 'settlements') || '[{"id":"k5","from":"t","to":"c","amount":700,"claim":{"at":"x"}}]')$$) > 0, 'the treasurer says I paid Cal');
select t.as_user('cA');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{settlements}', (select jsonb_agg(case when s->>'id' = 'k2' then s - 'claim' else s end) from jsonb_array_elements($1 -> 'settlements') s))$$), '42501', 'crew cannot rewrite their confirmed payment');
select t.ok(t.save(current_setting('t.a')::uuid, $$jsonb_set(jsonb_set($1, '{settlements}', (select jsonb_agg(s) from jsonb_array_elements($1 -> 'settlements') s where s->>'id' <> 'k5')), '{disputes}', '[{"id":"d1","date":"2026-12-13","from":"t","to":"c","amount":700}]')$$) > 0, 'Cal says he never got it: payment off, dispute kept');
select t.refused(format('select t.save(%L, %L)', current_setting('t.a'), $$jsonb_set($1, '{disputes}', ($1 -> 'disputes') || '[{"id":"d2","date":"2026-12-13","from":"co","to":"t","amount":100}]')$$), '42501', 'crew cannot add a dispute about a payment to someone else');
select public.save_push_subscription('https://push.example/cal1', 'p256dh-key-for-cal-phone-xxxx', 'auth-cal-1');
select t.ok(public.my_push_count() = 1, 'Cal''s phone has reminders on');
select t.refused($$select * from public.push_subscriptions$$, '42501', 'the push table itself is not readable');
select t.refused($$select public.save_push_subscription('http://insecure', 'p256dh-key-for-cal-phone-xxxx', 'auth-cal-1')$$, '23514', 'only https push endpoints');
select t.as_user('tA');
select t.ok((select count(*) from public.push_targets(current_setting('t.a')::uuid, array['c'])) = 1, 'the treasurer can reach Cal''s phone');
select t.ok(public.my_push_count() = 0, 'the treasurer has no phones with reminders yet');
select t.as_user('tB');
select t.refused(format('select * from public.push_targets(%L, array[''c''])', current_setting('t.a')), '42501', 'another shift cannot reach Cal''s phone');
select t.refused(format('select public.drop_push_endpoint(%L, ''https://push.example/cal1'')', current_setting('t.a')), '42501', 'another shift cannot drop Cal''s phone');
select public.drop_push_endpoint(current_setting('t.b')::uuid, 'https://push.example/cal1');
select t.as_user('cA');
select t.ok(public.my_push_count() = 1, 'dropping through a shift Cal is not on does nothing');
select public.forget_push_subscription('https://push.example/cal1');
select t.ok(public.my_push_count() = 0, 'Cal turns reminders off');

set role anon;
select t.as_user('');
select t.refused($$select * from public.department_options()$$, '42501', 'signed-out phones cannot list departments');
set role authenticated;
select t.as_user('x');
select set_config('t.d', public.create_shift('{"departmentId": "main", "station": "Station 2", "name": "A Shift", "treasurerId": "q", "members": [{"id": "q", "name": "Quinn"}]}'::jsonb)::text, false);
reset role;
select t.ok((select department_id = 'main' from public.shifts where id = current_setting('t.d')::uuid), 'a new kitty lands in the department picked');
-- joining without an invite, leaving, handing over the treasurer job (0005)
set role authenticated;
select t.as_user('cA');
select t.ok((select count(*) from public.kitties_in('main') where station = 'Station 2' and shift = 'A Shift') = 1, 'the picker knows Station 2 A Shift has a kitty');
select t.refused($$select public.join_shift('main', 'Station 9', 'A Shift', 'Cal B.')$$, 'P0002', 'joining a shift with no kitty says so');
select t.refused($$select public.join_shift('main', 'Station 2', 'A Shift', '')$$, '22023', 'joining needs a name');
select t.ok(public.join_shift('main', 'Station 2', 'A Shift', 'Cal B.') = current_setting('t.d')::uuid, 'someone signed in joins a kitty without an invite');
select t.ok((select count(*) from public.shifts where id = current_setting('t.d')::uuid) = 1, 'they can read its books right away');
reset role;
select t.ok((select (s.doc -> 'rotation') @> to_jsonb(sm.member_id) and jsonb_array_length(s.doc -> 'members') = 2
  from public.shifts s join public.shift_members sm on sm.shift_id = s.id and sm.user_id = '00000000-0000-0000-0000-00000000000c'
  where s.id = current_setting('t.d')::uuid), 'they are on the crew list and in the cook rotation');
set role authenticated;
select t.as_user('cA');
select t.ok(public.join_shift('main', 'Station 2', 'A Shift', 'Cal B.') = current_setting('t.d')::uuid, 'joining twice changes nothing');
reset role;
select t.ok((select jsonb_array_length(doc -> 'members') = 2 from public.shifts where id = current_setting('t.d')::uuid), 'joining twice does not add them twice');
set role authenticated;
select t.as_user('x');
select t.ok(t.save(current_setting('t.d')::uuid, $$jsonb_set($1, '{members}', ($1 -> 'members') || '[{"id":"pre","name":"Pat Q."}]')$$) > 0, 'treasurer adds Pat to the crew list');
select t.as_user('coA');
select public.join_shift('main', 'Station 2', 'A Shift', '  pat q. ');
reset role;
select t.ok((select member_id = 'pre' from public.shift_members where shift_id = current_setting('t.d')::uuid and user_id = '00000000-0000-0000-0000-0000000000c0'), 'joining with a name already on the crew list claims it');
set role authenticated;
select t.as_user('x');
select t.refused(format('select public.leave_shift(%L)', current_setting('t.d')), '22023', 'the treasurer must hand over the job before leaving');
select t.ok(t.save(current_setting('t.d')::uuid, $$jsonb_set($1, '{treasurerId}', '"pre"')$$) > 0, 'the treasurer hands the job to Pat');
select t.as_user('coA');
select t.ok(t.save(current_setting('t.d')::uuid, $$jsonb_set($1, '{settlements}', '[]')$$) > 0, 'Pat can now do treasurer things');
select t.as_user('x');
select t.refused(format('select t.save(%L, %L)', current_setting('t.d'), $$jsonb_set($1, '{settlements}', '[{"id":"z","from":"q","to":"pre","amount":1}]')$$), '42501', 'the old treasurer is crew now');
select public.leave_shift(current_setting('t.d')::uuid);
select t.ok((select count(*) from public.shifts where id = current_setting('t.d')::uuid) = 0, 'after leaving they no longer see the books');
set role anon;
select t.as_user('');
select t.refused($$select public.join_shift('main', 'Station 2', 'A Shift', 'Zed')$$, '42501', 'signed-out phones cannot join');
reset role;
select t.refused($$update public.shifts set station = 'Stn 7' where station = 'Station 7'$$, '23514', 'the table itself refuses a station not named Station N');

-- ---------------------------------------------------------- admin dashboard (0006)
insert into public.admin_users (user_id, name) values ('00000000-0000-0000-0000-0000000000ad', 'James');
set role authenticated;
select t.as_user('ad');
select t.refused($$select public.admin_usage('America/Los_Angeles')$$, '42501', 'a signed-in app user cannot read usage');
select t.refused($$select public.admin_people('')$$, '42501', 'a signed-in app user cannot list people');
select t.refused($$select public.admin_whoami('00000000-0000-0000-0000-0000000000ad')$$, '42501', 'the app cannot ask who is an admin');
select t.refused($$select public.admin_save_department('00000000-0000-0000-0000-0000000000ad', null, 'Sneaky Fire', 3, '{A}', 'x')$$, '42501', 'even an admin account cannot add a department from the app');
select t.refused($$insert into public.admin_users (user_id, name) values ('00000000-0000-0000-0000-0000000000ff', 'Me')$$, '42501', 'nobody makes themselves an admin from the app');
select t.refused($$select * from public.app_events$$, '42501', 'the app cannot read the usage log');
select t.refused($$select public.log_app_event('sign_in', null, null, 'device-12345', null, null, null, null)$$, '42501', 'the app cannot write the usage log directly');
set role anon;
select t.as_user('');
select t.refused($$select public.admin_departments()$$, '42501', 'signed-out phones cannot list departments for admins');
select t.refused($$select * from public.admin_users$$, '42501', 'signed-out phones cannot read the admin list');

set role service_role;
select t.ok(public.admin_whoami('00000000-0000-0000-0000-0000000000ad') = 'James', 'the server sees James is an admin');
select t.ok(public.admin_whoami('00000000-0000-0000-0000-0000000000ff') is null, 'the server sees x is not an admin');
select t.refused($$select * from public.admin_users$$, '42501', 'even the server reads admins only through functions');
select t.ok(public.log_app_event('heartbeat', '00000000-0000-0000-0000-00000000000a', null, 'device-aaaaaaaa', null, '#', 'dev', 'ip1'), 'a heartbeat is recorded');
select t.ok(public.log_app_event('heartbeat', '00000000-0000-0000-0000-00000000000a', null, 'device-aaaaaaaa', null, '#', 'dev', 'ip1'), 'a second heartbeat in the same five minutes is fine');
select t.ok(public.log_app_event('heartbeat', null, null, 'device-bbbbbbbb', null, '#', 'dev', 'ip2'), 'a visitor heartbeat is recorded');
select t.ok(public.log_app_event('heartbeat', '00000000-0000-0000-0000-0000000000ad', null, 'device-adadadad', null, '#', 'dev', 'ip9'), 'an admin heartbeat is recorded');
select t.ok(not public.log_app_event('heartbeat', null, null, 'short', null, '#', 'dev', 'ip2'), 'a heartbeat without a real device id is dropped');
select t.ok(public.log_app_event('sign_in_failed', null, '  Cal@Example.com ', 'device-cccccccc', 'wrong password', '#signin', 'dev', 'ip3'), 'a failed sign-in is recorded');
select t.ok(public.log_app_event('sign_in', '00000000-0000-0000-0000-00000000000a', 'tess@example.com', 'device-aaaaaaaa', 'password', '#signin', 'dev', 'ip1'), 'a sign-in is recorded');
select t.ok(public.log_app_event('error', '00000000-0000-0000-0000-00000000000c', null, 'device-cccccccc', 'TypeError: x is undefined', '#balance', 'dev', 'ip3'), 'an error is recorded');
select t.refused($$select public.log_app_event('made_up', null, null, 'device-cccccccc', null, null, null, 'ip3')$$, '23514', 'an unknown kind is refused');
do $$ begin for i in 1..40 loop perform public.log_app_event('error', null, null, 'device-dddddddd', 'flood', null, null, 'flood-ip'); end loop; end $$;
reset role;
select t.ok((select count(*) from public.app_events where ip_hash = 'flood-ip') = 30, 'one address is held to 30 reports a minute');
select t.ok((select email from public.app_events where kind = 'sign_in_failed') = 'cal@example.com', 'failed sign-in email is kept, lowercased');
select t.ok((select email from public.app_events where kind = 'sign_in') is null, 'a good sign-in does not keep the email');
set role service_role;
select t.ok((select (u -> 'online' ->> 'now')::int = 2 from public.admin_usage('America/Los_Angeles') u), 'online now counts the member and the visitor, not the admin');
select t.ok((select (u -> 'online' ->> 'peakToday')::int = 2 from public.admin_usage('America/Los_Angeles') u), 'peak online today is 2');
select t.ok((select (u -> 'active' ->> 'day')::int = 1 from public.admin_usage('America/Los_Angeles') u), 'one signed-in person active today');
select t.ok((select (u -> 'events' ->> 'failed1')::int = 1 and (u -> 'events' ->> 'signIns1')::int = 1 from public.admin_usage('America/Los_Angeles') u), 'sign-ins and failures counted');
select t.ok((select (u -> 'accounts' ->> 'total')::int = 5 from public.admin_usage('America/Los_Angeles') u), 'admin accounts are left out of the account count');
select t.ok((select jsonb_array_length(u -> 'days') = 30 from public.admin_usage('Not/AZone') u), 'thirty days, even with a bad time zone');
select t.ok((select u -> 'failedByEmail' -> 0 ->> 'email' = 'cal@example.com' from public.admin_usage() u), 'failed sign-ins grouped by email');
select t.ok((select position('"total"' in u::text) > 0 and position('settlements' in u::text) = 0 and position('receipts' in u::text) = 0 from public.admin_usage() u), 'usage carries no books');
select t.ok((select jsonb_array_length(public.admin_people('')) = 6), 'people lists every sign-in');
select t.ok((select x ->> 'isAdmin' = 'true' from jsonb_array_elements(public.admin_people('')) x where x ->> 'id' = '00000000-0000-0000-0000-0000000000ad'), 'people marks the admin account');
select t.ok((select jsonb_array_length(x -> 'shifts') = 1 and x -> 'shifts' ->> 0 = 'Santa Rosa Fire, Station 7 C Shift' from jsonb_array_elements(public.admin_people('Tess')) x), 'people shows which shifts someone is on');
select t.ok((select jsonb_array_length(public.admin_people('nobody-like-this')) = 0), 'people search narrows the list');
select t.refused($$select public.admin_save_department('00000000-0000-0000-0000-0000000000ff', null, 'Napa Fire', 5, '{A,B}', 'r1')$$, '42501', 'a non-admin id cannot add a department even through the server');
select t.ok(public.admin_save_department('00000000-0000-0000-0000-0000000000ad', null, 'Napa Fire', 5, '{b, A, a}', 'r1') = 'napa-fire', 'James adds Napa Fire');
select t.ok((select shift_letters = '{A,B}' and station_count = 5 from public.departments where id = 'napa-fire'), 'shift letters are cleaned up and sorted');
select t.refused($$select public.admin_save_department('00000000-0000-0000-0000-0000000000ad', null, 'napa fire', 5, '{A}', 'r2')$$, '23505', 'two departments cannot share a name');
select t.refused($$select public.admin_save_department('00000000-0000-0000-0000-0000000000ad', null, 'Cal Fire', 5, '{AB}', 'r2')$$, '22023', 'a shift must be one letter');
select t.refused($$select public.admin_save_department('00000000-0000-0000-0000-0000000000ad', 'main', 'Santa Rosa Fire', 10, '{A,B,C}', 'r3')$$, '22023', 'cannot drop below a station that has a kitty');
select t.refused($$select public.admin_save_department('00000000-0000-0000-0000-0000000000ad', 'main', 'Santa Rosa Fire', 11, '{A,C}', 'r3')$$, '22023', 'cannot remove a shift that has a kitty');
select t.ok(public.admin_save_department('00000000-0000-0000-0000-0000000000ad', 'main', 'Santa Rosa Fire', 12, '{A,B,C,D}', 'r4') = 'main', 'James adds Station 12 and D Shift');
select t.ok((select (x ->> 'stationCount')::int = 12 and x -> 'shiftLetters' ? 'D' from jsonb_array_elements(public.admin_departments()) x where x ->> 'id' = 'main'), 'departments list shows the change');
reset role;
select t.ok((select cardinality(stations) = 12 and shifts[4] = 'D Shift' from public.start_options('main')), 'the app picker now offers Station 12 and D Shift');
set role service_role;
select public.admin_log('00000000-0000-0000-0000-0000000000ad', 'Emailed a reset link', 'cal@example.com', 'r5');
select t.refused($$select public.admin_log('00000000-0000-0000-0000-0000000000ff', 'x', 'y', 'z')$$, '42501', 'only an admin id is logged as an admin action');
select t.ok((select jsonb_array_length(public.admin_activity()) = 3 and public.admin_activity() -> 0 ->> 'ref' = 'r5' and public.admin_activity() -> 0 ->> 'admin' = 'James'), 'activity lists each admin change, newest first');
reset role;
select t.ok((select count(*) from public.migration_ledger where sha256 ~ '^[0-9a-f]{64}$') = 6, 'all six ledger rows recorded with a hash');
\echo 'all database checks passed'
