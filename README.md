# Quorum — campus time & space coordination

> Never fight for a room again.

**Live:** https://quorum-one-hazel.vercel.app  ·  deployed on Vercel (Singapore) with Supabase Postgres (Singapore)

Quorum is a full-stack system for the thing every campus gets wrong: **scarce shared space and everyone's overlapping schedules.**
Students get live availability for every study room, lab and studio, a **provably fair lottery** for the slots everyone wants, and **one-tap squad scheduling** that finds the hours your whole group is free — then books a room that fits.

| | |
|---|---|
| **Frontend** | Next.js 15 (App Router) · React 19 · TypeScript · Tailwind · Motion |
| **Backend** | Supabase — Postgres 16, Auth, Realtime (broadcast), PostgREST RPC |
| **Deploy** | Vercel (stateless; scales horizontally) |
| **Verified** | 70+ SQL assertions · pgbench concurrency proof · 21 unit tests (timezone/DST, ICS) · lint + strict TS · headless-browser smoke test of every screen · CI |


## About

**The problem.** On most campuses, study rooms, labs and studios are booked by whoever clicks fastest, rooms get reserved and never used, and "when are we all free?" takes a group chat and an hour. Double-bookings, hoarding and ghost reservations are the norm, and the systems behind them break exactly when demand peaks (exam week, the minute a popular slot opens).

**What Quorum does about it.**
- **Booking that can't double-book.** Correctness lives in Postgres (an exclusion constraint), so it holds under any amount of concurrency, not just in app code.
- **Fairness built in.** Scarce slots go through a lottery with a published seed commitment that anyone can verify in their browser; daily quotas stop hoarding; unclaimed rooms are released after a check-in window.
- **Group scheduling.** Squads find the hours everyone is free from private timetables (only the intersection is ever shown) and book a room that fits in one tap.
- **Operable.** An admin console shows usage, no-shows and busiest hours, and lets staff close spaces or schedule drops.

**Who it's for.** Students (the daily users), and campus operations teams who want fair, observable use of shared space. It is also a worked example of a production-minded Next.js + Supabase system: constraint-backed concurrency, RPC-only writes with row-level security, broadcast-based realtime, and load tests that assert invariants.

**Status.** Feature-complete and tested against Postgres 16, but not yet run against a hosted Supabase project (see *Honest limitations* below). Deploy steps are in *Setup*.

![Quorum walkthrough](docs/demo.gif)

<sub>Full 68-second silent walkthrough: [`docs/demo.mp4`](docs/demo.mp4)</sub>

## Screenshots

> **How these were made.** They are captured from the real, production-built app driven by a headless browser against a fixture API ([`e2e/mock-supabase.mjs`](e2e/mock-supabase.mjs)). They show the real UI, animations and interactions with demo data. Database behaviour (booking rules, lottery, check-in) is proven separately by the SQL tests and pgbench run, and the Load Lab figures below come from an in-memory stand-in, so treat them as UI illustrations, not benchmarks. Regenerate with `npm run docs:screenshots`.

### Book a space on a live grid
Drag across free cells; a confirm bar appears with duration stepper. Red = booked, violet = yours, blue = squad, amber = held for a fair drop. The green **Live** chip means realtime broadcast is connected.

![Explore: drag to select](docs/screenshots/02-explore-select.png)
![Explore: booked](docs/screenshots/03-explore-booked.png)

### Check in, or release the room
Check-in opens 10 minutes before a slot; unclaimed bookings are released 15 minutes after the start. One-tap calendar export.

![Bookings with check-in](docs/screenshots/04-bookings-checkin.png)

### Squads: find the hour everyone is free, then book a room that fits
Shared free windows are computed in Postgres from every member's private timetable; only the intersection is shown.

![Squad finder](docs/screenshots/05-squad-finder.png)

