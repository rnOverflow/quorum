set search_path = public, extensions;
-- Quorum · business logic. All writes go through these SECURITY DEFINER RPCs;
-- clients have no direct INSERT/UPDATE/DELETE on bookings, drops or entries.

-- ───────────────────────── helpers ──────────────────────────
create or replace function public._err(p_code text, p_msg text)
returns jsonb language sql immutable as
$$ select jsonb_build_object('ok', false, 'code', p_code, 'message', p_msg) $$;

create or replace function public.campus_tz()
returns text language sql stable as
$$ select timezone from public.app_settings where id $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public, extensions as
$$ select exists (select 1 from profiles where id = auth.uid() and role = 'admin') $$;

create or replace function public.is_squad_member(p_squad uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public, extensions as
$$ select exists (select 1 from squad_members where squad_id = p_squad and user_id = p_user) $$;

-- Lets clients correct for local clock skew (drop countdowns must follow the server).
create or replace function public.server_time()
returns timestamptz language sql stable as $$ select now() $$;

-- Fixed-window rate limiter. Returns true while the caller is under the limit.
create or replace function public.rate_limit_hit(p_key text, p_max int, p_seconds int)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare h int;
begin
  insert into rate_limits(key, window_start, hits) values (p_key, now(), 1)
  on conflict (key) do update set
    window_start = case when rate_limits.window_start < now() - make_interval(secs => p_seconds)
                        then now() else rate_limits.window_start end,
    hits = case when rate_limits.window_start < now() - make_interval(secs => p_seconds)
                then 1 else rate_limits.hits + 1 end
  returning hits into h;
  return h <= p_max;
end $$;

-- Create a profile for every new auth user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare base text; candidate text; n int := 0;
begin
  base := lower(regexp_replace(split_part(coalesce(new.email, 'student'), '@', 1), '[^a-zA-Z0-9]', '', 'g'));
  if base = '' then base := 'student'; end if;
  candidate := base;
  while exists (select 1 from profiles where handle = candidate) loop
    n := n + 1; candidate := base || n::text;
  end loop;
  insert into profiles(id, handle, display_name)
  values (new.id, candidate,
          coalesce(nullif(new.raw_user_meta_data->>'name', ''), initcap(base)));
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────── booking ──────────────────────────
create or replace function public.book_resource(
  p_resource uuid, p_start timestamptz, p_end timestamptz,
  p_title text default null, p_squad uuid default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  uid uuid := auth.uid();
  r resources; s app_settings;
  l_start timestamp; l_end timestamp; used int; new_id uuid; mins int;
begin
  if uid is null then return _err('UNAUTHENTICATED', 'Sign in to book.'); end if;
  if not rate_limit_hit('book:' || uid, 20, 10) then
    return _err('RATE_LIMITED', 'Slow down a little — too many attempts.');
  end if;

  select * into s from app_settings where id;
  select * into r from resources where id = p_resource and is_active;
  if not found then return _err('NOT_FOUND', 'That space is not available.'); end if;
  if p_end <= p_start then return _err('BAD_RANGE', 'End must be after start.'); end if;

  l_start := p_start at time zone s.timezone;
  l_end   := p_end   at time zone s.timezone;
  mins    := (extract(epoch from (p_end - p_start)) / 60)::int;

  if p_start < now() - interval '5 minutes' then
    return _err('IN_PAST', 'That time has already passed.');
  end if;
  if p_start > now() + make_interval(days => s.horizon_days) then
    return _err('TOO_FAR', format('You can book up to %s days ahead.', s.horizon_days));
  end if;

  if (extract(hour from l_start) * 60 + extract(minute from l_start))::int % r.slot_minutes <> 0
     or mins % r.slot_minutes <> 0 then
    return _err('MISALIGNED', format('Bookings snap to %s-minute slots.', r.slot_minutes));
  end if;
  if mins > r.max_booking_minutes then
    return _err('TOO_LONG', format('Max booking here is %s minutes.', r.max_booking_minutes));
  end if;
  if l_start::date <> l_end::date or l_start::time < r.open_time or l_end::time > r.close_time then
    return _err('CLOSED', format('Open %s–%s.', to_char(r.open_time, 'HH24:MI'), to_char(r.close_time, 'HH24:MI')));
  end if;

  if p_squad is not null and not is_squad_member(p_squad, uid) then
    return _err('NOT_IN_SQUAD', 'You are not in that squad.');
  end if;

  -- Slots promised to an unresolved drop cannot be grabbed directly.
  if exists (select 1 from drop_slots ds join drops d on d.id = ds.drop_id
             where d.resource_id = p_resource and d.status = 'scheduled'
               and ds.during && tstzrange(p_start, p_end)) then
    return _err('HELD_FOR_DROP', 'That slot is reserved for a fair-lottery drop.');
  end if;

  -- Serialise per-user quota checks so parallel requests cannot overshoot.
  perform pg_advisory_xact_lock(hashtextextended('quota:' || uid::text, 0));
  select coalesce(sum(extract(epoch from (upper(during) - lower(during))) / 60), 0)::int into used
    from bookings
   where user_id = uid and status = 'confirmed'
     and (lower(during) at time zone s.timezone)::date = l_start::date;
  if used + mins > s.daily_limit_minutes then
    return _err('QUOTA', format('Daily limit is %s hours — you have %s min left today.',
                                s.daily_limit_minutes / 60, greatest(s.daily_limit_minutes - used, 0)));
  end if;

  -- Fast path: losers of a stampede are rejected by a read-only index probe,
  -- without ever taking a lock.
  if exists (select 1 from bookings where resource_id = p_resource and status = 'confirmed'
                and during && tstzrange(p_start, p_end)) then
    return _err('SLOT_TAKEN', 'Someone just took that slot.');
  end if;

  -- Contenders for the same room queue on a cheap advisory lock instead of
  -- piling onto the exclusion constraint (which makes overlapping inserters
  -- wait on each other and trips deadlock detection). The constraint remains
  -- the correctness backstop; the lock is purely a throughput optimisation.
  perform pg_advisory_xact_lock(hashtextextended('res:' || p_resource::text, 0));

  begin
    insert into bookings(resource_id, user_id, squad_id, during, title, source)
    values (p_resource, uid, p_squad, tstzrange(p_start, p_end, '[)'),
            nullif(left(trim(coalesce(p_title, '')), 80), ''),
            case when p_squad is null then 'direct' else 'squad' end)
    returning id into new_id;
  exception
    when exclusion_violation then
      return _err('SLOT_TAKEN', 'Someone just took that slot.');
    when deadlock_detected then
      return _err('RETRY', 'Busy right now — please try again.');
  end;
  return jsonb_build_object('ok', true, 'booking_id', new_id);
end $$;

create or replace function public.cancel_booking(p_booking uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); b bookings;
begin
  if uid is null then return _err('UNAUTHENTICATED', 'Sign in first.'); end if;
  select * into b from bookings where id = p_booking for update;
  if not found or b.status <> 'confirmed' then return _err('NOT_FOUND', 'Booking not found.'); end if;
  if b.user_id <> uid and not is_admin() then return _err('FORBIDDEN', 'Not your booking.'); end if;
  if upper(b.during) <= now() then return _err('IN_PAST', 'That booking has already ended.'); end if;
  update bookings set status = 'cancelled' where id = p_booking;
  return jsonb_build_object('ok', true);
end $$;

-- Occupancy for a time window. Returns *who* only for the caller's own
-- bookings; everyone else's are anonymous "booked" blocks.
create or replace function public.get_availability(p_from timestamptz, p_to timestamptz)
returns table(resource_id uuid, start_ts timestamptz, end_ts timestamptz,
              kind text, booking_id uuid, title text)
language plpgsql stable security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid();
begin
  if p_to - p_from > interval '3 days' then
    raise exception 'window too large';
  end if;
  return query
    select b.resource_id, lower(b.during), upper(b.during),
           case when b.user_id = uid then 'mine'
                when b.squad_id is not null and is_squad_member(b.squad_id, uid) then 'squad'
                else 'booked' end,
           case when b.user_id = uid then b.id end,
           case when b.user_id = uid or (b.squad_id is not null and is_squad_member(b.squad_id, uid))
                then b.title end
      from bookings b
     where b.status = 'confirmed' and b.during && tstzrange(p_from, p_to)
    union all
    select d.resource_id, lower(ds.during), upper(ds.during), 'held', null::uuid, d.title
      from drop_slots ds join drops d on d.id = ds.drop_id
     where d.status = 'scheduled' and ds.during && tstzrange(p_from, p_to);
end $$;

-- ───────────────────────── squads ───────────────────────────
create or replace function public.create_squad(p_name text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); code text; sid uuid; tries int := 0;
begin
  if uid is null then return _err('UNAUTHENTICATED', 'Sign in first.'); end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then return _err('BAD_NAME', 'Give your squad a name.'); end if;
  if (select count(*) from squad_members where user_id = uid) >= 8 then
    return _err('TOO_MANY', 'You can be in up to 8 squads.');
  end if;
  loop
    code := upper(encode(gen_random_bytes(4), 'hex'));
    begin
      insert into squads(name, invite_code, owner_id) values (left(trim(p_name), 40), code, uid) returning id into sid;
      exit;
    exception when unique_violation then
      tries := tries + 1; if tries > 5 then raise; end if;
    end;
  end loop;
  insert into squad_members(squad_id, user_id) values (sid, uid);
  return jsonb_build_object('ok', true, 'squad_id', sid, 'invite_code', code);
end $$;

create or replace function public.join_squad(p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); sq squads;
begin
  if uid is null then return _err('UNAUTHENTICATED', 'Sign in first.'); end if;
  if not rate_limit_hit('join:' || uid, 10, 60) then return _err('RATE_LIMITED', 'Too many attempts.'); end if;
  select * into sq from squads where invite_code = upper(trim(p_code));
  if not found then return _err('NOT_FOUND', 'No squad with that code.'); end if;
  if (select count(*) from squad_members where squad_id = sq.id) >= 12 then
    return _err('FULL', 'That squad is full (12 members).');
  end if;
  insert into squad_members(squad_id, user_id) values (sq.id, uid) on conflict do nothing;
  return jsonb_build_object('ok', true, 'squad_id', sq.id);
end $$;

create or replace function public.leave_squad(p_squad uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); heir uuid;
begin
  if uid is null then return _err('UNAUTHENTICATED', 'Sign in first.'); end if;
  delete from squad_members where squad_id = p_squad and user_id = uid;
  select user_id into heir from squad_members where squad_id = p_squad order by joined_at limit 1;
  if heir is null then
    delete from squads where id = p_squad;
  else
    update squads set owner_id = heir where id = p_squad and owner_id = uid;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Free windows where EVERY squad member is free (timetable + existing bookings
-- subtracted from the campus day) using Postgres multiranges. Individual
-- schedules are never revealed — only the intersection.
create or replace function public.find_squad_windows(
  p_squad uuid, p_from date, p_to date, p_min_minutes int default 60)
returns table(day date, win_start timestamptz, win_end timestamptz)
language plpgsql stable security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); s app_settings; members uuid[]; d date;
        day_range tstzrange; busy tstzmultirange; free tstzmultirange; w tstzrange;
begin
  if uid is null or not is_squad_member(p_squad, uid) then
    raise exception 'not a member of this squad' using errcode = '42501';
  end if;
  if p_to < p_from or p_to - p_from > 14 then raise exception 'bad date range'; end if;
  select * into s from app_settings where id;
  select array_agg(user_id) into members from squad_members where squad_id = p_squad;

  for d in select g::date from generate_series(p_from, p_to, interval '1 day') g loop
    day_range := tstzrange((d + s.day_start) at time zone s.timezone,
                           (d + s.day_end)   at time zone s.timezone);
    select coalesce(range_agg(x.r), '{}'::tstzmultirange) into busy from (
      select tstzrange((d + make_interval(mins => bb.start_min)) at time zone s.timezone,
                       (d + make_interval(mins => bb.end_min))   at time zone s.timezone) r
        from busy_blocks bb
       where bb.user_id = any(members) and bb.weekday = extract(dow from d)::int
      union all
      select b.during from bookings b
       where b.user_id = any(members) and b.status = 'confirmed' and b.during && day_range
    ) x;
    free := tstzmultirange(day_range)
          * tstzmultirange(tstzrange(now(), 'infinity'))
          - busy;
    for w in select unnest(free) loop
      if extract(epoch from (upper(w) - lower(w))) / 60 >= p_min_minutes then
        day := d; win_start := lower(w); win_end := upper(w); return next;
      end if;
    end loop;
  end loop;
end $$;

-- Rooms that fit the squad and are free for the whole range, tightest fit first.
create or replace function public.suggest_rooms(p_squad uuid, p_start timestamptz, p_end timestamptz)
returns table(id uuid, name text, building text, floor int, capacity int, amenities text[], kind text)
language plpgsql stable security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); s app_settings; n int; l_start timestamp; l_end timestamp; mins int;
begin
  if uid is null or not is_squad_member(p_squad, uid) then
    raise exception 'not a member of this squad' using errcode = '42501';
  end if;
  select * into s from app_settings where app_settings.id;
  select count(*) into n from squad_members where squad_id = p_squad;
  l_start := p_start at time zone s.timezone; l_end := p_end at time zone s.timezone;
  mins := (extract(epoch from (p_end - p_start)) / 60)::int;
  return query
    select r.id, r.name, r.building, r.floor, r.capacity, r.amenities, r.kind
      from resources r
     where r.is_active and r.capacity >= n and r.max_booking_minutes >= mins
       and l_start::date = l_end::date and l_start::time >= r.open_time and l_end::time <= r.close_time
       and not exists (select 1 from bookings b where b.resource_id = r.id and b.status = 'confirmed'
                         and b.during && tstzrange(p_start, p_end))
       and not exists (select 1 from drop_slots ds join drops d on d.id = ds.drop_id
                        where d.resource_id = r.id and d.status = 'scheduled'
                          and ds.during && tstzrange(p_start, p_end))
     order by r.capacity, r.name
     limit 12;
