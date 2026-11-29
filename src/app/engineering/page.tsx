import Link from 'next/link';
import { ArrowLeft, Gauge, Layers3, Radio, Scale, ShieldCheck, Timer, Workflow } from 'lucide-react';
import { Logo } from '@/components/logo';
import { Reveal } from '@/components/landing/reveal';
import { Architecture } from '@/components/engineering/architecture';
import { LoadLab } from '@/components/engineering/load-lab';

export const metadata = { title: 'Under the hood', description: 'Architecture, concurrency design and load-test results behind Quorum.' };

const DECISIONS = [
  { icon: ShieldCheck, t: 'The database is the referee', d: 'Double-booking is prevented by an EXCLUDE USING gist (resource_id WITH =, during WITH &&) constraint on a tstzrange column. App code can race; a constraint can’t. Ranges are half-open [) so 10–11 and 11–12 can sit back-to-back.' },
  { icon: Gauge, t: 'Fast path + advisory lock', d: 'Our first load test deadlocked: hundreds of overlapping inserts wait on each other inside the exclusion check. Fix: losers are rejected by a read-only index probe (no lock), contenders for one room queue on pg_advisory_xact_lock, and the constraint stays as the backstop. Same correctness, no deadlocks.' },
  { icon: Radio, t: 'Broadcast, not row-change feeds', d: 'postgres_changes evaluates RLS per subscriber per row — the thing that melts at ~1k listeners. A trigger sends one tiny broadcast per booking on a per-day topic instead; clients refetch with random 150–1250 ms jitter to avoid a thundering herd.' },
  { icon: Scale, t: 'Lotteries you can audit', d: 'A drop’s seed is generated server-side and only SHA-256(seed) is published. After close, rank = SHA-256(seed‖user) decides the order. Anyone can recompute it. Resolution is lazy + idempotent (row-locked), so no cron job is needed on serverless.' },
  { icon: Layers3, t: 'RPC-only writes, RLS everywhere', d: 'Clients have SELECT-only grants through RLS. Every mutation is a SECURITY DEFINER function that validates hours, alignment, horizon, quota and membership, then returns a structured {ok, code, message}. Execute is revoked from PUBLIC and granted function-by-function.' },
  { icon: Timer, t: 'Quotas without races', d: 'The 4-hour daily limit is checked under a per-user advisory lock, so ten parallel requests from one user can’t overshoot it. A fixed-window rate limiter (unlogged table) protects hot RPCs.' },
];

const BENCH = [
  ['Hot slot', '1,000 attempts · pool of 1,000 users · 1 slot', '200', '1,881', '106 ms', '1 booking · 999 clean rejections'],
  ['Spread demand', 'Zipf-skewed over 30 rooms × 8 slots', '200', '1,578', '127 ms', '0 overlapping pairs in table'],
  ['Load-lab primitive', '1,000 attempts · 20 slots', '200', '4,844', '41 ms', 'exactly 20 wins · 0 overlaps'],
];

const SQL = `-- the whole guarantee, in one declaration
alter table bookings add constraint bookings_no_overlap
  exclude using gist (resource_id with =, during with &&)
  where (status = 'confirmed');

-- fast path: stampede losers never take a lock
if exists (select 1 from bookings where resource_id = p_resource
             and status = 'confirmed' and during && tstzrange(p_start, p_end)) then
  return _err('SLOT_TAKEN', 'Someone just took that slot.');
end if;
-- contenders for one room queue here instead of deadlocking
perform pg_advisory_xact_lock(hashtextextended('res:' || p_resource::text, 0));
insert into bookings(...) values (...);   -- constraint = correctness backstop`;

