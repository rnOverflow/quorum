set search_path = public, extensions;
-- Quorum · row-level security, grants, realtime fan-out

alter table public.app_settings  enable row level security;
alter table public.profiles      enable row level security;
alter table public.resources     enable row level security;
alter table public.squads        enable row level security;
alter table public.squad_members enable row level security;
alter table public.busy_blocks   enable row level security;
alter table public.bookings      enable row level security;
alter table public.drops         enable row level security;
alter table public.drop_secrets  enable row level security;   -- no policies: unreadable
alter table public.drop_slots    enable row level security;
alter table public.drop_entries  enable row level security;
alter table public.rate_limits   enable row level security;   -- no policies
alter table public.lab_bookings  enable row level security;   -- no policies

create policy settings_read  on public.app_settings for select using (true);
create policy resources_read on public.resources    for select using (true);
create policy profiles_read  on public.profiles     for select to authenticated using (true);
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and role = (select role from public.profiles where id = auth.uid()));

create policy squads_read on public.squads for select to authenticated
  using (public.is_squad_member(id, auth.uid()));
create policy squad_members_read on public.squad_members for select to authenticated
  using (public.is_squad_member(squad_id, auth.uid()));

create policy busy_own_select on public.busy_blocks for select to authenticated using (user_id = auth.uid());
create policy busy_own_insert on public.busy_blocks for insert to authenticated with check (user_id = auth.uid());
create policy busy_own_update on public.busy_blocks for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy busy_own_delete on public.busy_blocks for delete to authenticated using (user_id = auth.uid());

create policy bookings_read on public.bookings for select to authenticated
  using (user_id = auth.uid() or (squad_id is not null and public.is_squad_member(squad_id, auth.uid())));

create policy drops_read      on public.drops      for select to authenticated using (true);
create policy drop_slots_read on public.drop_slots for select to authenticated using (true);
create policy drop_entries_own on public.drop_entries for select to authenticated using (user_id = auth.uid());

-- Table privileges: clients read through RLS; every write goes through an RPC.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.app_settings, public.resources to anon, authenticated;
grant select on public.profiles, public.squads, public.squad_members, public.bookings,
                public.drops, public.drop_slots, public.drop_entries to authenticated;
grant select, insert, update, delete on public.busy_blocks to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Function privileges: closed by default, opened one by one.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.is_admin(), public.is_squad_member(uuid, uuid), public.campus_tz(),
  public.book_resource(uuid, timestamptz, timestamptz, text, uuid),
  public.cancel_booking(uuid), public.get_availability(timestamptz, timestamptz),
  public.create_squad(text), public.join_squad(text), public.leave_squad(uuid),
  public.find_squad_windows(uuid, date, date, int), public.suggest_rooms(uuid, timestamptz, timestamptz),
  public.admin_create_drop(uuid, text, timestamptz, timestamptz, jsonb),
  public.demo_spawn_drop(int), public.join_drop(uuid), public.leave_drop(uuid),
  public.resolve_drop(uuid), public.get_drop_results(uuid), public.drop_entrant_count(uuid), public.resolve_due_drops()
to authenticated;
grant execute on function public.get_availability(timestamptz, timestamptz), public.server_time() to anon, authenticated;
grant execute on function
  public.lab_attempt(uuid, int, int), public.lab_summary(uuid), public.lab_cleanup(),
  public.rate_limit_hit(text, int, int)
to service_role;

-- ───────────────────────── realtime ─────────────────────────
-- Broadcast (not postgres_changes): one tiny message per booking change on a
-- per-day topic. Postgres-changes would run an RLS check per subscriber per
-- row, which is the thing that collapses at ~1000 concurrent listeners.
create or replace function public.bookings_broadcast()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare tz text := (select timezone from app_settings where id); r bookings;
begin
  r := coalesce(new, old);
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    perform realtime.send(
      jsonb_build_object('resource_id', r.resource_id, 'status', r.status),
      'booking_changed',
      'avail:' || to_char(lower(r.during) at time zone tz, 'YYYY-MM-DD'),
      false);
  end if;
  return r;
exception when others then
  return r;   -- never let a broadcast hiccup fail a booking
end $$;

drop trigger if exists bookings_broadcast_trg on public.bookings;
create trigger bookings_broadcast_trg after insert or update on public.bookings
  for each row execute function public.bookings_broadcast();

create index if not exists drop_slots_during_idx on public.drop_slots using gist (during);

create index if not exists drops_due_idx on public.drops(closes_at) where status = 'scheduled';

-- Optional but recommended: sweep closed drops every minute with pg_cron.
-- Silently skipped where the extension is unavailable (clients also trigger it).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('quorum-resolve-due-drops', '* * * * *', 'select public.resolve_due_drops()');
  end if;
exception when others then
  raise notice 'pg_cron not scheduled: %', sqlerrm;
end $$;
