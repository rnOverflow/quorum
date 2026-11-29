'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Dices, Loader2, Plus, Power } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useApp } from '@/components/app-context';
import { useToast } from '@/components/ui/toast';
import { callRpc } from '@/lib/rpc';
import { PageHeader } from '@/components/ui/page-header';
import { addDays, dateInTz, fmtDay, fmtMin, zonedToUtc } from '@/lib/time';
import type { AdminStats, Resource } from '@/lib/types';
import { ChartCard, Columns, DataTable, HBars, HourStrip } from './charts';

const RANGES = [7, 14, 30];
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const hours = (m: number) => `${(m / 60).toFixed(m >= 6000 ? 0 : 1)} h`;

export function AdminConsole() {
  const toast = useToast();
  const [days, setDays] = useState(14);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabaseBrowser().rpc('admin_stats', { p_days: days });
    if (error) toast.push('error', error.message); else setStats(data as AdminStats);
    setLoading(false);
  }, [days, toast]);
  useEffect(() => { load(); }, [load]);

  const daily = useMemo(() => (stats?.daily ?? []).map((d) => ({ key: d.day, label: fmtDay(d.day, { day: 'numeric', month: 'short' }), value: d.bookings, sub: `${hours(d.minutes)} booked` })), [stats]);
  const top = useMemo(() => (stats?.by_resource ?? []).filter((r) => r.minutes > 0).slice(0, 10), [stats]);
  const t = stats?.totals;
  const checkRate = t ? pct(t.checked_in, t.checked_in + t.no_shows) : 0;

  return (
    <div>
      <PageHeader title="Admin console" subtitle="Usage, fairness and space management for your campus." />

      {/* One filter row above everything it scopes */}
      <div className="mb-6 flex flex-wrap items-center gap-2" role="group" aria-label="Date range">
        {RANGES.map((r) => (
          <button key={r} onClick={() => setDays(r)} aria-pressed={days === r} className={`chip transition ${days === r ? '!border-signal/50 !bg-signal/20 text-white' : 'hover:text-white'}`}>Last {r} days</button>))}
        {loading && <Loader2 className="ml-2 h-4 w-4 animate-spin text-fog-500" aria-label="Refreshing" />}
      </div>

      {!stats ? <div className="space-y-4"><div className="skeleton h-32" /><div className="skeleton h-64" /></div> : (
        <div className="viz-fade space-y-6" data-loading={loading ? 'true' : 'false'}>
          <div className="grid gap-4 lg:grid-cols-[1.2fr_2fr]">
            <div className="card flex flex-col justify-center p-6">
              <p className="text-xs text-fog-400">Bookings in the last {stats.days} days</p>
              <p className="mt-1 text-6xl font-semibold leading-none tracking-tight">{t!.confirmed.toLocaleString()}</p>
              <p className="mt-3 text-xs text-fog-400">{t!.active_users.toLocaleString()} students booked · {stats.users.toLocaleString()} registered</p>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[['Check-in rate', `${checkRate}%`, 'of due bookings were claimed'], ['No-shows released', t!.no_shows, 'slots returned to the pool'], ['Won in drops', t!.via_drops, `${stats.drops.entries} total entries`], ['Squad bookings', t!.via_squads, `${stats.squads} squads`]].map(([l, v, s]) => (
                <div key={l as string} className="card p-4"><p className="text-xs text-fog-400">{l}</p><p className="mt-1 text-2xl font-semibold">{v}</p><p className="mt-1 text-[11px] leading-snug text-fog-500">{s}</p></div>))}
            </div>
          </div>

          <ChartCard title="Bookings per day" subtitle="Confirmed bookings by start date" loading={loading}
            table={<DataTable head={['Day', 'Bookings', 'Hours booked']} rows={stats.daily.map((d) => [d.day, d.bookings, (d.minutes / 60).toFixed(1)])} />}>
            <Columns data={daily} unit="bookings" />
          </ChartCard>

          <div className="grid gap-6 lg:grid-cols-2">
            <ChartCard title="When students start sessions" subtitle="Bookings by start hour (campus time)" loading={loading}
              table={<DataTable head={['Hour', 'Bookings']} rows={stats.hourly.map((h) => [fmtMin(h.hour * 60), h.n])} />}>
              <HourStrip data={stats.hourly} />
            </ChartCard>
            <ChartCard title="Most-booked spaces" subtitle="Hours booked, top 10" loading={loading}
              table={<DataTable head={['Space', 'Building', 'Bookings', 'Hours', 'No-shows']} rows={stats.by_resource.map((r) => [r.name, r.building, r.bookings, (r.minutes / 60).toFixed(1), r.no_shows])} />}>
              {top.length === 0 ? <p className="py-10 text-center text-sm text-fog-500">No bookings in this range yet.</p>
                : <HBars data={top.map((r) => ({ key: r.id, label: r.name, value: r.minutes, text: hours(r.minutes), sub: `${r.bookings} bookings · ${r.no_shows} no-shows · ${r.building}`, muted: !r.is_active }))} />}
            </ChartCard>
          </div>

          <Spaces stats={stats} onChanged={load} />
        </div>
      )}
      <DropCreator />
    </div>
  );
}

