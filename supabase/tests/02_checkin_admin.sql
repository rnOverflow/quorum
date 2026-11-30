\set QUIET on
create or replace function pg_temp.as_user(u uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', u::text, false) $$;
create or replace function pg_temp.assert(c boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', msg; end if; raise notice 'ok  - %', msg; end $$;

insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000a1','ann@uni.edu'),('00000000-0000-0000-0000-0000000000b1','bo@uni.edu');
update profiles set role='admin' where handle='ann';

do $$
declare ann uuid:='00000000-0000-0000-0000-0000000000a1'; bo uuid:='00000000-0000-0000-0000-0000000000b1';
        room uuid := (select id from resources where slug='lib-06'); eq uuid := (select id from resources where slug='eq-01');
        bid uuid; r jsonb; n int;
begin
  -- Seed bookings directly (bypassing time-of-day rules) to test the time-sensitive paths.
  insert into bookings(resource_id,user_id,during,title) values
    (room, bo, tstzrange(now()+interval '2 hours', now()+interval '3 hours'), 'future') returning id into bid;

  perform pg_temp.as_user(bo);
  r := check_in(bid);
  perform pg_temp.assert(r->>'code'='TOO_EARLY', 'check-in is closed until 10 minutes before the slot');
  perform pg_temp.as_user(ann); r := check_in(bid);
  perform pg_temp.assert(r->>'code'='FORBIDDEN', 'strangers cannot check in someone else');

  -- slot starting in 5 min: window open
  insert into bookings(resource_id,user_id,during,title) values
    ((select id from resources where slug='lib-07'), bo, tstzrange(now()+interval '5 minutes', now()+interval '65 minutes'), 'soon') returning id into bid;
  perform pg_temp.as_user(bo); r := check_in(bid);
  perform pg_temp.assert((r->>'ok')::bool, 'owner can check in inside the window');
  r := check_in(bid); perform pg_temp.assert((r->>'already')::bool, 'check-in is idempotent');

  -- No-show release
  -- (a) started 20 min ago, booked yesterday, never checked in → released
  insert into bookings(resource_id,user_id,during,title,created_at) values
    ((select id from resources where slug='lib-08'), bo, tstzrange(now()-interval '20 minutes', now()+interval '40 minutes'), 'ghost', now()-interval '1 day');
  -- (b) same but checked in → kept
  insert into bookings(resource_id,user_id,during,title,created_at,checked_in_at) values
    ((select id from resources where slug='sci-01'), bo, tstzrange(now()-interval '20 minutes', now()+interval '40 minutes'), 'present', now()-interval '1 day', now()-interval '18 minutes');
  -- (c) booked 2 min ago for a slot already running → grace counts from booking time → kept
  insert into bookings(resource_id,user_id,during,title,created_at) values
    ((select id from resources where slug='sci-02'), bo, tstzrange(now()-interval '30 minutes', now()+interval '30 minutes'), 'latecomer', now()-interval '2 minutes');
  -- (d) equipment never needs check-in
  insert into bookings(resource_id,user_id,during,title,created_at) values
    (eq, bo, tstzrange(now()-interval '30 minutes', now()+interval '30 minutes'), 'printer', now()-interval '1 day');

  n := release_no_shows();
  perform pg_temp.assert(n=1, 'exactly the one genuine no-show is released');
  perform pg_temp.assert((select status from bookings where title='ghost')='cancelled' and (select cancel_reason from bookings where title='ghost')='no_show', 'no-show cancelled with reason');
  perform pg_temp.assert((select status from bookings where title='present')='confirmed', 'checked-in booking is kept');
  perform pg_temp.assert((select status from bookings where title='latecomer')='confirmed', 'last-minute booking is not voided instantly');
  perform pg_temp.assert((select status from bookings where title='printer')='confirmed', 'equipment is exempt from check-in');
  perform pg_temp.assert(release_no_shows()=0, 'release is idempotent');

  -- released slot is bookable again
  perform pg_temp.as_user(ann);
  insert into bookings(resource_id,user_id,during,title) select resource_id, ann, during, 'taker' from bookings where title='ghost';
  perform pg_temp.assert(true, 'freed slot can be re-booked immediately');

  -- housekeeping throttle
  delete from rate_limits;
  r := housekeeping();
  perform pg_temp.assert(not coalesce((r->>'skipped')::bool, false), 'first housekeeping call does the work');
  r := housekeeping();
  perform pg_temp.assert((r->>'skipped')::bool, 'second housekeeping call within 20s is throttled');

  -- Admin
  perform pg_temp.as_user(bo);
  begin perform admin_stats(7); perform pg_temp.assert(false,'x'); exception when insufficient_privilege then perform pg_temp.assert(true,'students cannot read admin_stats'); end;
  r := admin_set_resource_active(room, false);
  perform pg_temp.assert(r->>'code'='FORBIDDEN', 'students cannot deactivate spaces');
  perform pg_temp.as_user(ann);
  r := admin_stats(7);
  perform pg_temp.assert((r->'totals'->>'no_shows')::int>=1, 'admin_stats counts no-shows');
  perform pg_temp.assert(jsonb_array_length(r->'daily')=7 and jsonb_array_length(r->'hourly')=24, 'stats include 7 daily points and 24 hourly bins');
  perform pg_temp.assert(jsonb_array_length(r->'by_resource')=30, 'stats cover every space');
  r := admin_set_resource_active(room, false);
  perform pg_temp.assert((r->>'ok')::bool and not (select is_active from resources where id=room), 'admin can deactivate a space');
  perform pg_temp.as_user(bo);
  perform pg_temp.assert((book_resource(room, now()+interval '1 day', now()+interval '1 day'+interval '1 hour')->>'code')='NOT_FOUND', 'deactivated spaces cannot be booked');
  perform pg_temp.as_user(ann); perform admin_set_resource_active(room, true);

  -- admin drop creation
  r := admin_create_drop(room, 'Admin drop', now(), now()+interval '10 minutes',
        jsonb_build_array(jsonb_build_array(now()+interval '5 days', now()+interval '5 days'+interval '1 hour')));
  perform pg_temp.assert((r->>'ok')::bool, 'admin can create a drop');
  perform pg_temp.as_user(bo);
  r := admin_create_drop(room, 'Sneaky', now(), now()+interval '10 minutes', jsonb_build_array(jsonb_build_array(now()+interval '6 days', now()+interval '6 days'+interval '1 hour')));
  perform pg_temp.assert(r->>'code'='FORBIDDEN', 'students cannot create drops');
end $$;
\echo ALL CHECKIN/ADMIN TESTS PASSED

-- Hardening (migration 5)
do $$
begin
  if has_function_privilege('anon', 'public.get_availability(timestamptz,timestamptz)', 'execute') then raise exception 'ASSERT FAILED: anon can read availability'; end if;
  raise notice 'ok  - signed-out users cannot read availability';
  if not has_function_privilege('authenticated', 'public.get_availability(timestamptz,timestamptz)', 'execute') then raise exception 'ASSERT FAILED: signed-in cannot read availability'; end if;
  raise notice 'ok  - signed-in users can read availability';
  if has_function_privilege('anon', 'public.bookings_broadcast()', 'execute') or has_function_privilege('authenticated', 'public.bookings_broadcast()', 'execute') then raise exception 'ASSERT FAILED: trigger function callable by API roles'; end if;
  raise notice 'ok  - trigger function is not callable through the API';
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and proconfig is null) <> 0 then raise exception 'ASSERT FAILED: a SECURITY DEFINER function has no pinned search_path'; end if;
  raise notice 'ok  - every SECURITY DEFINER function pins its search_path';
end $$;
\echo ALL HARDENING TESTS PASSED