end $$;

-- ───────────────────────── drops ────────────────────────────
create or replace function public._create_drop(
  p_resource uuid, p_title text, p_opens timestamptz, p_closes timestamptz,
  p_slots tstzrange[], p_creator uuid)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare did uuid; seed text := encode(gen_random_bytes(16), 'hex'); sl tstzrange;
begin
  foreach sl in array p_slots loop
    if exists (select 1 from bookings where resource_id = p_resource and status = 'confirmed' and during && sl)
       or exists (select 1 from drop_slots ds join drops d on d.id = ds.drop_id
                   where d.resource_id = p_resource and d.status = 'scheduled' and ds.during && sl) then
      raise exception 'slot % is not free', sl using errcode = '23P01';
    end if;
  end loop;
  insert into drops(resource_id, title, opens_at, closes_at, seed_commit, created_by)
  values (p_resource, p_title, p_opens, p_closes, encode(digest(seed, 'sha256'), 'hex'), p_creator)
  returning id into did;
  insert into drop_secrets(drop_id, seed) values (did, seed);
  insert into drop_slots(drop_id, during) select did, x from unnest(p_slots) x;
  return did;
end $$;

create or replace function public.admin_create_drop(
  p_resource uuid, p_title text, p_opens timestamptz, p_closes timestamptz, p_slots jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare ranges tstzrange[]; did uuid;
begin
  if not is_admin() then return _err('FORBIDDEN', 'Admins only.'); end if;
  select array_agg(tstzrange((e->>0)::timestamptz, (e->>1)::timestamptz, '[)'))
    into ranges from jsonb_array_elements(p_slots) e;
  if ranges is null then return _err('NO_SLOTS', 'Add at least one slot.'); end if;
  begin
    did := _create_drop(p_resource, p_title, p_opens, p_closes, ranges, auth.uid());
  exception when exclusion_violation then
    return _err('SLOT_TAKEN', 'One of those slots is already booked or held.');
  end;
  return jsonb_build_object('ok', true, 'drop_id', did);
end $$;

-- Demo helper: spawns a short drop on a random room a few days out.
create or replace function public.demo_spawn_drop(p_closes_in_seconds int default 75)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); s app_settings; r resources; day date; slots tstzrange[]; did uuid;
        tries int := 0; t timestamptz; secs int := least(greatest(p_closes_in_seconds, 20), 300);
