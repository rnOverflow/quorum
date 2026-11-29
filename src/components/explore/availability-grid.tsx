'use client';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Dices, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { AvailKind, AvailRow, Resource } from '@/lib/types';
import { fmtMin, hhmmToMin, minutesInTz, zonedToUtc } from '@/lib/time';

export const SLOT = 30;
export type CellState = AvailKind | 'free' | 'closed' | 'past';
export type Selection = { resourceId: string; a: number; b: number }; // slot indexes, inclusive

type Props = {
  resources: Resource[]; rows: AvailRow[]; date: string; tz: string; dayStart: number; dayEnd: number;
  nowMs: number; selection: Selection | null; onSelect: (s: Selection | null) => void; flash: string | null;
};

export const cellColor: Record<CellState, string> = {
  free: 'bg-free/[0.16] hover:bg-free/40 cursor-pointer',
  booked: 'bg-booked/55',
  mine: 'bg-mine',
  squad: 'bg-squad/70',
  held: 'bg-held/50 cursor-pointer',
  closed: 'bg-white/[0.02]',
  past: 'bg-white/[0.035]',
};

/** Per-resource array of cell states + the row that explains each cell. */
function buildStates(r: Resource, rows: AvailRow[], date: string, tz: string, dayStart: number, n: number, nowMs: number) {
  const dayStartTs = zonedToUtc(date, 0, tz).getTime();
  const open = hhmmToMin(r.open_time.slice(0, 5)), close = hhmmToMin(r.close_time.slice(0, 5));
  const states: CellState[] = new Array(n);
  const info: (AvailRow | null)[] = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const m = dayStart + i * SLOT;
    states[i] = m < open || m + SLOT > close ? 'closed' : dayStartTs + (m + SLOT) * 60000 <= nowMs ? 'past' : 'free';
  }
  for (const row of rows) {
    const s = Math.floor(((Date.parse(row.start_ts) - dayStartTs) / 60000 - dayStart) / SLOT);
    const e = Math.ceil(((Date.parse(row.end_ts) - dayStartTs) / 60000 - dayStart) / SLOT);
    for (let i = Math.max(0, s); i < Math.min(n, e); i++) { if (states[i] !== 'closed') { states[i] = row.kind; info[i] = row; } }
  }
  return { states, info };
}

