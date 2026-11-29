-- Behavioural tests. Run with: psql -v ON_ERROR_STOP=1 -f 01_behaviour.sql
\set QUIET on
create or replace function pg_temp.as_user(u uuid) returns void language sql as
$$ select set_config('request.jwt.claim.sub', u::text, false) $$;
create or replace function pg_temp.assert(c boolean, msg text) returns void language plpgsql as
$$ begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', msg; end if; raise notice 'ok  - %', msg; end $$;

insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-00000000000a','alice@uni.edu'),
 ('00000000-0000-0000-0000-00000000000b','bob@uni.edu'),
 ('00000000-0000-0000-0000-00000000000c','cara@uni.edu'),
 ('00000000-0000-0000-0000-00000000000d','dev@uni.edu');
update profiles set role='admin' where handle='alice';

select pg_temp.assert((select count(*) from profiles)=4, 'profile auto-created per auth user');

-- helpers: next campus-tomorrow at hh:mm
create or replace function pg_temp.t(hh text, d int default 1) returns timestamptz language sql as
$$ select ((((now() at time zone 'Asia/Kolkata')::date + d) + hh::time) at time zone 'Asia/Kolkata') $$;

do $$
declare a uuid:='00000000-0000-0000-0000-00000000000a'; b uuid:='00000000-0000-0000-0000-00000000000b';
        room uuid := (select id from resources where slug='lib-01'); r jsonb; bid uuid; eq uuid := (select id from resources where slug='mus-01');
begin
  perform pg_temp.as_user(a);
  r := book_resource(room, pg_temp.t('10:00'), pg_temp.t('11:00'), 'Algo study');
  perform pg_temp.assert((r->>'ok')::bool, 'alice can book a free slot');
  bid := (r->>'booking_id')::uuid;

  perform pg_temp.as_user(b);
  r := book_resource(room, pg_temp.t('10:30'), pg_temp.t('11:30'));
  perform pg_temp.assert(r->>'code'='SLOT_TAKEN', 'overlapping booking rejected by exclusion constraint');
  r := book_resource(room, pg_temp.t('11:00'), pg_temp.t('12:00'));
  perform pg_temp.assert((r->>'ok')::bool, 'back-to-back booking is allowed (half-open ranges)');
  r := book_resource(room, pg_temp.t('12:10'), pg_temp.t('13:10'));
  perform pg_temp.assert(r->>'code'='MISALIGNED', 'misaligned start rejected');
  r := book_resource(room, pg_temp.t('12:00'), pg_temp.t('15:00'));
  perform pg_temp.assert(r->>'code'='TOO_LONG', 'over max duration rejected');
  r := book_resource(room, pg_temp.t('06:00'), pg_temp.t('07:00'));
  perform pg_temp.assert(r->>'code'='CLOSED', 'outside opening hours rejected');
  r := book_resource(room, now() - interval '3 hours', now() - interval '2 hours');
  perform pg_temp.assert(r->>'code'='IN_PAST', 'past booking rejected');
  r := book_resource(room, pg_temp.t('10:00', 40), pg_temp.t('11:00', 40));
  perform pg_temp.assert(r->>'code'='TOO_FAR', 'beyond horizon rejected');
  r := book_resource(eq, pg_temp.t('14:30'), pg_temp.t('15:30'));
  perform pg_temp.assert(r->>'code'='MISALIGNED', '60-min resources need on-the-hour starts');

  -- quota: bob already has 60min tomorrow; limit 240 → 3 more hours ok, 4th fails
  perform book_resource((select id from resources where slug='lib-02'), pg_temp.t('13:00'), pg_temp.t('15:00'));
  perform book_resource((select id from resources where slug='lib-03'), pg_temp.t('15:00'), pg_temp.t('16:00'));
  r := book_resource((select id from resources where slug='lib-04'), pg_temp.t('16:00'), pg_temp.t('17:00'));
  perform pg_temp.assert(r->>'code'='QUOTA', 'daily quota enforced');

  -- cancel rules
  perform pg_temp.as_user(b);
  r := cancel_booking(bid);
  perform pg_temp.assert(r->>'code'='FORBIDDEN', 'cannot cancel someone else''s booking');
  perform pg_temp.as_user(a);
  r := cancel_booking(bid);
  perform pg_temp.assert((r->>'ok')::bool, 'owner can cancel');
  perform pg_temp.as_user(a);
  r := book_resource(room, pg_temp.t('10:00'), pg_temp.t('10:30'));
  perform pg_temp.assert((r->>'ok')::bool, 'cancelled slot is bookable again');

  -- availability privacy
  perform pg_temp.as_user(a);
  perform pg_temp.assert((select count(*) from get_availability(pg_temp.t('00:00'), pg_temp.t('23:00')) where kind='booked' and title is not null)=0,
    'availability never leaks others'' titles');
  perform pg_temp.assert((select count(*) from get_availability(pg_temp.t('00:00'), pg_temp.t('23:00')) where kind='booked')>0, 'availability shows anonymous blocks');