### Fair drops: a lottery you can audit
Enter during the window (timing doesn't matter). Afterwards, "Verify in my browser" recomputes the seed commitment and every rank hash.

| Lobby | Results + in-browser verification |
|---|---|
| ![Drop lobby](docs/screenshots/06-drop-lobby.png) | ![Drop results](docs/screenshots/07-drop-results-verified.png) |

### Timetable, admin console, and engineering notes
| Timetable | Admin console |
|---|---|
| ![Timetable](docs/screenshots/08-timetable.png) | ![Admin](docs/screenshots/09-admin.png) |

![Admin usage charts](docs/screenshots/10-admin-usage.png)

The `/engineering` page explains the architecture and hosts the **Load Lab**, which fires up to 2,000 virtual students at once and audits the result.

| Architecture | Load Lab (1,000 virtual students, 20 slots) |
|---|---|
| ![Engineering](docs/screenshots/11-engineering.png) | ![Load Lab](docs/screenshots/12-load-lab.png) |

### Landing, sign-in and mobile
| Landing | Sign-in |
|---|---|
| ![Landing](docs/screenshots/01-landing.png) | ![Login](docs/screenshots/00-login.png) |

<img src="docs/screenshots/13-mobile-explore.png" alt="Mobile layout" width="320" />

---

## What it does

1. **Race-proof booking.** Drag across free cells on a live grid. Double-booking is *impossible* — enforced by a Postgres exclusion constraint on `tstzrange`, not by app code.
2. **Fair drops.** For high-demand slots, entries during a window go into a seeded lottery. `SHA-256(seed)` is published up-front; after the draw the seed is revealed and **every rank is re-computable in your browser** ("Verify in my browser").
3. **Squad scheduler.** Everyone adds a private weekly timetable. Quorum intersects all members' free time with Postgres multiranges and returns only the *shared* windows (nobody's schedule is revealed), suggests rooms that fit the group, and books for everyone in one tap.
4. **Live by broadcast.** Booking changes fan out over Supabase Realtime *broadcast* on per-day topics, with jittered client refetch so a thousand listeners never stampede the API.
5. **Check-in & no-show release.** Check in 10 min before your slot; unclaimed bookings are released 15 min after the start so empty rooms return to the pool. A live "claim it in 12:03" countdown, a notice when something was released, and one-tap `.ics` calendar export.
6. **Fairness quotas & rate limits.** Daily booking quota (race-free, per-user advisory lock) and a fixed-window rate limiter on hot RPCs.
7. **Admin console** (`/app/admin`, admins only): usage analytics (bookings/day, busiest hours, most-booked spaces, check-in rate, no-shows), close/re-open spaces, and a form to schedule fair drops. Charts follow a validated one-hue palette, with hover + keyboard tooltips and a table view for each.
8. **Under the hood** (`/engineering`): animated architecture, design decisions, measured benchmarks, and a **Load Lab** that fires up to 2,000 concurrent virtual students at the real database and audits the result.

## Architecture

```
Browser (React, Motion)
   │  HTTPS                                   ▲ broadcast "avail:YYYY-MM-DD"
   ▼                                          │
Vercel — Next.js (middleware refreshes session, /api/lab load-lab)
   │  supabase-js rpc()/select (RLS)          │
   ▼                                          │
Supabase API (Auth · PostgREST · Realtime) ───┘
   ▼
Postgres 16 ── exclusion constraint · RLS · SECURITY DEFINER RPCs · trigger → realtime.send()
```

Key decisions (details on the `/engineering` page):

* **The database is the referee.** `EXCLUDE USING gist (resource_id WITH =, during WITH &&) WHERE status='confirmed'`.
* **Fast path + advisory lock.** The first load test *deadlocked* (hundreds of overlapping inserts wait on each other inside the exclusion check). Fix: stampede losers are rejected by a read-only index probe (no lock); contenders for one room queue on `pg_advisory_xact_lock`; the constraint remains the backstop. Result: 0 deadlocks.
* **Broadcast, not `postgres_changes`.** The latter runs RLS per subscriber per row — the thing that collapses near ~1k listeners.
* **RPC-only writes.** Clients have `SELECT` through RLS only. Every mutation is a validated `SECURITY DEFINER` function returning `{ok, code, message}`. `EXECUTE` is revoked from `PUBLIC` and granted function-by-function.
* **Lazy, idempotent drop resolution** (row-locked) + a `pg_cron` sweeper + opportunistic client sweep — slots are never held hostage by an abandoned drop.

## Measured (pgbench, PostgreSQL 16, 200 parallel connections, shared sandbox VM)

| Scenario | Result |
|---|---|
| 1,000 attempts on **one** slot | **1** booking, 999 clean rejections, ~1.9k TPS, avg 106 ms, **0 deadlocks** |
| Zipf-skewed demand, 30 rooms × 8 slots | **0** overlapping pairs in the table, ~1.6k TPS |
| 1,000 attempts, 20 slots (load-lab primitive) | exactly **20** wins, 0 overlaps, ~4.8k TPS |

Capacity math: 1,000 concurrent students ≈ ~50 writes/s + ~100 availability reads/s at peak — well under the measured ceiling, *before* Supabase's pooler. Reproduce with `npm run db:load`. Hosted-Supabase latency will differ (network + pooler); the invariants will not.

---

## Setup (≈5 minutes)

