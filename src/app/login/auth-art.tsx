'use client';
import { useEffect, useState } from 'react';
import { motion } from 'motion/react';

const ROWS = 7, COLS = 14;
function seeded(i: number) { const x = Math.sin(i * 9301 + 49297) * 233280; return x - Math.floor(x); }

/** Decorative live-looking occupancy grid; deterministic first paint avoids hydration mismatch. */
export function AuthArt() {
  const [tick, setTick] = useState(0);
  useEffect(() => { const i = setInterval(() => setTick((t) => t + 1), 900); return () => clearInterval(i); }, []);
  return (
    <div className="relative hidden overflow-hidden border-l border-white/5 lg:block">
      <div className="grid-bg absolute inset-0" />
      <div className="absolute inset-0 flex items-center justify-center p-12">
        <div className="w-full max-w-xl">
          <div className="mb-4 flex items-center gap-2 text-xs text-fog-400"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-pulseRing rounded-full bg-free" /><span className="relative h-2 w-2 rounded-full bg-free" /></span>Live campus occupancy</div>
          <div className="card p-4">
            <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))` }}>
              {Array.from({ length: ROWS * COLS }).map((_, i) => {
                const base = seeded(i) > 0.55;
                const flip = tick > 0 && Math.floor(seeded(i + tick * 131) * 40) === 0;
                const booked = base !== flip;
                return <motion.div key={i} animate={{ backgroundColor: booked ? 'rgba(255,93,115,.55)' : 'rgba(62,230,176,.28)', scale: flip ? [1, 1.25, 1] : 1 }}
                  transition={{ duration: 0.5 }} className="aspect-square rounded-[5px]" />;
              })}
            </div>
          </div>
          <p className="mt-6 text-lg font-medium tracking-tight">“Four of us found a free hour, got a room, and booked it before the coffee got cold.”</p>
          <p className="mt-1 text-sm text-fog-500">— A very tired CS student, finals week</p>
        </div>
      </div>
    </div>
  );
}