end $$;

-- RLS / privilege checks
do $$
declare ok bool;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
  set local role authenticated;
  begin insert into bookings(resource_id,user_id,during) select id,'00000000-0000-0000-0000-00000000000b',tstzrange(now(),now()+interval '1h') from resources limit 1; ok:=true;
  exception when insufficient_privilege then ok:=false; end;
  reset role; perform pg_temp.assert(not ok, 'clients cannot INSERT bookings directly');
  set local role authenticated;
  begin perform 1 from drop_secrets; ok:=true; exception when insufficient_privilege then ok:=false; end;
  reset role; perform pg_temp.assert(not ok, 'clients cannot read drop_secrets');
  set local role authenticated;
  perform pg_temp.assert((select count(*) from bookings where user_id <> '00000000-0000-0000-0000-00000000000b')=0, 'RLS: bookings visible only to owner/squad');
  begin update profiles set role='admin' where id='00000000-0000-0000-0000-00000000000b'; ok:=true; exception when insufficient_privilege then ok:=false; end;
  reset role; perform pg_temp.assert(not ok, 'users cannot self-promote to admin');
  set local role anon;
  begin perform book_resource(gen_random_uuid(), now(), now()+interval '1h'); ok:=true; exception when insufficient_privilege then ok:=false; end;
  reset role; perform pg_temp.assert(not ok, 'anon cannot call book_resource');
end $$;

-- Squads + window finder
do $$
declare a uuid:='00000000-0000-0000-0000-00000000000a'; b uuid:='00000000-0000-0000-0000-00000000000b'; c uuid:='00000000-0000-0000-0000-00000000000c';
        r jsonb; sq uuid; code text; n int; ws timestamptz; we timestamptz; dow int := extract(dow from ((now() at time zone 'Asia/Kolkata')::date + 2))::int;
        d2 date := (now() at time zone 'Asia/Kolkata')::date + 2; room uuid;
