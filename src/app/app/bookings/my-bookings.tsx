'use client';
import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarPlus, CalendarX2, CheckCircle2, Clock, Dices, Loader2, MapPin, Trash2, TriangleAlert, UserCheck, Users } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useApp, useNow } from '@/components/app-context';
import { useResources } from '@/lib/hooks';
import { callRpc } from '@/lib/rpc';
import { buildIcs, downloadIcs } from '@/lib/ics';
import { useToast } from '@/components/ui/toast';
import { Empty, PageHeader } from '@/components/ui/page-header';
import { dateInTz, fmtDay, fmtDuration, fmtTime, fmtCountdown, parsePgRange, parsePgTs } from '@/lib/time';
import type { Booking, Resource } from '@/lib/types';

type Item = { b: Booking; r: { start: Date; end: Date } };

export function MyBookings() {
  const { tz, profile, settings } = useApp();
  const toast = useToast();
  const now = useNow(1000);
  const { resources } = useResources();
  const [list, setList] = useState<Booking[] | null>(null);
  const [released, setReleased] = useState<Booking[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    const [{ data }, { data: rel }] = await Promise.all([
      sb.from('bookings').select('*').eq('user_id', profile.id).eq('status', 'confirmed').order('created_at', { ascending: false }).limit(100),
      sb.from('bookings').select('*').eq('user_id', profile.id).eq('cancel_reason', 'no_show').order('created_at', { ascending: false }).limit(3),
    ]);
    setList((data as Booking[]) ?? []); setReleased((rel as Booking[]) ?? []);
  }, [profile.id]);
  useEffect(() => { load(); const t = setInterval(load, 45_000); return () => clearInterval(t); }, [load]);

  const items = (list ?? []).map((b) => ({ b, r: parsePgRange(b.during) })).filter((x): x is Item => !!x.r).sort((a, c) => a.r.start.getTime() - c.r.start.getTime());
  const upcoming = items.filter((x) => x.r.end.getTime() > now), past = items.filter((x) => x.r.end.getTime() <= now).reverse();

  async function cancel(id: string) {
    const r = await callRpc('cancel_booking', { p_booking: id });
    if (r.ok) { toast.push('success', 'Booking cancelled — the slot is free again.'); setList((l) => l?.filter((b) => b.id !== id) ?? l); }
    else toast.push('error', r.message);
  }
  async function checkIn(id: string) {
    setBusy(id);
    const r = await callRpc('check_in', { p_booking: id });
    setBusy(null);
    if (r.ok) { toast.push('success', "You're checked in. Enjoy your session!"); setList((l) => l?.map((b) => (b.id === id ? { ...b, checked_in_at: new Date().toISOString() } : b)) ?? l); }
    else toast.push('error', r.message);
  }
  function exportIcs(b: Booking, r: Item['r'], room?: Resource) {
    downloadIcs(`quorum-${b.id.slice(0, 8)}.ics`, buildIcs({ uid: b.id, title: b.title || room?.name || 'Quorum booking', start: r.start, end: r.end, location: room ? `${room.name}, ${room.building}` : undefined,
      description: b.source === 'drop' ? 'Won in a Quorum fair drop.' : 'Booked with Quorum.' }));
  }

  const Card = ({ b, r, dim }: Item & { dim?: boolean }) => {
    const room = resources.find((x) => x.id === b.resource_id);
    const mins = (r.end.getTime() - r.start.getTime()) / 60000;
    const live = r.start.getTime() <= now && r.end.getTime() > now;
    const until = r.start.getTime() - now;
    // Check-in lifecycle
    const needs = !!room?.requires_checkin && settings.no_show_release && !b.checked_in_at && !dim;
    const opensAt = r.start.getTime() - settings.checkin_open_minutes * 60_000;
    const deadline = Math.max(r.start.getTime(), parsePgTs(b.created_at).getTime()) + settings.checkin_grace_minutes * 60_000;
    const windowOpen = needs && now >= opensAt && now < deadline;
    return (
      <motion.li layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: dim ? 0.55 : 1, y: 0 }} exit={{ opacity: 0, x: -40 }} className={`card p-4 ${windowOpen ? 'border-held/40' : ''}`}>
        <div className="flex items-center gap-4">
          <div className="w-14 shrink-0 rounded-xl bg-white/[0.05] py-2 text-center">
            <p className="text-[10px] uppercase tracking-wider text-fog-500">{fmtDay(dateInTz(r.start, tz), { month: 'short' })}</p>
            <p className="text-xl font-semibold leading-none tabular">{fmtDay(dateInTz(r.start, tz), { day: 'numeric' })}</p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-1.5 font-medium"><span className="truncate">{room?.name ?? 'Space'}</span>
              {b.source === 'drop' && <span className="chip !border-held/30 !text-held"><Dices className="h-3 w-3" />won in a drop</span>}
              {b.source === 'squad' && <span className="chip !border-squad/30 !text-squad"><Users className="h-3 w-3" />squad</span>}
              {b.checked_in_at && !dim && <span className="chip !border-free/30 !text-free"><UserCheck className="h-3 w-3" />checked in</span>}
              {live && !needs && <span className="chip !border-free/30 !text-free">happening now</span>}</p>
            <p className="mt-0.5 text-sm text-fog-400 tabular">{fmtDay(dateInTz(r.start, tz), { weekday: 'short' })} · {fmtTime(r.start, tz)} – {fmtTime(r.end, tz)} · {fmtDuration(mins)}</p>
            <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-fog-500"><MapPin className="h-3 w-3" />{room?.building}{b.title ? ` · ${b.title}` : ''}{!dim && until > 0 && until < 6 * 3600_000 && <span className="ml-2 text-signal-soft">starts in {fmtCountdown(until)}</span>}</p>
          </div>
          {!dim && <div className="flex gap-2">
            <button onClick={() => exportIcs(b, r, room)} className="btn-ghost px-3 py-2" aria-label="Add to calendar" title="Add to calendar (.ics)"><CalendarPlus className="h-4 w-4" /></button>
            <button onClick={() => cancel(b.id)} className="btn-danger px-3 py-2" aria-label="Cancel booking"><Trash2 className="h-4 w-4" /></button></div>}
        </div>
        <AnimatePresence initial={false}>
          {windowOpen && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-held/10 px-4 py-3">
                <Clock className="h-4 w-4 shrink-0 text-held" />
                <p className="min-w-0 flex-1 text-sm text-fog-100">{now < r.start.getTime() ? 'Check-in is open.' : <>Claim it in <b className="font-mono tabular text-held">{fmtCountdown(deadline - now)}</b> or it&apos;s released to someone else.</>}</p>
                <button onClick={() => checkIn(b.id)} disabled={busy === b.id} className="btn-primary !py-2">{busy === b.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}Check in</button>
              </div>
            </motion.div>)}
        </AnimatePresence>
        {needs && !windowOpen && now < opensAt && until < 24 * 3600_000 && <p className="mt-3 text-xs text-fog-500">Check-in opens {settings.checkin_open_minutes} min before start; unclaimed slots are released {settings.checkin_grace_minutes} min after.</p>}
      </motion.li>
    );
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="My bookings" subtitle="Everything you have reserved, including slots you won in fair drops." />
      {released.length > 0 && (
        <div role="note" className="mb-6 flex items-start gap-3 rounded-xl border border-held/30 bg-held/10 px-4 py-3 text-sm">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-held" />
          <p className="text-fog-100">We released {released.length === 1 ? 'a booking' : `${released.length} recent bookings`} because nobody checked in ({released.map((b) => resources.find((r) => r.id === b.resource_id)?.name ?? 'a space').join(', ')}). Check in within {settings.checkin_grace_minutes} minutes of the start so classmates can use rooms that would otherwise sit empty.</p>
        </div>)}
      {list === null ? <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-20" />)}</div>
        : items.length === 0 ? <Empty icon={<CalendarX2 className="h-6 w-6" />} title="Nothing booked yet">Head to Explore, drag across a few free cells and your first booking takes about two seconds.</Empty>
        : <>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-fog-500">Upcoming · {upcoming.length}</h2>
          <ul className="space-y-3"><AnimatePresence initial={false}>{upcoming.map((x) => <Card key={x.b.id} {...x} />)}</AnimatePresence></ul>
          {upcoming.length === 0 && <p className="text-sm text-fog-500">No upcoming bookings.</p>}
          {past.length > 0 && <><h2 className="mb-3 mt-10 text-xs font-semibold uppercase tracking-wider text-fog-500">Past</h2>
            <ul className="space-y-3">{past.slice(0, 10).map((x) => <Card key={x.b.id} {...x} dim />)}</ul></>}
        </>}
    </div>
  );
}
