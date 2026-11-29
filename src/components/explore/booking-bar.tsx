'use client';
import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, Minus, Plus, X, CalendarCheck } from 'lucide-react';
import type { Resource } from '@/lib/types';
import { fmtDay, fmtDuration, fmtMin } from '@/lib/time';

type Props = {
  resource: Resource | null; date: string; startMin: number; endMin: number; maxCells: number; canExtend: boolean;
  busy: boolean; onChangeCells: (delta: number) => void; onCancel: () => void; onBook: (title: string) => void;
};

/** Floating confirm bar: appears the moment a range is selected. */
export function BookingBar({ resource, date, startMin, endMin, maxCells, canExtend, busy, onChangeCells, onCancel, onBook }: Props) {
  const [title, setTitle] = useState('');
  const mins = endMin - startMin;
  const step = resource?.slot_minutes ?? 30;
  return (
    <AnimatePresence>
      {resource && (
        <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 32 }}
          className="fixed inset-x-3 bottom-[76px] z-50 mx-auto max-w-3xl md:bottom-6 md:left-72 md:right-8">
          <div className="card flex flex-col gap-3 border-signal/30 p-4 shadow-glow md:flex-row md:items-center">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{resource.name} <span className="font-normal text-fog-500">· {resource.building}</span></p>
              <p className="mt-0.5 text-sm text-fog-300 tabular">{fmtDay(date)} · {fmtMin(startMin)} – {fmtMin(endMin)} <span className="text-signal-soft">({fmtDuration(mins)})</span></p>
            </div>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="What for? (optional)" className="input md:w-52" aria-label="Booking title" />
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-xl border border-white/10 bg-ink-900">
                <button aria-label="Shorter" className="p-2.5 text-fog-300 hover:text-white disabled:opacity-30" disabled={mins <= step || busy} onClick={() => onChangeCells(-1)}><Minus className="h-4 w-4" /></button>
                <span className="w-12 text-center text-xs tabular text-fog-300">{fmtDuration(mins)}</span>
                <button aria-label="Longer" className="p-2.5 text-fog-300 hover:text-white disabled:opacity-30" disabled={!canExtend || mins >= maxCells * 30 || busy} onClick={() => onChangeCells(1)}><Plus className="h-4 w-4" /></button>
              </div>
              <button className="btn-primary flex-1 md:flex-none" disabled={busy} onClick={() => onBook(title)}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarCheck className="h-4 w-4" />} Book
              </button>
              <button aria-label="Cancel selection" className="btn-ghost px-3" onClick={onCancel} disabled={busy}><X className="h-4 w-4" /></button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