begin
  perform pg_temp.as_user(a);
  r := create_squad('Algo Grinders'); sq := (r->>'squad_id')::uuid; code := r->>'invite_code';
  perform pg_temp.assert((r->>'ok')::bool and length(code)=8, 'squad created with invite code');
  perform pg_temp.as_user(b); perform join_squad(lower(code));
  perform pg_temp.as_user(c); r := join_squad(code);
  perform pg_temp.assert((r->>'ok')::bool, 'members can join (case-insensitive code)');
  perform pg_temp.assert((select count(*) from squad_members where squad_id=sq)=3, 'three members');

  -- busy: a 08-12, b 10-14, c 12-16 ; free for all: 16:00-22:00 (08:00-22:00 day)
  insert into busy_blocks(user_id,weekday,start_min,end_min) values (a,dow,480,720),(b,dow,600,840),(c,dow,720,960);
  perform pg_temp.as_user(a);
  select count(*), min(win_start), max(win_end) into n, ws, we from find_squad_windows(sq, d2, d2, 60);
  perform pg_temp.assert(n=1 and ws = ((d2+time '16:00') at time zone 'Asia/Kolkata') and we = ((d2+time '22:00') at time zone 'Asia/Kolkata'),
    'multirange intersection finds the only common window 16:00–22:00');
  select count(*) into n from find_squad_windows(sq, d2, d2, 420); perform pg_temp.assert(n=0, 'min-duration filter works');

  -- an existing booking by a member also blocks them
  perform pg_temp.as_user(c);
  perform book_resource((select id from resources where slug='lib-05'), ((d2+time '17:00') at time zone 'Asia/Kolkata'), ((d2+time '18:00') at time zone 'Asia/Kolkata'));
  perform pg_temp.as_user(a);
  select count(*) into n from find_squad_windows(sq, d2, d2, 60);
  perform pg_temp.assert(n=2, 'member bookings split the free window');

  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
  begin perform * from find_squad_windows(sq, d2, d2, 60); perform pg_temp.assert(false,'non-member blocked'); exception when insufficient_privilege then perform pg_temp.assert(true,'non-members cannot query squad windows'); end;

  perform pg_temp.as_user(a);
  select count(*) into n from suggest_rooms(sq, ((d2+time '18:00') at time zone 'Asia/Kolkata'), ((d2+time '19:00') at time zone 'Asia/Kolkata'));
  perform pg_temp.assert(n>0, 'room suggestions returned for a 3-person squad');
  perform pg_temp.assert((select min(capacity) from suggest_rooms(sq, ((d2+time '18:00') at time zone 'Asia/Kolkata'), ((d2+time '19:00') at time zone 'Asia/Kolkata')))>=3, 'suggestions fit the squad size');
  room := (select id from suggest_rooms(sq, ((d2+time '18:00') at time zone 'Asia/Kolkata'), ((d2+time '19:00') at time zone 'Asia/Kolkata')) limit 1);
  r := book_resource(room, ((d2+time '18:00') at time zone 'Asia/Kolkata'), ((d2+time '19:00') at time zone 'Asia/Kolkata'), 'Squad session', sq);
  perform pg_temp.assert((r->>'ok')::bool, 'squad booking succeeds');
  perform pg_temp.as_user(b);
  perform pg_temp.assert((select count(*) from get_availability(((d2+time '00:00') at time zone 'Asia/Kolkata'), ((d2+time '23:00') at time zone 'Asia/Kolkata')) where kind='squad' and title='Squad session')=1, 'squad-mates see squad booking details');
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
  r := book_resource(room, ((d2+time '18:00') at time zone 'Asia/Kolkata'), ((d2+time '19:00') at time zone 'Asia/Kolkata'), 'x', sq);
  perform pg_temp.assert(r->>'code'='NOT_IN_SQUAD', 'cannot book on behalf of a squad you are not in');
end $$;

-- Drops: lottery + provable fairness
do $$
declare a uuid:='00000000-0000-0000-0000-00000000000a'; b uuid:='00000000-0000-0000-0000-00000000000b'; c uuid:='00000000-0000-0000-0000-00000000000c'; d uuid:='00000000-0000-0000-0000-00000000000d';
        r jsonb; did uuid; res jsonb; e jsonb; wins int; seed text; commit text; room uuid;