begin
  if uid is null then return _err('UNAUTHENTICATED', 'Sign in first.'); end if;
  select * into s from app_settings where id;
  if not s.demo_mode then return _err('DISABLED', 'Demo drops are turned off.'); end if;
  if not rate_limit_hit('demo_drop:' || uid, 2, 300) then
    return _err('RATE_LIMITED', 'You can spawn a demo drop every couple of minutes.');
  end if;
  if (select count(*) from drops where status = 'scheduled') >= 20 then
    return _err('BUSY', 'Plenty of drops are already running — join one of those!');
  end if;
  loop
    tries := tries + 1;
    if tries > 25 then return _err('NO_ROOM', 'Could not find free slots, try again.'); end if;
    select * into r from resources
     where is_active and kind in ('study_room','music_room','studio') and close_time >= '21:00'
     order by random() limit 1;
    day := (now() at time zone s.timezone)::date + (3 + floor(random() * 8))::int;
    slots := array[
      tstzrange((day + time '18:00') at time zone s.timezone, (day + time '19:00') at time zone s.timezone),
      tstzrange((day + time '19:00') at time zone s.timezone, (day + time '20:00') at time zone s.timezone),
      tstzrange((day + time '20:00') at time zone s.timezone, (day + time '21:00') at time zone s.timezone)];
    begin
      t := now();
      did := _create_drop(r.id, 'Evening prime-time · ' || r.name, t, t + make_interval(secs => secs), slots, uid);
      exit;
    exception when exclusion_violation then null; end;
  end loop;
  return jsonb_build_object('ok', true, 'drop_id', did);