function Spaces({ stats, onChanged }: { stats: AdminStats; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  async function toggle(id: string, active: boolean) {
    setBusy(id);
    const r = await callRpc('admin_set_resource_active', { p_resource: id, p_active: active });
    setBusy(null);
    if (r.ok) { toast.push('success', active ? 'Space re-opened.' : 'Space closed for booking.'); onChanged(); } else toast.push('error', r.message);
  }
  return (
    <section className="card overflow-hidden">
      <div className="border-b border-white/[0.06] px-5 py-3"><h3 className="text-sm font-semibold">Spaces</h3><p className="text-xs text-fog-400">Close a room for maintenance — it disappears from booking immediately; existing bookings are untouched.</p></div>
      <div className="max-h-96 overflow-auto"><table className="w-full text-left text-sm">
        <thead className="sticky top-0 bg-ink-850 text-[11px] uppercase tracking-wider text-fog-500"><tr>{['Space', 'Building', 'Seats', 'Bookings', 'No-shows', ''].map((h) => <th key={h} className="px-5 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody>{stats.by_resource.map((r) => (
          <tr key={r.id} className="border-t border-white/[0.04]"><td className={`px-5 py-2.5 ${r.is_active ? '' : 'text-fog-500 line-through'}`}>{r.name}</td><td className="px-5 text-fog-400">{r.building}</td><td className="px-5 tabular text-fog-300">{r.capacity}</td>
            <td className="px-5 tabular text-fog-300">{r.bookings}</td><td className="px-5 tabular text-fog-300">{r.no_shows}</td>
            <td className="px-5 text-right"><button onClick={() => toggle(r.id, !r.is_active)} disabled={busy === r.id} className="btn-ghost !px-3 !py-1.5 text-xs">{busy === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}{r.is_active ? 'Close' : 'Re-open'}</button></td></tr>))}</tbody></table></div>
    </section>
  );
}

function DropCreator() {
  const { tz, serverNow, settings } = useApp();
  const toast = useToast();
  const [spaces, setSpaces] = useState<Resource[]>([]);
  const [rid, setRid] = useState('');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => addDays(dateInTz(Date.now(), 'UTC'), 3));
  const [hoursSel, setHoursSel] = useState<number[]>([18, 19, 20]);
  const [opensIn, setOpensIn] = useState(0);
  const [window_, setWindow] = useState(60);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabaseBrowser().from('resources').select('*').eq('is_active', true).order('name').then(({ data }) => { const r = (data as Resource[]) ?? []; setSpaces(r); if (r[0]) setRid(r[0].id); });
    setDate(addDays(dateInTz(serverNow(), tz), 3));
  }, [serverNow, tz]);

  const hourOptions = Array.from({ length: 14 }, (_, i) => i + 8);
  async function create() {
    if (!rid || !title.trim() || hoursSel.length === 0) return toast.push('error', 'Pick a space, a title and at least one hour.');
    setBusy(true);
    const opens = new Date(serverNow() + opensIn * 60_000), closes = new Date(opens.getTime() + window_ * 60_000);
    const slots = [...hoursSel].sort((a, b) => a - b).map((h) => [zonedToUtc(date, h * 60, tz).toISOString(), zonedToUtc(date, h * 60 + 60, tz).toISOString()]);
    const r = await callRpc<{ drop_id: string }>('admin_create_drop', { p_resource: rid, p_title: title.trim(), p_opens: opens.toISOString(), p_closes: closes.toISOString(), p_slots: slots });
    setBusy(false);
    if (r.ok) { toast.push('success', `Drop scheduled with ${slots.length} slot${slots.length === 1 ? '' : 's'}.`); setTitle(''); } else toast.push('error', r.message);
  }
  return (
    <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card mt-6 p-5">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><Dices className="h-4 w-4 text-signal-soft" />Schedule a fair drop</h3>
      <p className="mt-1 text-xs text-fog-400">Release scarce slots by lottery. Chosen hours are held (nobody can book them directly) until the drop resolves.</p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div><label className="label" htmlFor="dsp">Space</label><select id="dsp" className="input" value={rid} onChange={(e) => setRid(e.target.value)}>{spaces.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.building}</option>)}</select></div>
        <div><label className="label" htmlFor="dti">Title</label><input id="dti" className="input" maxLength={80} placeholder="Finals-week prime time" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div><label className="label" htmlFor="dda">Slot date ({settings.timezone})</label><input id="dda" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label" htmlFor="dop">Opens</label><select id="dop" className="input" value={opensIn} onChange={(e) => setOpensIn(+e.target.value)}>{[[0, 'now'], [5, 'in 5 min'], [60, 'in 1 hour'], [1440, 'tomorrow']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <div><label className="label" htmlFor="dwi">Stays open</label><select id="dwi" className="input" value={window_} onChange={(e) => setWindow(+e.target.value)}>{[[5, '5 min'], [60, '1 hour'], [360, '6 hours'], [1440, '24 hours']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        </div>
      </div>
      <p className="label mt-4">One-hour slots to release</p>
      <div className="flex flex-wrap gap-2">{hourOptions.map((h) => { const on = hoursSel.includes(h); return (
        <button key={h} type="button" aria-pressed={on} onClick={() => setHoursSel(on ? hoursSel.filter((x) => x !== h) : [...hoursSel, h])} className={`chip transition ${on ? '!border-signal/60 !bg-signal/20 text-white' : 'hover:text-white'}`}>{fmtMin(h * 60)}</button>); })}</div>
      <button className="btn-primary mt-5" onClick={create} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Schedule drop</button>
    </motion.section>
  );
}
