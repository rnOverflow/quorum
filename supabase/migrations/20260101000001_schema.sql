-- Quorum · core schema
-- Everything that must never be wrong (no double bookings, fair lotteries,
-- per-user quotas) is enforced by Postgres itself, not by application code.

-- Supabase keeps extensions out of `public`; mirror that so behaviour is identical everywhere.
create schema if not exists extensions;
set search_path = public, extensions;
create extension if not exists btree_gist with schema extensions;
create extension if not exists pgcrypto   with schema extensions;

-- ───────────────────────── settings ─────────────────────────
create table public.app_settings (
  id                    boolean primary key default true check (id),  -- single-row table
  timezone              text    not null default 'Asia/Kolkata',
  day_start             time    not null default '08:00',
  day_end               time    not null default '22:00',
  daily_limit_minutes   int     not null default 240,
  horizon_days          int     not null default 14,
  demo_mode             boolean not null default true
);
insert into public.app_settings default values;

-- ───────────────────────── profiles ─────────────────────────
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  handle       text not null unique,
  display_name text not null,
  role         text not null default 'student' check (role in ('student','admin')),
  created_at   timestamptz not null default now()
);

-- ───────────────────────── resources ────────────────────────
create table public.resources (
  id                   uuid primary key default gen_random_uuid(),
  slug                 text not null unique,
  name                 text not null,
  building             text not null,
  floor                int  not null default 1,
  kind                 text not null check (kind in ('study_room','lab','music_room','studio','equipment')),
  capacity             int  not null check (capacity > 0),
  amenities            text[] not null default '{}',
  open_time            time not null default '08:00',
  close_time           time not null default '22:00',
  slot_minutes         int  not null default 30 check (slot_minutes in (15,30,60)),
  max_booking_minutes  int  not null default 120,
  is_active            boolean not null default true,
  created_at           timestamptz not null default now()
);

-- ───────────────────────── squads ───────────────────────────
create table public.squads (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 40),
  invite_code text not null unique,
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now()
);

create table public.squad_members (
  squad_id  uuid not null references public.squads(id) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (squad_id, user_id)
);
create index squad_members_user_idx on public.squad_members(user_id);

-- Weekly recurring timetable. Never exposed to other members: only the
-- aggregated "everyone is free" windows are returned by find_squad_windows().
create table public.busy_blocks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  weekday    int  not null check (weekday between 0 and 6),   -- 0 = Sunday
  start_min  int  not null check (start_min between 0 and 1439),
  end_min    int  not null check (end_min between 1 and 1440),
  label      text not null default 'Class' check (char_length(label) <= 40),
  check (end_min > start_min)
);
create index busy_blocks_user_idx on public.busy_blocks(user_id, weekday);

-- ───────────────────────── bookings ─────────────────────────
create table public.bookings (
  id          uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.resources(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  squad_id    uuid references public.squads(id) on delete set null,
  during      tstzrange not null,
  title       text check (char_length(title) <= 80),
  status      text not null default 'confirmed' check (status in ('confirmed','cancelled')),
  source      text not null default 'direct' check (source in ('direct','drop','squad')),
  created_at  timestamptz not null default now(),
  check (not isempty(during) and lower_inc(during) and not upper_inc(during)),
  -- THE guarantee: two confirmed bookings for one resource can never overlap.
  constraint bookings_no_overlap
    exclude using gist (resource_id with =, during with &&) where (status = 'confirmed')
);
create index bookings_user_idx     on public.bookings(user_id, status);
create index bookings_squad_idx    on public.bookings(squad_id) where squad_id is not null;
create index bookings_during_idx   on public.bookings using gist (during) where status = 'confirmed';

-- ───────────────────────── drops (fair lottery) ─────────────
create table public.drops (
  id             uuid primary key default gen_random_uuid(),
  resource_id    uuid not null references public.resources(id) on delete cascade,
  title          text not null,
  opens_at       timestamptz not null,
  closes_at      timestamptz not null,
  status         text not null default 'scheduled' check (status in ('scheduled','resolved')),
  seed_commit    text not null,          -- sha256(seed), published up-front
  revealed_seed  text,                   -- published after resolution
  resolved_at    timestamptz,
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  check (closes_at > opens_at)
);
create index drops_time_idx on public.drops(closes_at);

create table public.drop_secrets (          -- never readable by clients (no policies)
  drop_id uuid primary key references public.drops(id) on delete cascade,
  seed    text not null
);

create table public.drop_slots (
  id      uuid primary key default gen_random_uuid(),
  drop_id uuid not null references public.drops(id) on delete cascade,
  during  tstzrange not null,
  winner_id uuid references public.profiles(id) on delete set null
);
create index drop_slots_drop_idx on public.drop_slots(drop_id);

create table public.drop_entries (
  drop_id    uuid not null references public.drops(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  rank_hash  text,                        -- filled at resolution: sha256(seed || user_id)
  result     text not null default 'pending' check (result in ('pending','won','lost')),
  slot_id    uuid references public.drop_slots(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (drop_id, user_id)
);
create index drop_entries_user_idx on public.drop_entries(user_id);

-- ───────────────────────── rate limiting ────────────────────
create unlogged table public.rate_limits (
  key          text primary key,
  window_start timestamptz not null,
  hits         int not null
);

-- ───────────────────────── load lab (sandbox) ───────────────
-- Same exclusion-constraint mechanism as real bookings, isolated from real
-- data and free of auth FKs so 1000 synthetic users can contend for slots.
create unlogged table public.lab_bookings (
  id         bigserial primary key,
  run_id     uuid not null,
  vuser      int  not null,
  during     tstzrange not null,
  created_at timestamptz not null default now(),
  constraint lab_no_overlap exclude using gist (run_id with =, during with &&)
);
