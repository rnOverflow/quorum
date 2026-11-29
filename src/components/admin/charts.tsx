'use client';
import { useState, type ReactNode } from 'react';

/* Shared by every chart here. Rules from the dataviz method: one hue per chart, thin marks (≤24px),
   4px rounded data-end square at the baseline, hairline recessive grid, selective direct labels,
   per-mark hover + keyboard-focus tooltips, and a table view so no value is gated behind hover. */

export const niceMax = (v: number) => {
  if (v <= 0) return 4;
  const pow = Math.pow(10, Math.floor(Math.log10(v))), f = v / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
};

type Tip = { x: number; y: number; title: string; value: string; sub?: string } | null;

function Tooltip({ tip }: { tip: Tip }) {
  if (!tip) return null;
  return (
    <div role="status" className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full rounded-lg border border-white/10 bg-ink-800/95 px-3 py-2 text-xs shadow-card backdrop-blur" style={{ left: tip.x, top: tip.y - 8 }}>
      <p className="text-fog-400">{tip.title}</p>
      <p className="mt-0.5 flex items-center gap-2 text-sm font-semibold text-fog-100"><span className="inline-block h-0.5 w-3 rounded" style={{ background: 'var(--viz-series)' }} />{tip.value}</p>
      {tip.sub && <p className="mt-0.5 text-fog-400">{tip.sub}</p>}
    </div>
  );
}

export function ChartCard({ title, subtitle, table, loading, children }: { title: string; subtitle?: string; table: ReactNode; loading?: boolean; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className="viz card p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div><h3 className="text-sm font-semibold">{title}</h3>{subtitle && <p className="mt-0.5 text-xs text-fog-400">{subtitle}</p>}</div>
        <button onClick={() => setAsTable(!asTable)} aria-pressed={asTable} className="chip transition hover:text-white">{asTable ? 'Chart view' : 'Table view'}</button>
      </div>
      <div className="viz-fade" data-loading={loading ? 'true' : 'false'}>{asTable ? <div className="max-h-72 overflow-auto">{table}</div> : children}</div>
    </section>
  );
}