end $$;

create or replace function public.join_drop(p_drop uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); d drops; n int;
begin
  if uid is null then return _err('UNAUTHENTICATED', 'Sign in first.'); end if;
  if not rate_limit_hit('drop:' || uid, 30, 60) then return _err('RATE_LIMITED', 'Too many attempts.'); end if;
  select * into d from drops where id = p_drop;
  if not found then return _err('NOT_FOUND', 'Drop not found.'); end if;
  if now() < d.opens_at then return _err('NOT_OPEN', 'This drop has not opened yet.'); end if;
  if now() >= d.closes_at or d.status = 'resolved' then return _err('CLOSED', 'Entries are closed.'); end if;
  insert into drop_entries(drop_id, user_id) values (p_drop, uid) on conflict do nothing;
  select count(*) into n from drop_entries where drop_id = p_drop;
  return jsonb_build_object('ok', true, 'entrants', n);
end $$;

-- Aggregate only: how many people are in the lobby (RLS hides individual entries).
create or replace function public.drop_entrant_count(p_drop uuid)
returns int language sql stable security definer set search_path = public, extensions as
$$ select count(*)::int from drop_entries where drop_id = p_drop $$;

create or replace function public.leave_drop(p_drop uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); d drops;
begin
  if uid is null then return _err('UNAUTHENTICATED', 'Sign in first.'); end if;
  select * into d from drops where id = p_drop;
  if not found or now() >= d.closes_at then return _err('CLOSED', 'Entries are closed.'); end if;
  delete from drop_entries where drop_id = p_drop and user_id = uid;
  return jsonb_build_object('ok', true);
