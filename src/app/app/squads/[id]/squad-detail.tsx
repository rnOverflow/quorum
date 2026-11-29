'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Check, CalendarCheck, Copy, DoorOpen, Loader2, LogOut, Search, Sparkles, Users } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useApp } from '@/components/app-context';
import { callRpc } from '@/lib/rpc';
import { useToast } from '@/components/ui/toast';
import { Burst } from '@/components/ui/burst';
import { addDays, dateInTz, fmtDay, fmtDuration, fmtMin, fmtTime, hhmmToMin, minutesInTz, zonedToUtc, parsePgRange } from '@/lib/time';
import type { Squad, Window } from '@/lib/types';

type Member = { user_id: string; profiles: { handle: string; display_name: string } | null };
type Room = { id: string; name: string; building: string; floor: number; capacity: number; amenities: string[]; kind: string };
type Picked = { day: string; winStartMin: number; winEndMin: number; start: number; dur: number };
type SquadBooking = { id: string; resource_id: string; during: string; title: string | null; resources: { name: string; building: string } | null };

export function SquadDetail({ id }: { id: string }) {
  const { settings, tz, serverNow, profile } = useApp();
  const router = useRouter();
  const toast = useToast();
  const s0 = hhmmToMin(settings.day_start), s1 = hhmmToMin(settings.day_end);

  const [squad, setSquad] = useState<Squad | null | undefined>(undefined);
  const [members, setMembers] = useState<Member[]>([]);
  const [upcoming, setUpcoming] = useState<SquadBooking[]>([]);
  const [days, setDays] = useState(7);
  const [minDur, setMinDur] = useState(60);
  const [windows, setWindows] = useState<Window[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [title, setTitle] = useState('');
  const [booking, setBooking] = useState<string | null>(null);
  const [burst, setBurst] = useState(0);
  const [copied, setCopied] = useState(false);

  const loadBase = useCallback(async () => {
    const sb = supabaseBrowser();
    const [{ data: sq }, { data: mem }, { data: bk }] = await Promise.all([
      sb.from('squads').select('*').eq('id', id).maybeSingle(),
      sb.from('squad_members').select('user_id, profiles(handle, display_name)').eq('squad_id', id),
      sb.from('bookings').select('id, resource_id, during, title, resources(name, building)').eq('squad_id', id).eq('status', 'confirmed').order('created_at', { ascending: false }).limit(20),
    ]);
    setSquad((sq as Squad) ?? null);
    setMembers((mem as unknown as Member[]) ?? []);
    setUpcoming((bk as unknown as SquadBooking[]) ?? []);
  }, [id]);
  useEffect(() => { loadBase(); }, [loadBase]);

  const search = useCallback(async () => {
    setSearching(true); setPicked(null); setRooms(null);
    const today = dateInTz(serverNow(), tz);
    const { data, error } = await supabaseBrowser().rpc('find_squad_windows', { p_squad: id, p_from: today, p_to: addDays(today, days - 1), p_min_minutes: minDur });
    setSearching(false);
    if (error) { toast.push('error', error.message); setWindows([]); return; }
    setWindows((data as Window[]) ?? []);
  }, [id, days, minDur, serverNow, tz, toast]);
  const squadId = squad?.id;
  useEffect(() => { if (squadId) void search(); }, [squadId, search]);

  const byDay = useMemo(() => {
    const m = new Map<string, Window[]>();
    (windows ?? []).forEach((w) => m.set(w.day, [...(m.get(w.day) ?? []), w]));
    return m;
  }, [windows]);
  const dayList = useMemo(() => Array.from({ length: days }, (_, i) => addDays(dateInTz(serverNow(), tz), i)), [days, serverNow, tz]);

  function pick(w: Window) {
    const a = minutesInTz(new Date(w.win_start), tz), b = minutesInTz(new Date(w.win_end), tz) || 24 * 60;
    const start = Math.ceil(a / 30) * 30, len = Math.min(Math.max(minDur, 60), 120, Math.floor((b - start) / 30) * 30) || Math.min(minDur, b - start);
    setPicked({ day: w.day, winStartMin: a, winEndMin: b, start, dur: Math.max(30, len) });
  }

  // Look up rooms whenever the chosen slot changes.
  useEffect(() => {
    if (!picked) return;
    let cancelled = false; setRooms(null);
    const t = setTimeout(async () => {
      const { data, error } = await supabaseBrowser().rpc('suggest_rooms', {
        p_squad: id, p_start: zonedToUtc(picked.day, picked.start, tz).toISOString(), p_end: zonedToUtc(picked.day, picked.start + picked.dur, tz).toISOString(),
      });
      if (!cancelled) setRooms(error ? [] : (data as Room[]));
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [picked, id, tz]);

  async function bookRoom(room: Room) {
    if (!picked) return;
    setBooking(room.id);
    const r = await callRpc('book_resource', {
      p_resource: room.id, p_start: zonedToUtc(picked.day, picked.start, tz).toISOString(), p_end: zonedToUtc(picked.day, picked.start + picked.dur, tz).toISOString(),
      p_title: title || squad?.name || null, p_squad: id,
    });
    setBooking(null);
    if (r.ok) { setBurst((b) => b + 1); toast.push('success', `Booked ${room.name} for the whole squad 🎉`); setPicked(null); setTitle(''); loadBase(); search(); }
    else { toast.push('error', r.message); if (r.code === 'SLOT_TAKEN') setRooms((x) => x?.filter((y) => y.id !== room.id) ?? x); }
  }

  async function leave() {
    if (!confirm('Leave this squad?')) return;
    const r = await callRpc('leave_squad', { p_squad: id });
    if (r.ok) { router.replace('/app/squads'); router.refresh(); } else toast.push('error', r.message);
  }
  async function copy() { try { await navigator.clipboard.writeText(squad!.invite_code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { toast.push('info', `Code: ${squad!.invite_code}`); } }

  if (squad === undefined) return <div className="space-y-4"><div className="skeleton h-24" /><div className="skeleton h-96" /></div>;
  if (squad === null) return <div className="card p-12 text-center"><p className="font-medium">Squad not found</p><Link href="/app/squads" className="btn-ghost mt-4">Back to squads</Link></div>;

  const totalWin = (windows ?? []).length;
  const maxDur = picked ? Math.min(180, picked.winEndMin - picked.start) : 0;

  return (
    <div className="relative">
      {burst > 0 && <div key={burst} className="pointer-events-none fixed left-1/2 top-1/3 z-[95]"><Burst /></div>}
      <Link href="/app/squads" className="mb-4 inline-flex items-center gap-1.5 text-sm text-fog-400 hover:text-white"><ArrowLeft className="h-4 w-4" />All squads</Link>

      <div className="card mb-6 flex flex-wrap items-center gap-4 p-5">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{squad.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <div className="flex -space-x-2">{members.map((m) => <div key={m.user_id} title={m.profiles?.display_name} className="grid h-8 w-8 place-items-center rounded-full border-2 border-ink-850 bg-gradient-to-br from-signal to-signal-deep text-xs font-semibold">{(m.profiles?.display_name ?? '?').slice(0, 1).toUpperCase()}</div>)}</div>
            <span className="text-sm text-fog-400">{members.map((m) => m.user_id === profile.id ? 'You' : m.profiles?.display_name).join(', ')}</span>
          </div>
        </div>
        <button onClick={copy} className="chip font-mono tracking-widest hover:text-white">{copied ? <Check className="h-3 w-3 text-free" /> : <Copy className="h-3 w-3" />}{squad.invite_code}</button>
        <button onClick={leave} className="btn-ghost px-3 py-2 text-fog-400"><LogOut className="h-4 w-4" />Leave</button>
      </div>

      <section className="card p-5">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="h-5 w-5 text-held" />When is everyone free?</h2>
            <p className="mt-1 text-sm text-fog-400">Computed from all {members.length} timetables and bookings. Nobody&apos;s individual schedule is revealed.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={minDur} onChange={(e) => setMinDur(+e.target.value)} className="input !w-auto" aria-label="Minimum length">{[30, 60, 90, 120, 180].map((m) => <option key={m} value={m}>≥ {fmtDuration(m)}</option>)}</select>
            <select value={days} onChange={(e) => setDays(+e.target.value)} className="input !w-auto" aria-label="Look ahead">{[3, 7, 10, 14].map((d) => <option key={d} value={d}>Next {d} days</option>)}</select>
            <button className="btn-ghost" onClick={search} disabled={searching}>{searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}Refresh</button>
          </div>
        </div>

        {members.length < 2 && <p className="mb-4 rounded-xl border border-held/30 bg-held/10 px-4 py-3 text-sm text-held">You&apos;re the only one here so far. Share the code <b className="font-mono">{squad.invite_code}</b> — and add your classes on the Timetable page for sharper results.</p>}

        <div className="space-y-2">
          {windows === null ? [0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-12" />) : dayList.map((d, di) => {
            const ws = byDay.get(d) ?? [];
            return (
              <motion.div key={d} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: di * 0.03 }} className="flex items-center gap-3">
                <div className="w-20 shrink-0 text-xs"><p className="font-medium">{fmtDay(d, { weekday: 'short' })}</p><p className="text-fog-500">{fmtDay(d, { day: 'numeric', month: 'short' })}</p></div>
                <div className="relative h-11 flex-1 overflow-hidden rounded-xl border border-white/[0.06] bg-ink-900">
                  {Array.from({ length: Math.floor((s1 - s0) / 120) }).map((_, i) => <span key={i} className="absolute top-0 h-full border-l border-white/[0.04]" style={{ left: `${(((i + 1) * 120) / (s1 - s0)) * 100}%` }} />)}
                  {ws.map((w) => {
                    const a = Math.max(s0, minutesInTz(new Date(w.win_start), tz)), b = Math.min(s1, minutesInTz(new Date(w.win_end), tz) || s1);
                    const on = picked?.day === w.day && picked.winStartMin === minutesInTz(new Date(w.win_start), tz);
                    return (
                      <motion.button key={w.win_start} onClick={() => pick(w)} whileHover={{ scaleY: 1.06 }} whileTap={{ scale: 0.98 }}
                        initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} style={{ left: `${((a - s0) / (s1 - s0)) * 100}%`, width: `${((b - a) / (s1 - s0)) * 100}%`, originX: 0 }}
                        className={`absolute inset-y-1 overflow-hidden rounded-lg px-2 text-left text-[11px] font-medium transition-colors ${on ? 'bg-signal text-white shadow-glow' : 'bg-free/25 text-free hover:bg-free/40'}`}
                        title={`${fmtTime(w.win_start, tz)} – ${fmtTime(w.win_end, tz)}`}>
                        <span className="block truncate leading-9">{fmtTime(w.win_start, tz)} – {fmtTime(w.win_end, tz)}</span>
                      </motion.button>
                    );
                  })}
                  {ws.length === 0 && <span className="absolute inset-0 grid place-items-center text-[11px] text-fog-500">no shared free time</span>}
                </div>
              </motion.div>
            );
          })}
        </div>
        <div className="mt-3 flex justify-between px-[92px] text-[10px] text-fog-500 tabular"><span>{fmtMin(s0)}</span><span>{fmtMin(Math.round((s0 + s1) / 2 / 30) * 30)}</span><span>{fmtMin(s1)}</span></div>
        {windows !== null && totalWin === 0 && <p className="mt-4 text-center text-sm text-fog-400">No window of {fmtDuration(minDur)}+ where everyone is free. Try a shorter minimum or a longer look-ahead.</p>}
      </section>

      <AnimatePresence>
        {picked && (
          <motion.section initial={{ opacity: 0, y: 20, height: 0 }} animate={{ opacity: 1, y: 0, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="card mt-6 overflow-hidden p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-semibold">Pick your slot · <span className="text-signal-soft">{fmtDay(picked.day)}</span></h3>
              <span className="chip tabular">{fmtMin(picked.start)} – {fmtMin(picked.start + picked.dur)} · {fmtDuration(picked.dur)}</span>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div><label className="label" htmlFor="st">Start</label>
                <input id="st" type="range" className="w-full accent-[#7c6cff]" min={Math.ceil(picked.winStartMin / 30) * 30} max={Math.max(Math.ceil(picked.winStartMin / 30) * 30, Math.floor((picked.winEndMin - picked.dur) / 30) * 30)} step={30}
                  value={picked.start} onChange={(e) => setPicked({ ...picked, start: +e.target.value })} /></div>
              <div><span className="label">Length</span><div className="flex flex-wrap gap-2">{[30, 60, 90, 120, 180].filter((d) => d <= picked.winEndMin - Math.ceil(picked.winStartMin / 30) * 30).map((d) => (
                <button key={d} onClick={() => setPicked({ ...picked, dur: d, start: Math.min(picked.start, Math.floor((picked.winEndMin - d) / 30) * 30) })} className={`chip transition ${picked.dur === d ? '!border-signal/60 !bg-signal/20 text-white' : 'hover:text-white'}`}>{fmtDuration(d)}</button>))}</div></div>
            </div>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className="input mt-4" placeholder={`Title (default: ${squad.name})`} aria-label="Booking title" />
            <h4 className="mb-3 mt-6 flex items-center gap-2 text-sm font-semibold text-fog-300"><DoorOpen className="h-4 w-4" />Rooms that fit {members.length} {members.length === 1 ? 'person' : 'people'}</h4>
            {rooms === null ? <div className="grid gap-3 sm:grid-cols-2">{[0, 1].map((i) => <div key={i} className="skeleton h-20" />)}</div>
              : rooms.length === 0 ? <p className="rounded-xl bg-white/[0.03] p-4 text-sm text-fog-400">No room is free for all of {fmtMin(picked.start)}–{fmtMin(picked.start + picked.dur)}. Try a different time or length{maxDur < picked.dur ? ' (this window is shorter than your selection)' : ''}.</p>
              : <div className="grid gap-3 sm:grid-cols-2">{rooms.map((r, i) => (
                <motion.div key={r.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{r.name}{i === 0 && <span className="chip ml-2 !border-free/30 !py-0 !text-free">best fit</span>}</p>
                    <p className="flex items-center gap-2 truncate text-xs text-fog-500"><Users className="h-3 w-3" />{r.capacity} · {r.building} · {r.amenities.slice(0, 2).join(', ')}</p></div>
                  <button className="btn-primary px-3.5 py-2" disabled={booking !== null} onClick={() => bookRoom(r)}>{booking === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarCheck className="h-4 w-4" />}Book</button>
                </motion.div>))}</div>}
          </motion.section>
        )}
      </AnimatePresence>

      {upcoming.length > 0 && (
        <section className="mt-6"><h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-fog-500">Squad bookings</h3>
          <ul className="grid gap-3 md:grid-cols-2">{upcoming.map((b) => { const r = parsePgRange(b.during); if (!r) return null; return (
            <li key={b.id} className="card flex items-center gap-3 p-4"><CalendarCheck className="h-5 w-5 text-squad" />
              <div className="min-w-0"><p className="truncate text-sm font-medium">{b.resources?.name} · {b.title ?? squad.name}</p>
                <p className="text-xs text-fog-400 tabular">{fmtDay(dateInTz(r.start, tz))} · {fmtTime(r.start, tz)} – {fmtTime(r.end, tz)}</p></div></li>); })}</ul></section>
      )}
    </div>
  );
}