const Row = memo(function Row({ r, states, info, dayStart, sel, onDown, onEnter, onUp, flash, tz }: {
  r: Resource; states: CellState[]; info: (AvailRow | null)[]; dayStart: number; sel: Selection | null;
  onDown: (r: Resource, i: number) => void; onEnter: (r: Resource, i: number) => void; onUp: (r: Resource, i: number, touch: boolean) => void; flash: boolean; tz: string;
}) {
  const router = useRouter();
  return (
    <div className="group flex items-stretch border-b border-white/[0.04] last:border-0">
      <div className="sticky left-0 z-10 flex w-[188px] shrink-0 flex-col justify-center gap-0.5 border-r border-white/[0.06] bg-ink-850 px-3 py-2 md:w-[220px]">
        <span className="truncate text-[13px] font-medium">{r.name}</span>
        <span className="flex items-center gap-2 truncate text-[11px] text-fog-500">
          <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" />{r.capacity}</span>
          <span className="truncate">{r.amenities.slice(0, 2).join(' · ')}</span>
        </span>
      </div>
      <motion.div className="flex items-center gap-[3px] px-2 py-2" animate={flash ? { backgroundColor: ['rgba(255,93,115,.25)', 'rgba(255,93,115,0)'] } : {}} transition={{ duration: 0.9 }}>
        {states.map((st, i) => {
          const inSel = sel && sel.resourceId === r.id && i >= Math.min(sel.a, sel.b) && i <= Math.max(sel.a, sel.b);
          const hourMark = (dayStart + i * SLOT) % 60 === 0;
          const row = info[i];
          const label = st === 'free' ? `${fmtMin(dayStart + i * SLOT)} · free`
            : st === 'mine' ? `Your booking${row?.title ? ` — ${row.title}` : ''}`
            : st === 'squad' ? `Squad booking${row?.title ? ` — ${row.title}` : ''}`
            : st === 'held' ? `Held for a fair drop — ${row?.title ?? ''} (tap to enter)`
            : st === 'booked' ? 'Booked' : st === 'closed' ? 'Closed' : 'Past';
          return (
            <div key={i} title={label} aria-label={label} role="gridcell"
              onPointerDown={(e) => { if (e.pointerType !== 'mouse' || e.button !== 0) return; if (st === 'free') onDown(r, i); }}
              onPointerEnter={() => onEnter(r, i)}
              onPointerUp={(e) => { if (st === 'held') router.push('/app/drops'); else onUp(r, i, e.pointerType !== 'mouse' && st === 'free'); }}
              className={`relative h-8 w-[22px] shrink-0 select-none rounded-[5px] transition-colors md:w-6 ${cellColor[st]} ${hourMark ? 'ml-1' : ''} ${inSel ? '!bg-signal ring-2 ring-signal-soft shadow-glow' : ''}`}>
              {st === 'held' && <Dices className="absolute inset-0 m-auto h-3 w-3 text-held" />}
              {st === 'mine' && row && minutesInTz(new Date(row.start_ts), tz) === dayStart + i * SLOT && <span className="absolute inset-y-0 left-0 w-[3px] rounded-l bg-white/70" />}
            </div>
          );
        })}
      </motion.div>
    </div>
  );
});

