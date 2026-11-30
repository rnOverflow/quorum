# Quorum — architecture

## 1. Problem and constraints

Campus spaces are scarce, demand is spiky (exam weeks, the minute a drop opens), and the failure modes are social: double-booked rooms, hoarding, ghost bookings, "I refreshed faster than you". Quorum encodes the *rules of fairness* in the database so they hold under any concurrency, and keeps the web tier stateless.

**Target:** ≥ 1,000 simultaneously active students on Vercel + Supabase, zero double bookings, no operator-run infrastructure.

## 2. Data model

```mermaid
erDiagram
  profiles ||--o{ bookings : makes
  resources ||--o{ bookings : "is booked as"
  squads ||--o{ squad_members : has
  profiles ||--o{ squad_members : joins
  squads ||--o{ bookings : "books for"
  profiles ||--o{ busy_blocks : "weekly timetable"
  resources ||--o{ drops : "released via"
  drops ||--o{ drop_slots : offers
  drops ||--o{ drop_entries : receives
  drops ||--|| drop_secrets : "seed (no policies)"
  profiles ||--o{ drop_entries : enters
  bookings { uuid id  tstzrange during  text status  text source  timestamptz checked_in_at  text cancel_reason }
```

The one invariant that carries the product:

```sql
exclude using gist (resource_id with =, during with &&) where (status = 'confirmed')
```

Ranges are half-open `[start, end)`, so 10–11 and 11–12 are adjacent, not overlapping. Cancelling flips `status`, which removes the row from the constraint's partial index and frees the slot atomically.

## 3. Write path: RPC-only

Clients hold `SELECT` through RLS and nothing else. Every mutation is a `SECURITY DEFINER` function returning `{ok, code, message}` (never raising for expected failures, so the UI can render a precise message without parsing errors).

| RPC | Purpose | Guards |
|---|---|---|
| `book_resource` | create booking (direct or squad) | auth, rate limit, hours, alignment, max length, horizon, drop-hold, squad membership, **daily quota (per-user advisory lock)**, constraint |
| `cancel_booking` / `check_in` | lifecycle | ownership / squad membership, time windows |
| `create_squad` / `join_squad` / `leave_squad` | groups | caps, rate limit, owner hand-over |
| `find_squad_windows` / `suggest_rooms` | squad scheduling | membership; multirange maths server-side |
| `join_drop` / `leave_drop` / `resolve_drop` / `resolve_due_drops` | fair lottery | window checks, idempotent, row-locked |
| `housekeeping` | settle drops + release no-shows | **globally throttled** (1 sweep / 20 s) |
| `admin_*` | stats, space toggle, drop creation | `is_admin()` |
| `lab_*` | load lab | service role only |

`EXECUTE` is revoked from `PUBLIC` and granted function-by-function (`supabase/migrations/…_security_realtime.sql`, `…_checkin_admin.sql`, `…_hardening.sql`).

## 4. Concurrency design

1. **Fast path.** An index probe rejects losers of a stampede without locking.
2. **Per-room queue.** `pg_advisory_xact_lock(hash('res:'||id))` serialises *inserts for one room* so overlapping inserters never wait on each other inside the exclusion check (which is what produced deadlocks in our first load test).
3. **Backstop.** The constraint is still the source of truth; the lock is an optimisation, not a correctness dependency. `exclusion_violation` and `deadlock_detected` are both mapped to friendly results.
4. **Per-user quota lock.** Ten parallel requests from one student serialise on `hash('quota:'||uid)`, so the 4-hour limit can't be overshot. Lock order is always quota → resource, so no cycles.

## 5. Fair drops

* At creation the server draws a random `seed`, stores it in `drop_secrets` (RLS on, **no policies**), and publishes only `sha256(seed)`.
* Entering is idempotent and order-free. After `closes_at`, `rank = sha256(seed ‖ ':' ‖ user_id)`; ascending rank fills ascending slots.
* The seed is revealed with the results; the browser recomputes the commitment and every rank (`Verify in my browser`).
* Resolution is **lazy and idempotent** (`SELECT … FOR UPDATE` on the drop; later callers see `resolved`). It is triggered by (a) clients when the countdown ends (random 0.3–1.5 s jitter), (b) `housekeeping()` on any page load, and (c) `pg_cron` every minute — so slots are never held hostage by an unattended drop.
* While unresolved, drop slots are *held*: `book_resource` refuses them (`HELD_FOR_DROP`) and `get_availability` shows them with a dice marker.

## 6. Realtime

A trigger on `bookings` calls `realtime.send(payload, 'booking_changed', 'avail:<campus-date>', false)`. Payload is only `{resource_id, status}`. Clients on that day subscribe to the topic and **refetch after 150–1250 ms of random jitter** (single in-flight request, newer supersedes older), with a 60 s poll and refetch-on-visibility as a safety net. Why not `postgres_changes`? It evaluates RLS per subscriber per row — O(subscribers × changes) work in the realtime server.

## 7. Check-in and no-show release

Rooms that were booked but never used are the biggest source of "no space available" complaints. Check-in opens 10 min before start; unclaimed bookings are released 15 min after `max(start, created_at)` (so booking late never voids instantly). Walk-up equipment is exempt (`resources.requires_checkin`). Releases flip `status` → the broadcast trigger fires → every grid updates.

## 8. Security model

* RLS on all tables; direct writes impossible for `anon`/`authenticated`.
* Timetables (`busy_blocks`) are visible only to their owner; squad results expose only intersections.
* `get_availability` returns titles only for the caller's own and squad bookings.
* `profiles` update is limited to `display_name` (column grant) and a policy that pins `role`.
* Rate limits (`rate_limit_hit`) on booking, joining, demo drops, load lab.
* `/api/lab`: authenticated, per-user limited, every parameter clamped, sandbox table only; the service-role key never reaches the browser.
* Security headers in `next.config.mjs`; `middleware.ts` gates `/app/*` and fails open for public pages if Supabase is unreachable.

## 9. Scaling plan

| Load | Handling |
|---|---|
| 1,000 concurrent browsers | ~50 writes/s, ~100 reads/s at peak ⇒ ≪ measured 1.5–4.8k TPS on one Postgres core set |
| Read amplification | availability is one RPC per (user, day); jittered refetch flattens bursts; Supabase read replicas can serve `get_availability` (STABLE) |
| Realtime fan-out | one broadcast per booking per day-topic; payload < 100 B |
| Connection count | Supabase pooler (transaction mode) — all functions are single-transaction and session-state-free |
| Beyond one campus | add `campus_id` to `resources`/`app_settings` and prefix topics; constraints and RPCs are already per-resource |

## 10. Testing strategy

* `supabase/tests/01_behaviour.sql`, `02_checkin_admin.sql` — rules, RLS, privileges, squads, lottery + fairness proof, broadcast, check-in, no-show, admin.
* `loadtest/` — pgbench with 200 clients at hot-slot / Zipf-spread / lab workloads, asserting invariants after the run.
* `src/lib/__tests__` — timezone/DST and ICS unit tests (Vitest).
* `e2e/` — mock Supabase API + Playwright smoke across every screen.
* CI (`.github/workflows/ci.yml`) runs all of the above except the browser smoke test.
