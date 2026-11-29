'use client';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2 } from 'lucide-react';

const ROWS = ['Quiet Pod 1', 'Quiet Pod 2', 'Design Room E3', 'Compute Lab 2', 'Practice Room 4'];
const COLS = 22;
const hash = (n: number) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };

/** Looping, scripted demo of the real interaction: live grid → drag-select → booked. */
export function HeroDemo() {
  const [tick, setTick] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'drag' | 'done'>('idle');
  const [sel, setSel] = useState(0);
  const target = { row: 2, start: 11, len: 4 };

  useEffect(() => { const i = setInterval(() => setTick((t) => t + 1), 1100); return () => clearInterval(i); }, []);
  useEffect(() => {
    let alive = true; const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      while (alive) {
        setPhase('idle'); setSel(0); await wait(2200);
        setPhase('drag'); for (let i = 1; i <= target.len && alive; i++) { setSel(i); await wait(260); }
        await wait(500); setPhase('done'); await wait(2600);
      }
    })();
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const booked = (r: number, c: number) => {
    if (r === target.row && c >= target.start && c < target.start + target.len) return false;
    const flip = tick > 0 && Math.floor(hash(r * 97 + c + tick * 13) * 26) === 0;
    return (hash(r * 31 + c * 7) > 0.62) !== flip;
  };

  return (
    <div className="card relative p-4 shadow-glow md:p-5">
      <div className="mb-3 flex items-center justify-between text-[11px] text-fog-500">
        <span className="flex items-center gap-1.5"><span className="relative flex h-2 w-2"><span className="absolute h-full w-full animate-pulseRing rounded-full bg-free" /><span className="h-2 w-2 rounded-full bg-free" /></span>Live · Today</span>
        <span className="font-mono">8am ─────── 10pm</span>
      </div>
      <div className="space-y-2">
        {ROWS.map((name, r) => (
          <div key={name} className="flex items-center gap-3">
            <span className="w-24 shrink-0 truncate text-[11px] text-fog-400 md:w-28">{name}</span>
            <div className="flex flex-1 gap-[3px]">
              {Array.from({ length: COLS }).map((_, c) => {
                const inSel = r === target.row && c >= target.start && c < target.start + Math.max(sel, phase === 'done' ? target.len : 0);
                const isBooked = booked(r, c);
                return <motion.div key={c} className="h-6 flex-1 rounded-[4px]" animate={{ backgroundColor: inSel ? (phase === 'done' ? '#7c6cff' : '#a99fff') : isBooked ? 'rgba(255,93,115,.5)' : 'rgba(62,230,176,.2)', scale: inSel ? 1.08 : 1 }} transition={{ duration: 0.25 }} />;
              })}
            </div>
          </div>
        ))}
      </div>
      <AnimatePresence>
        {phase === 'done' && (
          <motion.div initial={{ opacity: 0, y: 16, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="absolute -bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-xl border border-white/10 bg-ink-800 px-4 py-2.5 text-sm shadow-card">
            <CheckCircle2 className="h-4 w-4 text-free" />Design Room E3 is yours · 2h
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