begin
  perform pg_temp.as_user(d);
  r := demo_spawn_drop(30); did := (r->>'drop_id')::uuid;
  perform pg_temp.assert((r->>'ok')::bool, 'demo drop spawned');
  select resource_id into room from drops where id=did;
  perform pg_temp.assert((select count(*) from drop_slots where drop_id=did)=3, 'drop has 3 slots');
  perform pg_temp.assert(
    (select book_resource(room, lower(during), upper(during)) ->> 'code' from drop_slots where drop_id=did limit 1)='HELD_FOR_DROP',
    'drop slots cannot be sniped via direct booking');
  perform pg_temp.as_user(a); perform join_drop(did);
  perform pg_temp.as_user(b); perform join_drop(did); r := join_drop(did);
  perform pg_temp.assert((r->>'entrants')::int=2, 'joining twice is idempotent');
  perform pg_temp.as_user(c); perform join_drop(did);
  perform pg_temp.as_user(d); r := resolve_drop(did);
  perform pg_temp.assert(r->>'code'='NOT_CLOSED', 'cannot resolve while open');
  -- Fast-forward the clock
  update drops set opens_at = now()-interval '2 min', closes_at = now()-interval '1 min' where id=did;
  perform pg_temp.as_user(a); r := join_drop(did);
  perform pg_temp.assert(r->>'code'='CLOSED', 'late entries rejected');
  r := resolve_drop(did);
  perform pg_temp.assert((r->>'ok')::bool and (r->>'winners')::int=3, 'resolved: 3 entrants, 3 slots → 3 winners');
  r := resolve_drop(did);
  perform pg_temp.assert((r->>'already')::bool, 'resolve is idempotent');
  perform pg_temp.assert((select count(*) from bookings where source='drop' and title like 'Evening%')=3, 'winners received real bookings');

  res := get_drop_results(did);
  seed := res->>'seed'; commit := res->>'seed_commit';
  perform pg_temp.assert(encode(extensions.digest(seed,'sha256'),'hex') = commit, 'revealed seed matches the pre-published commitment');
  for e in select * from jsonb_array_elements(res->'entrants') loop
    perform pg_temp.assert(encode(extensions.digest(seed||':'||(e->>'user_id'),'sha256'),'hex') = e->>'rank_hash', 'rank hash independently reproducible for '||(e->>'handle'));
  end loop;
end $$;

-- drop with more entrants than slots
do $$
declare d uuid:='00000000-0000-0000-0000-00000000000d'; r jsonb; did uuid; u uuid; won int; lost int;
begin
  for i in 1..20 loop insert into auth.users(id,email) values (gen_random_uuid(), 'u'||i||'@uni.edu'); end loop;
  perform pg_temp.as_user(d);
  perform set_config('request.jwt.claim.sub', d::text, false);
  delete from rate_limits;
  r := demo_spawn_drop(30); did := (r->>'drop_id')::uuid;
  for u in select id from profiles where handle like 'u%' loop
    perform pg_temp.as_user(u); perform join_drop(did);
  end loop;
  update drops set opens_at = now()-interval '2 min', closes_at = now()-interval '1 min' where id=did;
  perform resolve_drop(did);
  select count(*) filter (where result='won'), count(*) filter (where result='lost') into won, lost from drop_entries where drop_id=did;
  perform pg_temp.assert(won=3 and lost=17, '20 entrants → exactly 3 winners, 17 lost');
end $$;

-- Sweeper resolves abandoned drops (nobody opened the page)
do $$
declare d uuid:='00000000-0000-0000-0000-00000000000d'; r jsonb; did uuid; n int;
begin
  perform pg_temp.as_user(d); delete from rate_limits;
  r := demo_spawn_drop(30); did := (r->>'drop_id')::uuid;
  perform join_drop(did);
  update drops set opens_at = now()-interval '2 min', closes_at = now()-interval '1 min' where id=did;
  perform pg_temp.assert((select status from drops where id=did)='scheduled', 'abandoned drop still pending before sweep');
  n := resolve_due_drops();
  perform pg_temp.assert(n>=1 and (select status from drops where id=did)='resolved', 'resolve_due_drops() settles abandoned drops');
  perform pg_temp.assert((select count(*) from bookings where title like 'Evening%' and user_id=d and source='drop')>=1, 'sweeper awards the slot to the lone entrant');
end $$;

-- Realtime broadcast fired
select pg_temp.assert((select count(*) from realtime.sent where event='booking_changed')>0, 'booking changes are broadcast on per-day topics');
select pg_temp.assert((select count(distinct topic) from realtime.sent where topic like 'avail:%')>=1, 'broadcast topics are avail:YYYY-MM-DD');
\echo ALL BEHAVIOUR TESTS PASSED