export function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-left text-xs">
      <thead className="sticky top-0 bg-ink-850 text-fog-400"><tr>{head.map((h) => <th key={h} className="py-1.5 pr-4 font-medium">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-white/[0.05]">{r.map((c, j) => <td key={j} className={`py-1.5 pr-4 ${j === 0 ? 'text-fog-300' : 'tabular text-fog-100'}`}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** Column chart, one series. Value label only on the extreme (selective); everything else via tooltip / table. */
export function Columns({ data, unit, height = 200 }: { data: { key: string; label: string; value: number; sub?: string }[]; unit: string; height?: number }) {
  const [tip, setTip] = useState<Tip>(null);
  const W = 640, padL = 34, padB = 22, padT = 18, H = height;
  const max = niceMax(Math.max(...data.map((d) => d.value), 0)), n = Math.max(1, data.length);
  const band = (W - padL) / n, bw = Math.min(24, band * 0.6), ih = H - padB - padT;
  const y = (v: number) => padT + ih - (v / max) * ih;
  const best = data.reduce((a, d, i) => (d.value > (data[a]?.value ?? -1) ? i : a), 0);
  const ticks = [0, max / 2, max];
  const every = Math.ceil(n / 7);
  return (
    <div className="relative" onPointerLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${unit} per day`}>
        {ticks.map((t) => <g key={t}><line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--viz-axis)' : 'var(--viz-grid)'} strokeWidth="1" /><text x={padL - 8} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="var(--viz-text-2)">{Number.isInteger(t) ? t : t.toFixed(1)}</text></g>)}
        {data.map((d, i) => {
          const cx = padL + band * i + band / 2, top = y(d.value), h = padT + ih - top, r = Math.min(4, h / 2, bw / 2);
          const hot = tip?.title === d.label;
          return (
            <g key={d.key}>
              {d.value > 0 && <path d={`M${cx - bw / 2},${padT + ih} V${top + r} Q${cx - bw / 2},${top} ${cx - bw / 2 + r},${top} H${cx + bw / 2 - r} Q${cx + bw / 2},${top} ${cx + bw / 2},${top + r} V${padT + ih} Z`} fill="var(--viz-series)" opacity={tip && !hot ? 0.55 : 1} />}
              {i === best && d.value > 0 && <text x={cx} y={top - 6} textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--viz-text)">{d.value}</text>}
              {i % every === 0 && <text x={cx} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--viz-text-2)">{d.label}</text>}
              <rect x={padL + band * i} y={padT} width={band} height={ih + 4} fill="transparent" tabIndex={0} aria-label={`${d.label}: ${d.value} ${unit}`} style={{ outline: 'none' }}
                onPointerMove={(e) => { const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect(); setTip({ x: ((cx / W) * box.width), y: (top / H) * box.height, title: d.label, value: `${d.value} ${unit}`, sub: d.sub }); }}
                onFocus={(e) => { const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect(); setTip({ x: ((cx / W) * box.width), y: (top / H) * box.height, title: d.label, value: `${d.value} ${unit}`, sub: d.sub }); }} onBlur={() => setTip(null)} />
            </g>
          );
        })}
      </svg>
      <Tooltip tip={tip} />
    </div>
  );
}

/** 24-cell strip, one hue, intensity = magnitude (sequential). Lowest step recedes toward the surface. */
export function HourStrip({ data }: { data: { hour: number; n: number }[] }) {
  const [tip, setTip] = useState<Tip>(null);
  const max = Math.max(...data.map((d) => d.n), 1);
  const hr = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h >= 12 ? 'pm' : 'am'}`;
  return (
    <div className="relative" onPointerLeave={() => setTip(null)}>
      <div className="grid grid-cols-12 gap-[2px] sm:grid-cols-[repeat(24,minmax(0,1fr))]" role="list">
        {data.map((d) => {
          const pct = d.n === 0 ? 0 : 14 + (d.n / max) * 86;
          return (
            <div key={d.hour} role="listitem" tabIndex={0} aria-label={`${hr(d.hour)}: ${d.n} bookings start`}
              className="h-12 rounded-[4px] outline-none ring-white/60 transition hover:ring-1 focus-visible:ring-2"
              style={{ background: `color-mix(in oklab, var(--viz-series) ${pct}%, var(--viz-surface))`, border: d.n === 0 ? '1px solid var(--viz-grid)' : 'none' }}
              onPointerMove={(e) => { const p = e.currentTarget.parentElement!.getBoundingClientRect(), r = e.currentTarget.getBoundingClientRect(); setTip({ x: r.left - p.left + r.width / 2, y: r.top - p.top, title: `${hr(d.hour)} – ${hr((d.hour + 1) % 24)}`, value: `${d.n} bookings start` }); }}
              onFocus={(e) => { const p = e.currentTarget.parentElement!.getBoundingClientRect(), r = e.currentTarget.getBoundingClientRect(); setTip({ x: r.left - p.left + r.width / 2, y: r.top - p.top, title: `${hr(d.hour)} – ${hr((d.hour + 1) % 24)}`, value: `${d.n} bookings start` }); }} onBlur={() => setTip(null)} />
          );
        })}
      </div>
      <div className="mt-2 hidden justify-between text-[10px] text-fog-400 sm:flex">{[0, 6, 12, 18].map((h) => <span key={h}>{hr(h)}</span>)}<span>11pm</span></div>
      <div className="mt-3 flex items-center gap-2 text-[10px] text-fog-400">fewer<span className="h-2 w-24 rounded-full" style={{ background: 'linear-gradient(90deg, color-mix(in oklab, var(--viz-series) 14%, var(--viz-surface)), var(--viz-series))' }} />more</div>
      <Tooltip tip={tip} />
    </div>
  );
}

/** Horizontal bars: thin (16px), value at the tip, names in the text ink (never the series color). */
export function HBars({ data }: { data: { key: string; label: string; value: number; text: string; sub?: string; muted?: boolean }[] }) {
  const [tip, setTip] = useState<Tip>(null);
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="relative space-y-1.5" onPointerLeave={() => setTip(null)}>
      {data.map((d) => (
        <div key={d.key} tabIndex={0} aria-label={`${d.label}: ${d.text}`} className="group flex items-center gap-3 rounded-md py-0.5 outline-none focus-visible:bg-white/5"
          onPointerMove={(e) => { const p = e.currentTarget.parentElement!.getBoundingClientRect(), r = e.currentTarget.getBoundingClientRect(); setTip({ x: Math.min(Math.max(e.clientX - p.left, 80), p.width - 80), y: r.top - p.top, title: d.label, value: d.text, sub: d.sub }); }}
          onFocus={(e) => { const p = e.currentTarget.parentElement!.getBoundingClientRect(), r = e.currentTarget.getBoundingClientRect(); setTip({ x: p.width / 2, y: r.top - p.top, title: d.label, value: d.text, sub: d.sub }); }} onBlur={() => setTip(null)}>
          <span className={`w-36 shrink-0 truncate text-xs ${d.muted ? 'text-fog-500 line-through' : 'text-fog-300'}`}>{d.label}</span>
          <div className="relative h-4 flex-1">
            <div className="h-4 rounded-r-[4px] transition-opacity group-hover:opacity-100" style={{ width: `${Math.max(0.8, (d.value / max) * 100)}%`, background: 'var(--viz-series)', opacity: tip && tip.title !== d.label ? 0.55 : 1 }} />
          </div>
          <span className="w-14 shrink-0 text-right text-xs font-medium tabular text-fog-100">{d.text}</span>
        </div>
      ))}
      <Tooltip tip={tip} />
    </div>
  );
}
