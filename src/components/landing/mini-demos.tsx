'use client';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Ban, CheckCircle2, Trophy } from 'lucide-react';

/** 1 · Two students, one slot: the database picks exactly one. */
export function RaceDemo() {
  const [step, setStep] = useState(0);
  useEffect(() => { const i = setInterval(() => setStep((s) => (s + 1) % 5), 1100); return () => clearInterval(i); }, []);
  return (
    <div className="card relative grid h-56 place-items-center overflow-hidden p-5">
      <div className="absolute inset-x-8 top-1/2 h-12 -translate-y-1/2 rounded-xl border border-white/10 bg-white/[0.03]" />
      <motion.div className="relative h-12 w-40 rounded-xl" animate={{ backgroundColor: step >= 3 ? 'rgba(124,108,255,1)' : 'rgba(62,230,176,.25)' }}><span className="grid h-full place-items-center text-xs font-medium">{step >= 3 ? 'Taken' : '10:00 – 11:00'}</span></motion.div>
      {(['Ana', 'Ben'] as const).map((n, i) => (
        <motion.div key={n} className="absolute flex items-center gap-2 rounded-full border border-white/10 bg-ink-800 py-1 pl-1 pr-3 text-xs" style={{ left: i === 0 ? '8%' : 'auto', right: i === 1 ? '8%' : 'auto' }}
          animate={{ x: step >= 1 && step < 4 ? (i === 0 ? 70 : -70) : 0, y: step >= 1 && step < 4 ? 0 : i === 0 ? -64 : 64 }} transition={{ type: 'spring', stiffness: 220, damping: 20 }}>
          <span className={`grid h-6 w-6 place-items-center rounded-full ${i === 0 ? 'bg-signal' : 'bg-squad'} text-[10px] font-semibold`}>{n[0]}</span>{n}
        </motion.div>
      ))}
      <AnimatePresence mode="wait">
        <motion.p key={step >= 3 ? 'r' : 'w'} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute bottom-3 flex gap-5 text-[11px]">
          {step >= 3 ? <><span className="flex items-center gap-1 text-free"><CheckCircle2 className="h-3.5 w-3.5" />Ana booked</span><span className="flex items-center gap-1 text-booked"><Ban className="h-3.5 w-3.5" />Ben: slot taken</span></> : <span className="text-fog-500">both click in the same millisecond…</span>}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

/** 2 · Fair drops: hashes shuffle, the lowest N win. */
const NAMES = ['maya', 'noah', 'ivy', 'leo', 'zoe', 'omar', 'tia', 'raj'];
const HASHES = ['03a9…', '9f21…', '5c7e…', 'e1b4…', '1d08…', 'b6f3…', '77ca…', 'a2e5…'];
export function LotteryDemo() {
  const [phase, setPhase] = useState<'wait' | 'sort'>('wait');
  useEffect(() => { const i = setInterval(() => setPhase((p) => (p === 'wait' ? 'sort' : 'wait')), 2600); return () => clearInterval(i); }, []);
  const order = phase === 'sort' ? [...NAMES.keys()].sort((a, b) => HASHES[a].localeCompare(HASHES[b])) : [...NAMES.keys()];
  return (
    <div className="card h-56 overflow-hidden p-4">
      <div className="relative h-full">
        {order.map((idx, pos) => {
          const won = phase === 'sort' && pos < 3;
          return (
            <motion.div key={idx} layout transition={{ type: 'spring', stiffness: 260, damping: 28 }} className={`absolute inset-x-0 flex h-6 items-center gap-3 rounded-lg px-3 text-[11px] ${won ? 'bg-free/15 text-free' : 'bg-white/[0.04] text-fog-400'}`} style={{ top: pos * 26 }}>
              <span className="w-12 font-medium">@{NAMES[idx]}</span><span className="font-mono text-fog-500">{phase === 'sort' ? HASHES[idx] : '· · · ·'}</span>
              {won && <Trophy className="ml-auto h-3 w-3 text-held" />}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

/** 3 · Squad scheduling: overlay timetables → the free window glows. */
const TRACKS: [string, [number, number][]][] = [['Ana', [[0, 30], [48, 70]]], ['Ben', [[20, 52]]], ['Cy', [[8, 18], [60, 80]]]];
export function SquadDemo() {
  const [on, setOn] = useState(false);
  useEffect(() => { const i = setInterval(() => setOn((o) => !o), 2400); return () => clearInterval(i); }, []);
  const free: [number, number][] = [[80, 100], [18, 20]];
  return (
    <div className="card relative h-56 p-5">
      <div className="space-y-4 pt-2">
        {TRACKS.map(([n, bars], i) => (
          <div key={n} className="flex items-center gap-3"><span className="w-8 text-[11px] text-fog-400">{n}</span>
            <div className="relative h-5 flex-1 rounded-md bg-white/[0.04]">{bars.map(([a, b], j) => <motion.span key={j} className="absolute inset-y-0 rounded-md bg-booked/40" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} style={{ left: `${a}%`, width: `${b - a}%`, originX: 0 }} transition={{ delay: i * 0.12 + j * 0.1 }} />)}</div></div>))}
      </div>
      <div className="mt-5 flex items-center gap-3"><span className="w-8 text-[11px] font-medium text-free">All</span>
        <div className="relative h-7 flex-1 rounded-md bg-white/[0.04]">{free.map(([a, b], j) => (
          <motion.span key={j} className="absolute inset-y-0 grid place-items-center rounded-md bg-free/30 text-[10px] font-medium text-free" style={{ left: `${a}%`, width: `${b - a}%`, originX: 0 }} animate={{ scaleX: on ? 1 : 0, opacity: on ? 1 : 0 }} transition={{ type: 'spring', stiffness: 200, damping: 22 }}>{b - a > 10 ? 'free' : ''}</motion.span>))}</div></div>
      <p className="absolute bottom-3 left-5 text-[11px] text-fog-500">{on ? 'Common window found → rooms that fit all 3' : 'Overlaying 3 private timetables…'}</p>
    </div>
  );
}
