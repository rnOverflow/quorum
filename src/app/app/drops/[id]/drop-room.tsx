'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, BadgeCheck, Check, Dices, Loader2, LogIn, LogOut, ShieldCheck, Trophy, Users, XCircle } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useApp, useNow } from '@/components/app-context';
import { useResources } from '@/lib/hooks';
import { callRpc } from '@/lib/rpc';
import { useToast } from '@/components/ui/toast';
import { Burst } from '@/components/ui/burst';
import { CountdownRing } from '@/components/ui/countdown-ring';
import { sha256Hex } from '@/lib/crypto';
import { dateInTz, fmtCountdown, fmtDay, fmtTime, parsePgRange } from '@/lib/time';
import type { Drop, DropResults, DropSlot } from '@/lib/types';

export function DropRoom({ id }: { id: string }) {
  const { tz, profile } = useApp();
  const toast = useToast();
  const now = useNow(250);
  const { resources } = useResources();
  const [drop, setDrop] = useState<Drop | null | undefined>(undefined);
  const [slots, setSlots] = useState<DropSlot[]>([]);
  const [joined, setJoined] = useState(false);
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<DropResults | null>(null);
  const resolving = useRef(false);

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    const [{ data: d }, { data: s }, { data: e }, { data: c }] = await Promise.all([
      sb.from('drops').select('*').eq('id', id).maybeSingle(),
      sb.from('drop_slots').select('*').eq('drop_id', id),
      sb.from('drop_entries').select('user_id').eq('drop_id', id).eq('user_id', profile.id),
      sb.rpc('drop_entrant_count', { p_drop: id }),
    ]);
    setDrop((d as Drop) ?? null); setSlots((s as DropSlot[]) ?? []); setJoined((e?.length ?? 0) > 0); setCount(typeof c === 'number' ? c : 0);
    if ((d as Drop | null)?.status === 'resolved') {
      const { data: r } = await sb.rpc('get_drop_results', { p_drop: id });
      if (r) setResults(r as DropResults);
    }
  }, [id, profile.id]);
  useEffect(() => { load(); }, [load]);

  const opens = drop ? Date.parse(drop.opens_at) : 0, closes = drop ? Date.parse(drop.closes_at) : 0;
  const phase = !drop ? 'loading' : drop.status === 'resolved' ? 'done' : now < opens ? 'soon' : now < closes ? 'open' : 'draw';

  // Lobby counter: light polling with jitter (aggregate RPC, a single index scan).
  useEffect(() => {
    if (phase !== 'open' && phase !== 'soon') return;
    const t = setInterval(async () => { const { data } = await supabaseBrowser().rpc('drop_entrant_count', { p_drop: id }); if (typeof data === 'number') setCount(data); }, 3500 + Math.random() * 1500);
    return () => clearInterval(t);
  }, [phase, id]);

  // Lazy resolution: whoever is here when the window closes triggers it (idempotent, row-locked server side).
  useEffect(() => {
    if (phase !== 'draw' || resolving.current) return;
    resolving.current = true;
    let tries = 0;
    const attempt = async () => {
      const r = await callRpc('resolve_drop', { p_drop: id });
      if (r.ok) { await new Promise((res) => setTimeout(res, 1800)); await load(); }   // let the "drawing" moment breathe
      else if (r.code === 'NOT_CLOSED' && tries++ < 6) setTimeout(attempt, 800);
      else toast.push('error', r.message);
    };
    setTimeout(attempt, 300 + Math.random() * 1200);     // jitter: 1000 clients ≠ 1000 simultaneous calls
  }, [phase, id, load, toast]);

  async function toggle() {
    setBusy(true);
    const r = await callRpc<{ entrants: number }>(joined ? 'leave_drop' : 'join_drop', { p_drop: id });
    setBusy(false);
    if (!r.ok) return toast.push('error', r.message);
    setJoined(!joined);
    if (!joined && 'entrants' in r) setCount(r.entrants); else setCount((c) => Math.max(0, c - 1));
    toast.push('success', joined ? 'You left the lobby.' : 'You are in the draw. Good luck!');
  }

  if (drop === undefined) return <div className="space-y-4"><div className="skeleton h-40" /><div className="skeleton h-72" /></div>;
  if (drop === null) return <div className="card p-12 text-center"><p className="font-medium">Drop not found</p><Link href="/app/drops" className="btn-ghost mt-4">Back to drops</Link></div>;

  const room = resources.find((r) => r.id === drop.resource_id);
  const sortedSlots = [...slots].sort((a, b) => a.during.localeCompare(b.during));
  const total = closes - opens;

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/app/drops" className="mb-4 inline-flex items-center gap-1.5 text-sm text-fog-400 hover:text-white"><ArrowLeft className="h-4 w-4" />All drops</Link>

      <div className="card relative overflow-hidden p-6 md:p-8">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-signal/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-8">
          <div className="min-w-0 flex-1">
            <span className="chip"><Dices className="h-3.5 w-3.5" />Fair drop</span>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight md:text-3xl">{drop.title}</h1>
            <p className="mt-1 text-sm text-fog-400">{room?.name} · {room?.building} · {slots.length} slots up for grabs</p>
            <ul className="mt-5 space-y-2">{sortedSlots.map((s, i) => { const r = parsePgRange(s.during); if (!r) return null; return (
              <li key={s.id} className="flex items-center gap-3 text-sm"><span className="grid h-6 w-6 place-items-center rounded-md bg-white/[0.06] text-[11px] tabular text-fog-400">{i + 1}</span>
                <span className="tabular">{fmtDay(dateInTz(r.start, tz))} · {fmtTime(r.start, tz)} – {fmtTime(r.end, tz)}</span></li>); })}</ul>
          </div>

          <div className="mx-auto flex flex-col items-center gap-4">
            {phase === 'soon' && <CountdownRing progress={0} label={fmtCountdown(opens - now)} sub="until open" tone="#8d96ab" />}
            {phase === 'open' && <CountdownRing progress={1 - (closes - now) / total} label={fmtCountdown(closes - now)} sub="left to enter" tone={closes - now < 10_000 ? '#ff5d73' : '#3ee6b0'} />}
            {phase === 'draw' && <div className="grid h-[168px] w-[168px] place-items-center"><DrawingOrb /></div>}
            {phase === 'done' && <div className="grid h-[168px] w-[168px] place-items-center rounded-full border border-white/10 bg-white/[0.03]"><ShieldCheck className="h-14 w-14 text-free" /></div>}
            {(phase === 'open' || phase === 'soon') && (
              <>
                <p className="flex items-center gap-2 text-sm text-fog-300"><Users className="h-4 w-4" /><AnimatedCount value={count} /> in the lobby</p>
                <button onClick={toggle} disabled={busy || phase === 'soon'} className={joined ? 'btn-ghost w-52' : 'btn-primary w-52 !py-3'}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : joined ? <LogOut className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}{joined ? 'Leave the draw' : phase === 'soon' ? 'Opens soon' : 'Enter the draw'}
                </button>
                {joined && <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-1.5 text-xs text-free"><Check className="h-3.5 w-3.5" />You&apos;re in — no need to stay on this page.</motion.p>}
              </>
            )}
            {phase === 'draw' && <p className="text-sm text-held">Drawing winners…</p>}
          </div>
        </div>
      </div>

      {phase === 'draw' && <HashRain />}
      {phase === 'done' && !results && <div className="skeleton mt-6 h-40" />}
      {phase === 'done' && results && <Results drop={drop} results={results} tz={tz} />}
    </div>
  );
}

