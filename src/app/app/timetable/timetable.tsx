'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { EyeOff, Loader2, Plus, Trash2 } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useApp } from '@/components/app-context';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/components/ui/page-header';
import { Modal } from '@/components/ui/modal';
import { fmtMin, hhmmToMin } from '@/lib/time';
import type { BusyBlock } from '@/lib/types';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const PALETTE = ['#7c6cff', '#38bdf8', '#3ee6b0', '#ffb84d', '#ff5d73', '#c084fc'];
const colorFor = (label: string) => PALETTE[[...label].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];

export function Timetable() {
  const { settings, profile } = useApp();
  const toast = useToast();
  const [blocks, setBlocks] = useState<BusyBlock[] | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ label: '', days: [1, 3] as number[], start: '10:00', end: '11:00' });
  const s0 = hhmmToMin(settings.day_start), s1 = hhmmToMin(settings.day_end);
  const span = s1 - s0;

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().from('busy_blocks').select('*').order('start_min');
    setBlocks((data as BusyBlock[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const byDay = useMemo(() => { const m = new Map<number, BusyBlock[]>(); (blocks ?? []).forEach((b) => m.set(b.weekday, [...(m.get(b.weekday) ?? []), b])); return m; }, [blocks]);

  async function add() {
    const a = hhmmToMin(form.start), b = hhmmToMin(form.end);
    if (!form.label.trim()) return toast.push('error', 'Give it a name, e.g. “Algorithms lecture”.');
    if (b <= a) return toast.push('error', 'End time must be after start.');
    if (!form.days.length) return toast.push('error', 'Pick at least one day.');
    setSaving(true);
    const rows = form.days.map((weekday) => ({ user_id: profile.id, weekday, start_min: a, end_min: b, label: form.label.trim().slice(0, 40) }));
    const { error } = await supabaseBrowser().from('busy_blocks').insert(rows);
    setSaving(false);
    if (error) return toast.push('error', error.message);
    toast.push('success', 'Added to your timetable.'); setOpen(false); load();
  }
  async function remove(id: string) {
    setBlocks((b) => b?.filter((x) => x.id !== id) ?? b);
    const { error } = await supabaseBrowser().from('busy_blocks').delete().eq('id', id);
    if (error) { toast.push('error', error.message); load(); }
  }

  return (
    <div>
      <PageHeader title="Your timetable" subtitle="Add your recurring classes and commitments. Squads use them to find times when everyone is free.">
        <button className="btn-primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Add class</button>
      </PageHeader>
      <p className="mb-4 flex items-center gap-2 text-xs text-fog-400"><EyeOff className="h-3.5 w-3.5 text-signal-soft" />Private by design: squad-mates only ever see the free windows you all share — never your classes.</p>

      {blocks === null ? <div className="skeleton h-96" /> : (
        <div className="card overflow-x-auto p-4">
          <div className="grid min-w-[720px] grid-cols-7 gap-3">
            {ORDER.map((d) => (
              <div key={d}>
                <p className="mb-2 text-center text-xs font-semibold uppercase tracking-wider text-fog-400">{DAYS[d]}</p>
                <div className="relative h-[520px] rounded-xl border border-white/[0.05] bg-ink-900/60">
                  {Array.from({ length: Math.floor(span / 60) }).map((_, i) => (
                    <div key={i} className="absolute inset-x-0 border-t border-white/[0.04]" style={{ top: `${((i * 60) / span) * 100}%` }}>
                      {d === 1 && <span className="absolute -left-0.5 -top-2 hidden rounded bg-ink-900 px-1 font-mono text-[9px] text-fog-500 md:block">{fmtMin(s0 + i * 60)}</span>}
                    </div>
                  ))}
                  <AnimatePresence>
                    {(byDay.get(d) ?? []).map((b) => {
                      const top = Math.max(0, ((b.start_min - s0) / span) * 100), h = Math.min(100 - top, ((b.end_min - b.start_min) / span) * 100);
                      const c = colorFor(b.label);
                      return (
                        <motion.div key={b.id} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
                          className="group absolute inset-x-1 overflow-hidden rounded-lg p-1.5 text-[11px] leading-tight" style={{ top: `${top}%`, height: `${h}%`, background: `${c}26`, border: `1px solid ${c}66` }}>
                          <p className="truncate font-medium" style={{ color: c }}>{b.label}</p>
                          <p className="text-fog-400 tabular">{fmtMin(b.start_min)}–{fmtMin(b.end_min)}</p>
                          <button onClick={() => remove(b.id)} aria-label={`Remove ${b.label}`} className="absolute right-1 top-1 hidden rounded bg-ink-950/80 p-1 text-booked group-hover:block"><Trash2 className="h-3 w-3" /></button>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Add a recurring block">
        <div className="space-y-4">
          <div><label className="label" htmlFor="lbl">Name</label><input id="lbl" className="input" value={form.label} maxLength={40} placeholder="Operating Systems lecture" onChange={(e) => setForm({ ...form, label: e.target.value })} /></div>
          <div><span className="label">Repeats on</span>
            <div className="flex flex-wrap gap-2">{ORDER.map((d) => { const on = form.days.includes(d); return (
              <button key={d} type="button" onClick={() => setForm({ ...form, days: on ? form.days.filter((x) => x !== d) : [...form.days, d] })}
                className={`rounded-lg border px-3 py-1.5 text-sm transition ${on ? 'border-signal/60 bg-signal/20 text-white' : 'border-white/10 text-fog-400 hover:text-white'}`}>{DAYS[d]}</button>); })}</div></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="st">From</label><input id="st" type="time" step={900} className="input" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></div>
            <div><label className="label" htmlFor="en">To</label><input id="en" type="time" step={900} className="input" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></div>
          </div>
          <button className="btn-primary w-full" onClick={add} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Add to timetable</button>
        </div>
      </Modal>
    </div>
  );
}
