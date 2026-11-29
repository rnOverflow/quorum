'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Radio, Users2, WifiOff } from 'lucide-react';
import { useApp, useNow } from '@/components/app-context';
import { useAvailability, useResources } from '@/lib/hooks';
import { addDays, dateInTz, fmtDay, fmtDuration, hhmmToMin, zonedToUtc } from '@/lib/time';
import { callRpc } from '@/lib/rpc';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/components/ui/page-header';
import { KIND_LABEL, type ResourceKind } from '@/lib/types';
import { AvailabilityGrid, SLOT, type Selection } from './availability-grid';
import { BookingBar } from './booking-bar';

export function Explore() {
  const { settings, tz, serverNow } = useApp();
  const toast = useToast();
  const now = useNow(30_000);
  const today = dateInTz(now, tz);
  const [date, setDate] = useState(today);
  const [kind, setKind] = useState<ResourceKind | 'all'>('all');
  const [minCap, setMinCap] = useState(1);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const { resources, loading: loadingRes } = useResources();
  const { rows, loading, live, refetch, setRows } = useAvailability(date);
  const dayStart = hhmmToMin(settings.day_start), dayEnd = hhmmToMin(settings.day_end);

  useEffect(() => { setSelection(null); }, [date]);
  // Cheap, idempotent, globally throttled server-side: settles closed drops and releases no-shows.
  useEffect(() => { void callRpc('housekeeping'); }, []);
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && setSelection(null); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);

  const days = useMemo(() => Array.from({ length: settings.horizon_days + 1 }, (_, i) => addDays(today, i)), [today, settings.horizon_days]);
  const visible = useMemo(() => resources.filter((r) => (kind === 'all' || r.kind === kind) && r.capacity >= minCap), [resources, kind, minCap]);
  const kinds = useMemo(() => [...new Set(resources.map((r) => r.kind))], [resources]);

  const mine = useMemo(() => rows.filter((r) => r.kind === 'mine'), [rows]);
  const usedMin = mine.reduce((a, r) => a + (Date.parse(r.end_ts) - Date.parse(r.start_ts)) / 60000, 0);
  const limit = settings.daily_limit_minutes;

  // "Free right now" headline — only meaningful for today.
  const freeNow = useMemo(() => {
    if (date !== today) return null;
    const busyIds = new Set(rows.filter((r) => Date.parse(r.start_ts) <= now && Date.parse(r.end_ts) > now).map((r) => r.resource_id));
    return resources.filter((r) => !busyIds.has(r.id)).length;
  }, [rows, resources, date, today, now]);

  const res = selection ? resources.find((r) => r.id === selection.resourceId) ?? null : null;
  const startMin = selection ? dayStart + Math.min(selection.a, selection.b) * SLOT : 0;
  const endMin = selection ? dayStart + (Math.max(selection.a, selection.b) + 1) * SLOT : 0;

  const changeCells = useCallback((delta: number) => {
    setSelection((s) => {
      if (!s) return s;
      const r = resources.find((x) => x.id === s.resourceId); if (!r) return s;
      const step = r.slot_minutes / SLOT;
      const lo = Math.min(s.a, s.b), hi = Math.max(s.a, s.b);
      const nb = hi + delta * step;
      if (nb < lo) return s;
      if (delta > 0) {
        const close = hhmmToMin(r.close_time.slice(0, 5));
        for (let c = hi + 1; c <= nb; c++) {            // every 30-min cell the step adds must be free
          const startAbs = dayStart + c * SLOT, sTs = zonedToUtc(date, startAbs, tz).getTime();
          const blocked = rows.some((x) => x.resource_id === r.id && Date.parse(x.start_ts) < sTs + SLOT * 60000 && Date.parse(x.end_ts) > sTs);
          if (blocked || startAbs + SLOT > close) return s;
        }
        if ((nb - lo + 1) * SLOT > r.max_booking_minutes) return s;
      }
      return { ...s, a: lo, b: nb };
    });
  }, [resources, rows, date, tz, dayStart]);

  const book = useCallback(async (title: string) => {
    if (!selection || !res) return;
    setBusy(true);
    const start = zonedToUtc(date, startMin, tz), end = zonedToUtc(date, endMin, tz);
    const r = await callRpc<{ booking_id: string }>('book_resource', { p_resource: res.id, p_start: start.toISOString(), p_end: end.toISOString(), p_title: title || null });
    setBusy(false);
    if (r.ok) {
      toast.push('success', `${res.name} is yours · ${fmtDuration(endMin - startMin)}`);
      setRows((prev) => [...prev, { resource_id: res.id, start_ts: start.toISOString(), end_ts: end.toISOString(), kind: 'mine', booking_id: r.booking_id, title: title || null }]);
      setSelection(null); refetch();
    } else {
      toast.push('error', r.message);
      if (r.code === 'SLOT_TAKEN' || r.code === 'HELD_FOR_DROP') { setFlash(res.id); setTimeout(() => setFlash(null), 1000); setSelection(null); }
      refetch();
    }
  }, [selection, res, date, startMin, endMin, tz, toast, refetch, setRows]);

  const minuteNow = Math.floor(serverNow() / 60000) * 60000;

  return (
    <div>
      <PageHeader title="Explore spaces" subtitle="Drag across free cells to pick a time. Everything updates live — if someone beats you to it, you'll see it instantly.">
        <div className="flex items-center gap-3">
          <span className={`chip ${live ? 'text-free' : 'text-fog-400'}`} title={live ? 'Receiving live updates' : 'Reconnecting — falling back to polling'}>
            {live ? <Radio className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}{live ? 'Live' : 'Syncing'}
          </span>
          {freeNow !== null && <span className="chip"><Users2 className="h-3.5 w-3.5" /><b className="text-fog-100">{freeNow}</b> of {resources.length} free now</span>}
        </div>
      </PageHeader>

      <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
        {days.map((d) => {
          const on = d === date;
          return (
            <button key={d} onClick={() => setDate(d)} className={`relative shrink-0 rounded-xl border px-3.5 py-2 text-left transition ${on ? 'border-signal/50 text-white' : 'border-white/[0.07] text-fog-400 hover:text-fog-100'}`}>
              {on && <motion.span layoutId="day-pill" className="absolute inset-0 rounded-xl bg-signal/20" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
              <span className="relative block text-[10px] uppercase tracking-wider">{d === today ? 'Today' : fmtDay(d, { weekday: 'short' })}</span>
              <span className="relative block text-sm font-semibold tabular">{fmtDay(d, { day: 'numeric', month: 'short' })}</span>
            </button>
          );
        })}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(['all', ...kinds] as const).map((k) => (
          <button key={k} onClick={() => setKind(k)} className={`chip transition ${kind === k ? '!border-signal/50 !bg-signal/20 text-white' : 'hover:text-white'}`}>{k === 'all' ? 'All spaces' : KIND_LABEL[k]}</button>
        ))}
        <label className="chip ml-auto gap-2"><span>Seats ≥</span>
          <select value={minCap} onChange={(e) => setMinCap(+e.target.value)} className="bg-transparent text-fog-100 outline-none" aria-label="Minimum capacity">
            {[1, 2, 4, 6, 8, 12].map((c) => <option key={c} value={c} className="bg-ink-800">{c}</option>)}
          </select>
        </label>
        <div className="flex w-full items-center gap-3 sm:w-auto" title="Your bookings today count toward a daily fairness quota">
          <div className="h-1.5 w-28 overflow-hidden rounded-full bg-white/10"><motion.div className="h-full rounded-full bg-gradient-to-r from-signal to-free" animate={{ width: `${Math.min(100, (usedMin / limit) * 100)}%` }} /></div>
          <span className="text-xs text-fog-400 tabular">{fmtDuration(Math.round(usedMin))} / {fmtDuration(limit)} booked</span>
        </div>
      </div>

      {loading || loadingRes ? (
        <div className="card space-y-2 p-4">{Array.from({ length: 9 }).map((_, i) => <div key={i} className="skeleton h-10" />)}</div>
      ) : visible.length === 0 ? (
        <div className="card p-12 text-center text-sm text-fog-400">No spaces match those filters.</div>
      ) : (
        <AvailabilityGrid resources={visible} rows={rows} date={date} tz={tz} dayStart={dayStart} dayEnd={dayEnd} nowMs={minuteNow}
          selection={selection} onSelect={setSelection} flash={flash} />
      )}

      <Legend />
      <BookingBar resource={res} date={date} startMin={startMin} endMin={endMin} maxCells={res ? res.max_booking_minutes / SLOT : 0}
        canExtend busy={busy} onChangeCells={changeCells} onCancel={() => setSelection(null)} onBook={book} />
    </div>
  );
}

function Legend() {
  const items = [['bg-free/40', 'Free'], ['bg-booked/55', 'Booked'], ['bg-mine', 'Yours'], ['bg-squad/70', 'Squad'], ['bg-held/50', 'Held for a fair drop']];
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-fog-400">
      {items.map(([c, l]) => <span key={l} className="flex items-center gap-2"><span className={`h-3 w-3 rounded ${c}`} />{l}</span>)}
      <span className="ml-auto hidden md:block"><span className="kbd">drag</span> to select · <span className="kbd">esc</span> to clear</span>
    </div>
  );
}