export function AvailabilityGrid({ resources, rows, date, tz, dayStart, dayEnd, nowMs, selection, onSelect, flash }: Props) {
  const n = Math.max(1, Math.round((dayEnd - dayStart) / SLOT));
  const rowsBy = useMemo(() => {
    const m = new Map<string, AvailRow[]>();
    for (const r of rows) { const a = m.get(r.resource_id); if (a) a.push(r); else m.set(r.resource_id, [r]); }
    return m;
  }, [rows]);
  const built = useMemo(() => {
    const m = new Map<string, ReturnType<typeof buildStates>>();
    // `nowMs` is bucketed to the minute upstream so this stays cheap.
    for (const r of resources) m.set(r.id, buildStates(r, rowsBy.get(r.id) ?? [], date, tz, dayStart, n, nowMs));
    return m;
  }, [resources, rowsBy, date, tz, dayStart, n, nowMs]);

  const drag = useRef<{ rid: string; start: number; end: number } | null>(null);
  const [, force] = useState(0);

  // Clamp a drag so it never crosses a blocked cell and snaps to the room's slot size.
  const clamp = useCallback((r: Resource, from: number, to: number) => {
    const st = built.get(r.id)!.states;
    const step = r.slot_minutes / SLOT;
    const lo = Math.min(from, to), hi = Math.max(from, to);
    const a = from;
    let b = from;
    if (to >= from) { for (let i = from; i <= hi; i++) { if (st[i] === 'free') b = i; else break; } }
    else { for (let i = from; i >= lo; i--) { if (st[i] === 'free') b = i; else break; } }
    let s = Math.min(a, b), e = Math.max(a, b);
    // snap start to the room's slot grid, end to the end of a slot
    const absStart = dayStart + s * SLOT;
    s -= ((absStart % r.slot_minutes) / SLOT);
    e = s + Math.ceil((e - s + 1) / step) * step - 1;
    while (e >= n || st[e] !== 'free') { e -= step; if (e < s) break; }
    while (s < 0 || st[s] !== 'free') { s += step; if (s > e) break; }
    const maxCells = r.max_booking_minutes / SLOT;
    if (e - s + 1 > maxCells) e = s + maxCells - 1;
    return e >= s ? { a: s, b: e } : null;
  }, [built, dayStart, n]);

  const onDown = useCallback((r: Resource, i: number) => { drag.current = { rid: r.id, start: i, end: i }; const c = clamp(r, i, i); onSelect(c ? { resourceId: r.id, ...c } : null); force((x) => x + 1); }, [clamp, onSelect]);
  const onEnter = useCallback((r: Resource, i: number) => {
    const d = drag.current; if (!d || d.rid !== r.id) return;
    d.end = i; const c = clamp(r, d.start, i); if (c) onSelect({ resourceId: r.id, ...c });
  }, [clamp, onSelect]);
  const onUp = useCallback((r: Resource, i: number, touch: boolean) => { drag.current = null; if (touch) { const c = clamp(r, i, i); onSelect(c ? { resourceId: r.id, ...c } : null); } }, [clamp, onSelect]);

  const groups = useMemo(() => {
    const m = new Map<string, Resource[]>();
    for (const r of resources) { const a = m.get(r.building); if (a) a.push(r); else m.set(r.building, [r]); }
    return [...m.entries()];
  }, [resources]);

  const labelW = typeof window !== 'undefined' && window.innerWidth >= 768 ? 220 : 188;
  const cellW = typeof window !== 'undefined' && window.innerWidth >= 768 ? 27 : 25;

  const nowLeft = (() => {
    const dayStartTs = zonedToUtc(date, 0, tz).getTime();
    const mins = (nowMs - dayStartTs) / 60000;
    if (mins < dayStart || mins > dayEnd) return null;
    const idx = (mins - dayStart) / SLOT, k = Math.floor(idx);
    let marks = 0;                                   // 4px extra margin before each full-hour cell
    for (let j = 0; j <= Math.min(k, n - 1); j++) if ((dayStart + j * SLOT) % 60 === 0) marks++;
    return labelW + 8 + idx * cellW + marks * 4;
  })();

  return (
    <div className="card overflow-hidden" onPointerLeave={() => { drag.current = null; }} onPointerUp={() => { drag.current = null; }}>
      <div className="overflow-x-auto" role="grid" aria-label="Space availability">
        <div className="relative min-w-max">
          <div className="sticky top-0 z-20 flex border-b border-white/[0.06] bg-ink-850">
            <div className="sticky left-0 z-10 w-[188px] shrink-0 border-r border-white/[0.06] bg-ink-850 px-3 py-2 text-[11px] uppercase tracking-wider text-fog-500 md:w-[220px]">Space</div>
            <div className="flex items-end gap-[3px] px-2 py-2">
              {Array.from({ length: n }).map((_, i) => {
                const m = dayStart + i * SLOT; const hour = m % 60 === 0;
                return <div key={i} className={`relative h-4 w-[22px] shrink-0 md:w-6 ${hour ? 'ml-1' : ''}`}>{hour && <span className="absolute -left-1 bottom-0 whitespace-nowrap font-mono text-[10px] text-fog-500 tabular">{fmtMin(m)}</span>}</div>;
              })}
            </div>
          </div>
          {nowLeft !== null && (
            <div className="pointer-events-none absolute bottom-0 top-0 z-[5]" style={{ left: nowLeft }}>
              <div className="relative h-full w-px bg-signal-soft/80"><span className="absolute -top-0 left-1/2 -translate-x-1/2 rounded-b bg-signal px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide">now</span></div>
            </div>
          )}
          {groups.map(([building, list]) => (
            <div key={building}>
              <div className="sticky left-0 border-b border-white/[0.04] bg-white/[0.025] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-fog-400">{building}</div>
              {list.map((r) => {
                const b = built.get(r.id)!;
                return <Row key={r.id} r={r} states={b.states} info={b.info} dayStart={dayStart} sel={selection?.resourceId === r.id ? selection : null}
                  onDown={onDown} onEnter={onEnter} onUp={onUp} flash={flash === r.id} tz={tz} />;
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
