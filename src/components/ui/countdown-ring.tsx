'use client';
import { motion } from 'motion/react';

/** Circular progress with a big centre label. progress ∈ [0,1]. */
export function CountdownRing({ progress, label, sub, size = 168, tone = '#7c6cff' }: { progress: number; label: string; sub?: string; size?: number; tone?: string }) {
  const r = (size - 14) / 2, c = 2 * Math.PI * r;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,.07)" strokeWidth="7" fill="none" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={tone} strokeWidth="7" fill="none" strokeLinecap="round" strokeDasharray={c}
          animate={{ strokeDashoffset: c * (1 - Math.min(1, Math.max(0, progress))) }} transition={{ type: 'tween', ease: 'linear', duration: 0.3 }} style={{ filter: `drop-shadow(0 0 8px ${tone}88)` }} />
      </svg>
      <div className="absolute text-center"><p className="font-mono text-3xl font-semibold tabular">{label}</p>{sub && <p className="mt-0.5 text-[11px] uppercase tracking-wider text-fog-500">{sub}</p>}</div>
    </div>
  );
}
