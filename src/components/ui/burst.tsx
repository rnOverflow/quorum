'use client';
import { motion } from 'motion/react';

/** One-shot celebratory particle burst. Mount it to play it; unmount to reset. */
export function Burst({ colors = ['#7c6cff', '#3ee6b0', '#ffb84d', '#38bdf8', '#ff5d73'] }: { colors?: string[] }) {
  const n = 22;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-visible" aria-hidden>
      {Array.from({ length: n }).map((_, i) => {
        const a = (i / n) * Math.PI * 2, d = 70 + ((i * 37) % 60);
        return <motion.span key={i} className="absolute left-1/2 top-1/2 h-2 w-2 rounded-sm" style={{ background: colors[i % colors.length] }}
          initial={{ x: 0, y: 0, opacity: 1, scale: 1, rotate: 0 }}
          animate={{ x: Math.cos(a) * d, y: Math.sin(a) * d + 30, opacity: 0, scale: 0.4, rotate: 240 }}
          transition={{ duration: 0.9 + (i % 5) * 0.08, ease: [0.2, 0.7, 0.3, 1] }} />;
      })}
    </div>
  );
}