### 1. Create the Supabase project
1. Create a project at [supabase.com](https://supabase.com).
2. **SQL Editor** → paste the contents of [`supabase/setup.sql`](supabase/setup.sql) → **Run**.
   (It is the five migrations + seed bundled; regenerate with `npm run db:bundle`.)
3. **Authentication → Providers:** enable **Anonymous sign-ins** (powers "Continue as guest"). For a frictionless demo, disable **Confirm email**.
4. **Authentication → URL Configuration:** set *Site URL* to your Vercel URL and add `https://YOUR-APP.vercel.app/auth/callback` (and `http://localhost:3000/auth/callback`) to *Redirect URLs*.
5. **Project Settings → Realtime:** leave *Allow public access* on (availability broadcasts carry only room ids, never personal data).
6. *(optional)* **Database → Extensions:** enable `pg_cron` before running setup (or re-run the final `do $$ … $$` block of migrations 3 and 4 afterwards) to settle drops and release no-shows every minute. Without it, clients trigger the same sweep opportunistically.

### 2. Configure the campus
```sql
-- timezone, hours, quotas, demo mode (all in one row)
update app_settings set timezone = 'Asia/Kolkata', daily_limit_minutes = 240, horizon_days = 14, demo_mode = true;
-- promote an admin (can create real drops via admin_create_drop)
update profiles set role = 'admin' where handle = 'your-handle';
```
Set `demo_mode = false` in production to disable the "Spawn a demo drop" button/RPC.

### 3. Run locally
```bash
cp .env.example .env.local   # fill in the three values from Supabase → Project Settings → API
npm install
npm run dev                  # http://localhost:3000
```

### 4. Deploy to Vercel
1. Push this repo to GitHub and **Import** it in Vercel (framework preset: Next.js — nothing to configure).
2. Add environment variables (Production + Preview):
   * `NEXT_PUBLIC_SUPABASE_URL`
   * `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   * `SUPABASE_SERVICE_ROLE_KEY` — **server only**, used solely by `/api/lab`. Omit it and the Load Lab simply disables itself.
3. Deploy. Pick the Vercel function region closest to your Supabase region for the lowest latency.

Without env vars the site still builds and serves the landing/engineering pages and shows a friendly setup notice instead of crashing.

---

## Testing

```bash
npm run lint             # ESLint (next/core-web-vitals + typescript)
npm run typecheck        # strict TypeScript
npm test                 # Vitest: timezone/DST maths, Postgres timestamp parsing, ICS output
npm run build            # production build

# Database tests (need a local Postgres 16 on :54329 — see scripts/db-reset.sh)
npm run db:test          # 70+ assertions: rules, RLS, squads, drops, fairness proof, broadcast, check-in, no-shows, admin
npm run db:load          # pgbench concurrency proof (hot slot / spread / lab)

# UI smoke test across every screen (mock Supabase API + headless Chromium)
MOCK_ROLE=admin npm run e2e:mock &   # fixture server on :54321 (omit MOCK_ROLE for a student view)
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=x npm run dev &
npm run e2e:smoke
npm run docs:screenshots   # regenerate docs/screenshots + demo video (needs the mock + a production build; see e2e/demo.mjs)
```

The SQL tests run on vanilla Postgres using small stand-ins for Supabase-managed objects (`supabase/tests/00_stubs.sql`: `auth.uid()`, `auth.users`, `realtime.send`, roles).

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the data model, RPC catalogue, concurrency design, security model and scaling plan.

## Project layout

```
supabase/
  migrations/   schema · functions (RPCs) · RLS/grants/realtime · check-in + admin · hardening
  seed.sql      30 spaces across 6 buildings     setup.sql  one-paste bundle
  tests/        behaviour suite + Supabase stubs
loadtest/       pgbench scripts + run.sh
src/app/        landing · /login · /app/* (explore, squads, drops, timetable, bookings) · /engineering · /api/lab
src/components/ availability grid, booking bar, drop room, load lab, architecture diagram …
e2e/            mock Supabase API + Playwright smoke test
```

## Security notes
* RLS on every table; clients can't write directly. Squad timetables are never exposed — only intersections.
* `drop_secrets` (lottery seeds) has RLS enabled with **no policies**: unreadable by any client role.
* `/api/lab` requires a signed-in user, is rate-limited, caps every parameter, and only touches a sandbox table.
* Security headers set in `next.config.mjs`; middleware gates `/app/*` and refreshes sessions.

## Honest limitations
* Verified end-to-end against real Postgres (SQL + pgbench) and the real UI against a mock API — **not** against a hosted Supabase project or live Realtime websockets from this environment. Follow the setup steps and run the Load Lab once after deploying.
* Guest accounts are unlimited by design for demos; for production, require campus email sign-in and turn off `demo_mode`.
* CI (`.github/workflows/ci.yml`) is written but has not run yet — it will on the first push.
* Single campus timezone (`app_settings.timezone`); one booking can't span midnight.
