'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Loader2, Play, RotateCcw, ShieldCheck, TriangleAlert, Zap } from 'lucide-react';
import { hasSupabaseEnv, supabaseBrowser } from '@/lib/supabase/client';

type Cell = 0 | 1 | 2; // 0 pending, 1 won, 2 rejected
type Result = { u: number; slot: number; won: boolean; err: string | null; ms: number };
type Summary = { wins: number; winners: number; overlaps: number };
const CHUNK = 50;

const pct = (arr: number[], p: number) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };

export function LoadLab() {
  const [users, setUsers] = useState(1000);
  const [slots, setSlots] = useState(20);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [state, setState] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [cells, setCells] = useState<Cell[]>([]);
  const [winners, setWinners] = useState<(number | null)[]>([]);
  const [lat, setLat] = useState<number[]>([]);
  const [wall, setWall] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t0 = useRef(0);

  useEffect(() => {
    if (!hasSupabaseEnv()) { setSignedIn(false); return; }
    supabaseBrowser().auth.getUser().then(({ data }) => setSignedIn(!!data.user));
  }, []);

  const done = useMemo(() => cells.filter((c) => c !== 0).length, [cells]);
  const wins = useMemo(() => cells.filter((c) => c === 1).length, [cells]);
  const rejected = done - wins;

  async function run() {
    const runId = crypto.randomUUID();
    setState('running'); setError(null); setSummary(null); setLat([]); setWall(0);
    setCells(Array(users).fill(0)); setWinners(Array(slots).fill(null));
    t0.current = performance.now();
    const chunks = Array.from({ length: Math.ceil(users / CHUNK) }, (_, i) => i * CHUNK);
    let failed: string | null = null;
    // ALL chunks are launched at once: `users` in-flight attempts hitting one table.
    await Promise.all(chunks.map(async (from) => {
      try {
        const res = await fetch('/api/lab', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'attempt', run_id: runId, from, count: Math.min(CHUNK, users - from), slots }) });
        const data = await res.json();
        if (!data.ok) { failed = failed ?? data.message ?? 'Request failed'; return; }
        const rs = data.results as Result[];
        setCells((prev) => { const n = prev.slice(); rs.forEach((r) => { n[r.u] = r.won ? 1 : 2; }); return n; });
        setWinners((prev) => { const n = prev.slice(); rs.forEach((r) => { if (r.won) n[r.slot] = r.u; }); return n; });
        setLat((prev) => prev.concat(rs.map((r) => r.ms)));
        setWall(performance.now() - t0.current);
      } catch { failed = failed ?? 'Network error while running the lab.'; }
    }));
    setWall(performance.now() - t0.current);
    if (failed) { setError(failed); setState('error'); return; }
    const res = await fetch('/api/lab', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'summary', run_id: runId }) });
    const data = await res.json();
    if (data.ok) setSummary(data.summary as Summary);
    setState('done');
  }

  const reset = () => { setState('idle'); setCells([]); setWinners([]); setLat([]); setSummary(null); setError(null); setWall(0); };
  const stats = [
    { l: 'Attempts', v: `${done}/${cells.length || users}` }, { l: 'Booked', v: wins, c: 'text-free' }, { l: 'Rejected cleanly', v: rejected, c: 'text-booked' },
    { l: 'Throughput', v: wall > 0 ? `${Math.round(done / (wall / 1000)).toLocaleString()}/s` : '—' }, { l: 'p50 latency', v: lat.length ? `${Math.round(pct(lat, 50))} ms` : '—' },
    { l: 'p95 latency', v: lat.length ? `${Math.round(pct(lat, 95))} ms` : '—' }, { l: 'Wall time', v: wall ? `${(wall / 1000).toFixed(2)} s` : '—' },
  ];

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-4 border-b border-white/[0.06] p-5">
        <div className="min-w-0 flex-1"><h3 className="flex items-center gap-2 text-lg font-semibold"><Zap className="h-5 w-5 text-held" />Load Lab</h3>
          <p className="text-sm text-fog-400">Virtual students all try to grab a handful of slots at the same instant. Watch the database say yes exactly {slots} times.</p></div>
        <label className="flex items-center gap-2 text-xs text-fog-400">Users
          <select value={users} onChange={(e) => setUsers(+e.target.value)} disabled={state === 'running'} className="input !w-auto !py-1.5">{[200, 500, 1000, 2000].map((n) => <option key={n} value={n}>{n.toLocaleString()}</option>)}</select></label>
        <label className="flex items-center gap-2 text-xs text-fog-400">Slots
          <select value={slots} onChange={(e) => setSlots(+e.target.value)} disabled={state === 'running'} className="input !w-auto !py-1.5">{[1, 5, 20, 40].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        {state === 'idle' || state === 'error' ? (
          signedIn === false ? <Link href="/login?next=/engineering" className="btn-primary">Sign in to run</Link>
            : <button className="btn-primary" onClick={run} disabled={signedIn === null}><Play className="h-4 w-4" />Run {users.toLocaleString()} users</button>)
          : state === 'running' ? <button className="btn-ghost" disabled><Loader2 className="h-4 w-4 animate-spin" />Running…</button>
          : <button className="btn-ghost" onClick={reset}><RotateCcw className="h-4 w-4" />Reset</button>}
      </div>

      {error && <p role="alert" className="flex items-center gap-2 border-b border-booked/20 bg-booked/10 px-5 py-3 text-sm text-booked"><TriangleAlert className="h-4 w-4" />{error}</p>}

      <div className="grid gap-px bg-white/[0.06] sm:grid-cols-4 lg:grid-cols-7">
        {stats.map((s) => <div key={s.l} className="bg-ink-850 px-4 py-3"><p className="text-[10px] uppercase tracking-wider text-fog-500">{s.l}</p><p className={`mt-0.5 font-mono text-lg font-semibold tabular ${s.c ?? ''}`}>{s.v}</p></div>)}
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-[1fr_320px]">
        <div>
          <p className="mb-3 text-xs uppercase tracking-wider text-fog-500">Virtual students</p>
          {cells.length === 0 ? (
            <div className="grid h-48 place-items-center rounded-xl border border-dashed border-white/10 text-sm text-fog-500">Press run to launch {users.toLocaleString()} concurrent attempts</div>
          ) : (
            <div className="flex flex-wrap gap-[3px]" aria-label="Virtual student outcomes">
              {cells.map((c, i) => <span key={i} className={`h-[9px] w-[9px] rounded-[2px] transition-colors duration-500 ${c === 0 ? 'bg-white/10' : c === 1 ? 'scale-125 bg-free shadow-[0_0_8px_#3ee6b0]' : 'bg-booked/50'}`} />)}
            </div>
          )}
        </div>
        <div>
          <p className="mb-3 text-xs uppercase tracking-wider text-fog-500">The {slots} slots</p>
          <div className="grid grid-cols-4 gap-2">
            {Array.from({ length: slots }).map((_, i) => (
              <motion.div key={i} animate={{ backgroundColor: winners[i] != null ? 'rgba(62,230,176,.2)' : 'rgba(255,255,255,.04)', scale: winners[i] != null ? [1, 1.12, 1] : 1 }} transition={{ duration: 0.4 }} className="grid h-12 place-items-center rounded-lg border border-white/[0.06] text-[10px]">
                <span className="text-fog-500">{String(9 + Math.floor(i / 2)).padStart(2, '0')}:{i % 2 ? '30' : '00'}</span>
                <span className="font-mono text-free">{winners[i] != null ? `#${winners[i]}` : ''}</span>
              </motion.div>))}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {state === 'done' && summary && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="overflow-hidden border-t border-white/[0.06]">
            <div className="space-y-2 p-5 text-sm">
              <p className="flex items-center gap-2 font-medium"><ShieldCheck className="h-5 w-5 text-free" />Integrity audit (queried from Postgres after the run)</p>
              {[[`${summary.wins} bookings exist — ${summary.wins <= slots ? 'never more than the ' + slots + ' slots available' : 'MORE than slots!'}`, summary.wins <= slots],
                [`${summary.overlaps} overlapping pairs — double bookings are impossible`, summary.overlaps === 0],
                [`${wins} client-side wins match ${summary.wins} rows in the database`, wins === summary.wins]].map(([t, ok]) => (
                <p key={t as string} className={`flex items-center gap-2 ${ok ? 'text-fog-300' : 'text-booked'}`}><CheckCircle2 className={`h-4 w-4 ${ok ? 'text-free' : 'text-booked'}`} />{t as string}</p>))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <p className="border-t border-white/[0.06] px-5 py-3 text-[11px] leading-relaxed text-fog-500">Latency is measured inside the Vercel function → Supabase round-trip, so it includes network. Attempts hit a sandbox table with the same exclusion-constraint mechanism as real bookings; real data is never touched.</p>
    </div>
  );
}