end $$;

-- Lazy, idempotent resolution (no cron needed): the first caller after
-- closes_at runs it; the row lock makes concurrent callers wait, then no-op.
-- Order = sha256(seed || ':' || user_id). The seed's hash was published when
-- the drop was created, so nobody (including admins) can steer the outcome.
create or replace function public.resolve_drop(p_drop uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare d drops; sd text; rec record; winners int := 0; total int;
begin
  select * into d from drops where id = p_drop for update;
  if not found then return _err('NOT_FOUND', 'Drop not found.'); end if;
  if d.status = 'resolved' then return jsonb_build_object('ok', true, 'already', true); end if;
  if now() < d.closes_at then return _err('NOT_CLOSED', 'Entries are still open.'); end if;

  select seed into sd from drop_secrets where drop_id = p_drop;
  update drop_entries e set rank_hash = encode(digest(sd || ':' || e.user_id::text, 'sha256'), 'hex')
   where e.drop_id = p_drop;

  for rec in
    with r as (select user_id, row_number() over (order by rank_hash, user_id) rn
                 from drop_entries where drop_id = p_drop),
         sl as (select id, during, row_number() over (order by lower(during)) rn
                 from drop_slots where drop_id = p_drop)
    select r.user_id, sl.id slot_id, sl.during from r join sl using (rn)
  loop
    begin
      insert into bookings(resource_id, user_id, during, title, source)
      values (d.resource_id, rec.user_id, rec.during, d.title, 'drop');
      update drop_entries set result = 'won', slot_id = rec.slot_id
       where drop_id = p_drop and user_id = rec.user_id;
      update drop_slots set winner_id = rec.user_id where id = rec.slot_id;
      winners := winners + 1;
    exception when exclusion_violation then null;   -- slot vanished: leave as lost
    end;
  end loop;

  update drop_entries set result = 'lost' where drop_id = p_drop and result = 'pending';
  update drops set status = 'resolved', resolved_at = now(), revealed_seed = sd where id = p_drop;
  select count(*) into total from drop_entries where drop_id = p_drop;
  return jsonb_build_object('ok', true, 'entrants', total, 'winners', winners);
end $$;

-- Resolves every drop whose window has closed. Called by pg_cron every minute (see
-- migration 3) and opportunistically by clients, so slots are never held hostage by a
-- drop nobody happens to be looking at.
create or replace function public.resolve_due_drops()
returns int language plpgsql security definer set search_path = public, extensions as $$
declare d uuid; n int := 0;
begin
  for d in select id from drops where status = 'scheduled' and closes_at <= now() order by closes_at limit 20 loop
    perform resolve_drop(d); n := n + 1;
  end loop;
  return n;
end $$;

-- Public, verifiable transcript of a resolved drop (handles only, no ids).
create or replace function public.get_drop_results(p_drop uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare d drops; uid uuid := auth.uid();
begin
  select * into d from drops where id = p_drop;
  if not found or d.status <> 'resolved' then return null; end if;
  return jsonb_build_object(
    'seed_commit', d.seed_commit, 'seed', d.revealed_seed,
    'entrants', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', e.user_id, 'handle', p.handle, 'rank_hash', e.rank_hash,
               'result', e.result, 'is_me', e.user_id = uid,
               'slot_start', lower(sl.during), 'slot_end', upper(sl.during))
             order by e.rank_hash)
        from drop_entries e join profiles p on p.id = e.user_id
        left join drop_slots sl on sl.id = e.slot_id
       where e.drop_id = p_drop), '[]'::jsonb));
end $$;

-- ───────────────────────── load lab ─────────────────────────
create or replace function public.lab_attempt(p_run uuid, p_vuser int, p_slot int)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare t0 timestamptz := timestamptz '2030-01-01 00:00+00' + p_slot * interval '30 minutes';
begin
  insert into lab_bookings(run_id, vuser, during) values (p_run, p_vuser, tstzrange(t0, t0 + interval '30 minutes'));
  return 'won';
exception when exclusion_violation then return 'conflict';
end $$;

create or replace function public.lab_summary(p_run uuid)
returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object(
    'wins',      (select count(*) from lab_bookings where run_id = p_run),
    'winners',   (select count(distinct vuser) from lab_bookings where run_id = p_run),
    'overlaps',  (select count(*) from lab_bookings a join lab_bookings b
                   on a.run_id = b.run_id and a.id < b.id and a.during && b.during
                  where a.run_id = p_run));
$$;

create or replace function public.lab_cleanup()
returns void language sql security definer set search_path = public, extensions as
$$ delete from lab_bookings where created_at < now() - interval '30 minutes';
   delete from rate_limits where window_start < now() - interval '1 day'; $$;