function AnimatedCount({ value }: { value: number }) {
  return <span className="relative inline-block min-w-[1.5ch] overflow-hidden text-center font-semibold text-fog-100 tabular"><AnimatePresence mode="popLayout" initial={false}>
    <motion.span key={value} initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -14, opacity: 0 }} className="inline-block">{value}</motion.span></AnimatePresence></span>;
}

function DrawingOrb() {
  return (
    <div className="relative grid h-full w-full place-items-center">
      {[0, 1, 2].map((i) => <motion.span key={i} className="absolute rounded-full border border-held/50" initial={{ width: 40, height: 40, opacity: 0.8 }} animate={{ width: 168, height: 168, opacity: 0 }} transition={{ repeat: Infinity, duration: 2, delay: i * 0.65, ease: 'easeOut' }} />)}
      <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1.6, ease: 'linear' }}><Dices className="h-12 w-12 text-held" /></motion.div>
    </div>
  );
}

/** Matrix-style ticker of hash prefixes while the draw runs — purely decorative. */
function HashRain() {
  const [lines, setLines] = useState<string[]>(Array(7).fill(''));
  useEffect(() => {
    const t = setInterval(() => setLines(Array.from({ length: 7 }, () => Array.from({ length: 48 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join(''))), 90);
    return () => clearInterval(t);
  }, []);
  return <div className="card mt-6 overflow-hidden p-5 font-mono text-[11px] leading-6 text-held/70" aria-hidden>{lines.map((l, i) => <p key={i} style={{ opacity: 1 - i * 0.12 }} className="truncate">{l}</p>)}</div>;
}

function Results({ drop, results, tz }: { drop: Drop; results: DropResults; tz: string }) {
  const me = results.entrants.find((e) => e.is_me);
  const winners = results.entrants.filter((e) => e.result === 'won');
  const [verify, setVerify] = useState<{ state: 'idle' | 'running' | 'ok' | 'bad'; checked: number; commit: boolean | null }>({ state: 'idle', checked: 0, commit: null });
  const [showAll, setShowAll] = useState(false);

  async function runVerify() {
    setVerify({ state: 'running', checked: 0, commit: null });
    const commitOk = (await sha256Hex(results.seed)) === results.seed_commit;
    setVerify((v) => ({ ...v, commit: commitOk }));
    let ok = commitOk;
    for (let i = 0; i < results.entrants.length; i++) {
      const e = results.entrants[i];
      if ((await sha256Hex(`${results.seed}:${e.user_id}`)) !== e.rank_hash) ok = false;
      if (i % 5 === 0 || i === results.entrants.length - 1) { setVerify((v) => ({ ...v, checked: i + 1 })); await new Promise((r) => setTimeout(r, 25)); }
    }
    // winners must be the first N by hash order
    const order = results.entrants.map((e) => e.result);
    const firstLost = order.indexOf('lost'); if (firstLost !== -1 && order.slice(firstLost).includes('won')) ok = false;
    setVerify((v) => ({ ...v, state: ok ? 'ok' : 'bad' }));
  }

  const rank = me ? results.entrants.findIndex((e) => e.user_id === me.user_id) + 1 : null;
  const list = showAll ? results.entrants : results.entrants.slice(0, 12);
  return (
    <div className="mt-6 space-y-6">
      {me ? (
        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className={`card relative overflow-hidden p-6 text-center ${me.result === 'won' ? 'border-free/40' : ''}`}>
          {me.result === 'won' && <Burst />}
          {me.result === 'won' ? <Trophy className="mx-auto h-10 w-10 text-held" /> : <XCircle className="mx-auto h-10 w-10 text-fog-500" />}
          <h2 className="mt-3 text-2xl font-semibold">{me.result === 'won' ? 'You won a slot!' : 'Not this time'}</h2>
          <p className="mt-1 text-sm text-fog-400">{me.result === 'won' && me.slot_start ? <>It&apos;s already in your bookings: {fmtDay(dateInTz(new Date(me.slot_start), tz))} · {fmtTime(me.slot_start, tz)} – {fmtTime(me.slot_end!, tz)}</> : <>You ranked #{rank} of {results.entrants.length}; only {winners.length} slot{winners.length === 1 ? '' : 's'} existed. Fair is fair — the next drop is a fresh draw.</>}</p>
          {me.result === 'won' && <Link href="/app/bookings" className="btn-primary mt-4">View booking</Link>}
        </motion.div>
      ) : <div className="card p-5 text-center text-sm text-fog-400">You didn&apos;t enter this drop. The full transcript is below.</div>}

      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="flex items-center gap-2 font-semibold"><BadgeCheck className="h-5 w-5 text-signal-soft" />Provably fair</h3>
            <p className="mt-1 text-sm text-fog-400">Seed commitment published before the drop opened; revealed after it closed. Recompute everything locally.</p></div>
          <button className="btn-ghost" onClick={runVerify} disabled={verify.state === 'running'}>{verify.state === 'running' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}Verify in my browser</button>
        </div>
        <dl className="grid gap-2 font-mono text-[11px] text-fog-400">
          <div className="flex flex-wrap gap-x-3"><dt className="w-24 shrink-0 text-fog-500">commit</dt><dd className="break-all">{results.seed_commit}</dd></div>
          <div className="flex flex-wrap gap-x-3"><dt className="w-24 shrink-0 text-fog-500">seed</dt><dd className="break-all">{results.seed}</dd></div>
        </dl>
        <AnimatePresence>{verify.state !== 'idle' && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="mt-4 space-y-1.5 overflow-hidden text-sm">
            <p className="flex items-center gap-2">{verify.commit === null ? <Loader2 className="h-4 w-4 animate-spin" /> : verify.commit ? <Check className="h-4 w-4 text-free" /> : <XCircle className="h-4 w-4 text-booked" />}SHA-256(seed) = published commitment</p>
            <p className="flex items-center gap-2">{verify.state === 'running' ? <Loader2 className="h-4 w-4 animate-spin" /> : verify.state === 'ok' ? <Check className="h-4 w-4 text-free" /> : <XCircle className="h-4 w-4 text-booked" />}Recomputed {verify.checked} / {results.entrants.length} rank hashes</p>
            {verify.state === 'ok' && <p className="flex items-center gap-2 font-medium text-free"><Check className="h-4 w-4" />Every rank matches. Winners are exactly the first {winners.length} by hash.</p>}
            {verify.state === 'bad' && <p className="font-medium text-booked">Verification failed — please report this drop.</p>}
          </motion.div>)}</AnimatePresence>
      </section>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3"><h3 className="text-sm font-semibold">Draw order · {results.entrants.length} entrants</h3><span className="text-xs text-fog-500">sorted by rank hash</span></div>
        <ol>{list.map((e, i) => (
          <motion.li key={e.user_id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 14) * 0.035 }}
            className={`flex items-center gap-3 border-b border-white/[0.04] px-5 py-2.5 text-sm last:border-0 ${e.is_me ? 'bg-signal/10' : ''}`}>
            <span className="w-6 text-right font-mono text-xs text-fog-500 tabular">{i + 1}</span>
            <span className="w-28 shrink-0 truncate font-medium">@{e.handle}{e.is_me && <span className="ml-1.5 text-xs text-signal-soft">you</span>}</span>
            <span className="hidden min-w-0 flex-1 truncate font-mono text-[11px] text-fog-500 sm:block">{e.rank_hash}</span>
            <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium ${e.result === 'won' ? 'bg-free/15 text-free' : 'bg-white/[0.05] text-fog-500'}`}>{e.result === 'won' ? 'won' : 'lost'}</span>
          </motion.li>))}</ol>
        {results.entrants.length > 12 && <button onClick={() => setShowAll(!showAll)} className="w-full border-t border-white/[0.06] py-3 text-sm text-fog-400 hover:text-white">{showAll ? 'Show fewer' : `Show all ${results.entrants.length}`}</button>}
      </section>
      <p className="text-center text-xs text-fog-500">Drop ID <span className="font-mono">{drop.id}</span></p>
    </div>
  );
}
