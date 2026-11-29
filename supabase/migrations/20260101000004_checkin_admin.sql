set search_path = public, extensions;
-- Quorum · no-show release (check-in) + admin console backend

alter table public.app_settings
  add column if not exists checkin_open_minutes  int not null default 10,   -- check-in opens this long before start
  add column if not exists checkin_grace_minutes int not null default 15,   -- unclaimed this long after start → released
  add column if not exists no_show_release       boolean not null default true;

alter table public.resources add column if not exists requires_checkin boolean not null default true;
update public.resources set requires_checkin = false where kind = 'equipment';

alter table public.bookings
  add column if not exists checked_in_at timestamptz,
  add column if not exists cancel_reason text;

create index if not exists bookings_noshow_idx on public.bookings(lower(during))
  where status = 'confirmed' and checked_in_at is null;

-- ───────────────────────── check-in ─────────────────────────
create or replace function public.check_in(p_booking uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); b bookings; s app_settings;
begin
  if uid is null then return _err('UNAUTHENTICATED', 'Sign in first.'); end if;
  select * into b from bookings where id = p_booking for update;
  if not found or b.status <> 'confirmed' then return _err('NOT_FOUND', 'Booking not found.'); end if;
  if b.user_id <> uid and not (b.squad_id is not null and is_squad_member(b.squad_id, uid)) then
    return _err('FORBIDDEN', 'Not your booking.');
  end if;
  select * into s from app_settings where id;
  if b.checked_in_at is not null then return jsonb_build_object('ok', true, 'already', true); end if;
  if now() < lower(b.during) - make_interval(mins => s.checkin_open_minutes) then
    return _err('TOO_EARLY', format('Check-in opens %s minutes before your slot.', s.checkin_open_minutes));
  end if;
  if now() >= upper(b.during) then return _err('IN_PAST', 'That booking has already ended.'); end if;
  update bookings set checked_in_at = now() where id = p_booking;
  return jsonb_build_object('ok', true);
end $$;

-- Cancels confirmed bookings nobody showed up for. Idempotent; safe to call from anywhere.
create or replace function public.release_no_shows()
returns int language plpgsql security definer set search_path = public, extensions as $$
declare s app_settings; n int;
begin
  select * into s from app_settings where id;
  if not s.no_show_release then return 0; end if;
  with released as (
    update bookings b set status = 'cancelled', cancel_reason = 'no_show'
      from resources r
     where r.id = b.resource_id and r.requires_checkin
       and b.status = 'confirmed' and b.checked_in_at is null
       and upper(b.during) > now()
       -- grace counts from the later of "slot started" and "booking made" so last-minute bookings aren't instantly voided
       and now() > greatest(lower(b.during), b.created_at) + make_interval(mins => s.checkin_grace_minutes)
    returning 1)
  select count(*) into n from released;
  return n;
end $$;

-- One cheap entry point for clients + pg_cron. Globally throttled so a thousand
-- tabs opening at once produce ONE sweep per 20 s, not a thousand.
create or replace function public.housekeeping()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare a int := 0; b int := 0;
begin
  if not rate_limit_hit('housekeeping', 1, 20) then return jsonb_build_object('ok', true, 'skipped', true); end if;
  a := resolve_due_drops(); b := release_no_shows();
  return jsonb_build_object('ok', true, 'drops_resolved', a, 'released', b);
end $$;

-- ───────────────────────── admin ────────────────────────────
create or replace function public.admin_set_resource_active(p_resource uuid, p_active boolean)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_admin() then return _err('FORBIDDEN', 'Admins only.'); end if;
  update resources set is_active = p_active where id = p_resource;
  if not found then return _err('NOT_FOUND', 'Space not found.'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Usage analytics for the admin console. `p_days` back from now (campus-local days).
create or replace function public.admin_stats(p_days int default 14)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare s app_settings; since timestamptz; res jsonb;
begin
  if not is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  select * into s from app_settings where id;
  p_days := least(greatest(p_days, 1), 60);
  since := (((now() at time zone s.timezone)::date - (p_days - 1)) + time '00:00') at time zone s.timezone;

  select jsonb_build_object(
    'days', p_days,
    'totals', (select jsonb_build_object(
        'bookings',      count(*) filter (where status = 'confirmed' or cancel_reason = 'no_show' or status = 'cancelled'),
        'confirmed',     count(*) filter (where status = 'confirmed'),
        'no_shows',      count(*) filter (where cancel_reason = 'no_show'),
        'checked_in',    count(*) filter (where checked_in_at is not null),
        'active_users',  count(distinct user_id),
        'via_drops',     count(*) filter (where source = 'drop'),
        'via_squads',    count(*) filter (where source = 'squad'))
      from bookings where lower(during) >= since),
    'users', (select count(*) from profiles),
    'drops', (select jsonb_build_object('total', count(*), 'resolved', count(*) filter (where status = 'resolved'),
                'entries', (select count(*) from drop_entries)) from drops where created_at >= since),
    'squads', (select count(*) from squads),
    'daily', coalesce((
        select jsonb_agg(jsonb_build_object('day', d::date, 'bookings', coalesce(c.n, 0), 'minutes', coalesce(c.m, 0)) order by d)
          from generate_series(since at time zone s.timezone, (now() at time zone s.timezone), interval '1 day') d
          left join (select (lower(during) at time zone s.timezone)::date as dy, count(*) n,
                            sum(extract(epoch from upper(during) - lower(during)) / 60)::int m
                       from bookings where status = 'confirmed' and lower(during) >= since group by 1) c on c.dy = d::date), '[]'::jsonb),
    'by_resource', coalesce((
        select jsonb_agg(x order by (x->>'minutes')::int desc) from (
          select jsonb_build_object('id', r.id, 'name', r.name, 'building', r.building, 'kind', r.kind, 'is_active', r.is_active,
                   'capacity', r.capacity, 'bookings', count(b.id),
                   'minutes', coalesce(sum(extract(epoch from upper(b.during) - lower(b.during)) / 60), 0)::int,
                   'no_shows', count(b.id) filter (where b.cancel_reason = 'no_show')) x
            from resources r left join bookings b on b.resource_id = r.id and lower(b.during) >= since and (b.status = 'confirmed' or b.cancel_reason = 'no_show')
           group by r.id) t), '[]'::jsonb),
    'hourly', coalesce((
        select jsonb_agg(jsonb_build_object('hour', h, 'n', coalesce(c.n, 0)) order by h)
          from generate_series(0, 23) h
          left join (select extract(hour from lower(during) at time zone s.timezone)::int hr, count(*) n
                       from bookings where status = 'confirmed' and lower(during) >= since group by 1) c on c.hr = h), '[]'::jsonb)
  ) into res;
  return res;
end $$;

-- ───────────────────────── grants ───────────────────────────
revoke execute on function public.check_in(uuid), public.release_no_shows(), public.housekeeping(),
  public.admin_set_resource_active(uuid, boolean), public.admin_stats(int) from public, anon, authenticated;
grant execute on function public.check_in(uuid), public.housekeeping(),
  public.admin_set_resource_active(uuid, boolean), public.admin_stats(int) to authenticated;
grant execute on function public.release_no_shows() to service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('quorum-housekeeping', '* * * * *', 'select public.housekeeping()');
  end if;
exception when others then
  raise notice 'pg_cron not scheduled: %', sqlerrm;
end $$;