export default function Engineering() {
  return (
    <div className="relative">
      <div className="grid-bg pointer-events-none absolute inset-x-0 top-0 h-[520px]" />
      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-6 py-5"><Logo />
        <Link href="/app" className="btn-ghost !py-2"><ArrowLeft className="h-4 w-4" />Back to app</Link></header>

      <main className="relative z-10 mx-auto max-w-6xl space-y-24 px-6 pb-28 pt-10">
        <Reveal>
          <span className="chip"><Workflow className="h-3.5 w-3.5 text-signal-soft" />Engineering notes</span>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-tight tracking-tight md:text-5xl">How Quorum survives a thousand students reaching for the same room.</h1>
          <p className="mt-4 max-w-2xl text-lg text-fog-300">Correctness lives in Postgres, fan-out lives in broadcast, and every claim below is something you can run — the Load Lab at the bottom fires real concurrent traffic at the real database.</p>
        </Reveal>

        <Reveal><div className="card p-4 md:p-6"><Architecture />
          <div className="mt-4 grid gap-4 text-sm text-fog-400 md:grid-cols-3">
            <p><b className="text-fog-100">Stateless edge.</b> Next.js on Vercel holds no state; sessions are cookies refreshed by middleware, so any instance can serve any user and scale is horizontal.</p>
            <p><b className="text-fog-100">Thin API.</b> Reads use RLS-guarded selects and cacheable RPCs; writes are single-statement RPCs — one round-trip, one transaction.</p>
            <p><b className="text-fog-100">One source of truth.</b> No cache to invalidate, no queue to drain. Postgres decides, then broadcasts what changed.</p>
          </div></div></Reveal>

        <section>
          <Reveal><h2 className="text-2xl font-semibold tracking-tight">Six decisions that matter</h2></Reveal>
          <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {DECISIONS.map((d, i) => (
              <Reveal key={d.t} delay={(i % 3) * 0.06}><div className="card h-full p-5"><d.icon className="h-5 w-5 text-signal-soft" /><h3 className="mt-3 font-semibold">{d.t}</h3><p className="mt-2 text-sm leading-relaxed text-fog-400">{d.d}</p></div></Reveal>))}
          </div>
        </section>

        <Reveal><section className="grid gap-6 lg:grid-cols-2">
          <div><h2 className="text-2xl font-semibold tracking-tight">The guarantee, in SQL</h2><p className="mt-3 text-fog-400">Everything in the product — the live grid, drops, squad bookings — funnels into this one constraint. It is the reason a thousand simultaneous clicks produce exactly one booking.</p></div>
          <pre className="card overflow-x-auto p-5 font-mono text-[12px] leading-6 text-fog-300"><code>{SQL}</code></pre>
        </section></Reveal>

        <section>
          <Reveal><h2 className="text-2xl font-semibold tracking-tight">Measured results</h2>
            <p className="mt-2 max-w-3xl text-sm text-fog-400">pgbench against the real <code className="kbd">book_resource()</code> RPC on PostgreSQL 16 with 200 parallel connections (shared sandbox VM, no connection pooler). Reproduce with <code className="kbd">npm run db:load</code>. Hosted Supabase numbers will differ; the invariants are what matter.</p></Reveal>
          <Reveal delay={0.05}><div className="card mt-5 overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-white/[0.06] text-[11px] uppercase tracking-wider text-fog-500"><tr>{['Scenario', 'Workload', 'Conns', 'TPS', 'Avg latency', 'Invariant'].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>{BENCH.map((r) => <tr key={r[0]} className="border-b border-white/[0.04] last:border-0">{r.map((c, i) => <td key={i} className={`px-4 py-3 ${i === 0 ? 'font-medium' : 'text-fog-300'} ${i === 3 ? 'font-mono tabular text-free' : ''} ${i === 5 ? 'text-free' : ''}`}>{c}</td>)}</tr>)}</tbody></table></div></Reveal>
          <Reveal delay={0.08}><p className="mt-4 max-w-3xl text-sm text-fog-400"><b className="text-fog-100">Capacity math.</b> 1,000 concurrent students ≈ a booking attempt every ~20 s each at peak = ~50 writes/s, plus ~100 availability reads/s. That is two orders of magnitude under the measured 1,500–4,800 TPS ceiling, before Supabase’s pooler and read replicas.</p></Reveal>
        </section>

        <section id="lab"><Reveal><LoadLab /></Reveal></section>
      </main>
    </div>
  );
}
