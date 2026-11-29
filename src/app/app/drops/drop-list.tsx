'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { ArrowRight, Dices, Loader2, Scale, ShieldCheck, Timer, Zap } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useApp, useNow } from '@/components/app-context';
import { useResources } from '@/lib/hooks';
import { callRpc } from '@/lib/rpc';
import { useToast } from '@/components/ui/toast';
import { Empty, PageHeader } from '@/components/ui/page-header';
import { dateInTz, fmtCountdown, fmtDay, fmtTime, parsePgRange } from '@/lib/time';
import type { Drop, DropSlot } from '@/lib/types';

type Row = Drop & { drop_slots: DropSlot[] };

export function DropList() {
  const { settings, tz } = useApp();
  const router = useRouter();
  const toast = useToast();
  const now = useNow(1000);
  const { resources } = useResources();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [spawning, setSpawning] = useState(false);

  const load = useCallback(async () => {
    await callRpc('housekeeping');
    const { data } = await supabaseBrowser().from('drops').select('*, drop_slots(id, drop_id, during, winner_id)').order('closes_at', { ascending: false }).limit(30);
    setRows((data as unknown as Row[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function spawn() {
    setSpawning(true);
    const r = await callRpc<{ drop_id: string }>('demo_spawn_drop', { p_closes_in_seconds: 75 });
    setSpawning(false);
    if (!r.ok) return toast.push('error', r.message);
    router.push(`/app/drops/${r.drop_id}`);
  }

  const live = (rows ?? []).filter((d) => d.status === 'scheduled'), done = (rows ?? []).filter((d) => d.status === 'resolved');
  const Card = ({ d, i }: { d: Row; i: number }) => {
    const room = resources.find((r) => r.id === d.resource_id);
    const opens = Date.parse(d.opens_at), closes = Date.parse(d.closes_at);
    const state = d.status === 'resolved' ? 'done' : now < opens ? 'soon' : now < closes ? 'open' : 'draw';
    const first = d.drop_slots.map((s) => s.during).sort()[0];
    const rg = first ? parsePgRange(first) : null;
    const day = rg ? fmtDay(dateInTz(rg.start, tz)) : null;
    return (
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
        <Link href={`/app/drops/${d.id}`} className="card group flex items-center gap-4 p-5 transition hover:border-signal/40 hover:shadow-glow">
          <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${state === 'open' ? 'bg-free/15 text-free' : state === 'draw' ? 'bg-held/15 text-held' : 'bg-white/[0.05] text-fog-400'}`}>
            {state === 'open' ? <Zap className="h-5 w-5" /> : state === 'draw' ? <Dices className="h-5 w-5 animate-spin" /> : state === 'done' ? <ShieldCheck className="h-5 w-5" /> : <Timer className="h-5 w-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{d.title}</p>
            <p className="truncate text-xs text-fog-500">{room?.building} · {d.drop_slots.length} slot{d.drop_slots.length === 1 ? '' : 's'}{day ? ` · ${fmtDay(dateInTz(new Date(day + 'T12:00:00Z'), 'UTC'))}` : ''} · {fmtTime(d.opens_at, tz)}–{fmtTime(d.closes_at, tz)}</p>
          </div>
          <div className="text-right">
            {state === 'open' && <><p className="font-mono text-lg font-semibold text-free tabular">{fmtCountdown(closes - now)}</p><p className="text-[10px] uppercase tracking-wider text-fog-500">to enter</p></>}
            {state === 'soon' && <><p className="font-mono text-lg font-semibold tabular">{fmtCountdown(opens - now)}</p><p className="text-[10px] uppercase tracking-wider text-fog-500">until open</p></>}
            {state === 'draw' && <p className="text-sm font-medium text-held">Drawing…</p>}
            {state === 'done' && <p className="text-sm text-fog-400">Results</p>}
          </div>
          <ArrowRight className="h-4 w-4 text-fog-500 transition group-hover:translate-x-1 group-hover:text-white" />
        </Link>
      </motion.div>
    );
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Fair drops" subtitle="For the slots everyone wants. No refreshing, no bots, no click-races — enter during the window and a verifiable lottery decides.">
        {settings.demo_mode && <button className="btn-primary" onClick={spawn} disabled={spawning}>{spawning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}Spawn a demo drop</button>}
      </PageHeader>

      <div className="card mb-8 grid gap-5 p-5 md:grid-cols-3">
        {[[Timer, 'Enter anytime in the window', 'Joining at second 1 or second 59 makes no difference.'],
          [Scale, 'Pure lottery', 'Order = SHA-256(secret seed ‖ your id). Nobody — not even admins — can steer it.'],
          [ShieldCheck, 'Verify it yourself', 'The seed’s hash is published before the drop. Afterwards the seed is revealed and you can recompute every rank in your browser.']].map(([Icon, t, d], i) => {
          const I = Icon as typeof Timer; return <div key={i} className="flex gap-3"><I className="mt-0.5 h-5 w-5 shrink-0 text-signal-soft" /><div><p className="text-sm font-medium">{t as string}</p><p className="mt-0.5 text-xs leading-relaxed text-fog-400">{d as string}</p></div></div>; })}
      </div>

      {rows === null ? <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-24" />)}</div> : <>
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-fog-500">Live & upcoming</h2>
        {live.length === 0 ? <Empty icon={<Dices className="h-6 w-6" />} title="No drops right now">{settings.demo_mode ? 'Spawn a demo drop above to try the full flow — it closes in about 75 seconds.' : 'Check back soon — admins release scarce slots here.'}</Empty>
          : <div className="space-y-3">{live.map((d, i) => <Card key={d.id} d={d} i={i} />)}</div>}
        {done.length > 0 && <><h2 className="mb-3 mt-10 text-xs font-semibold uppercase tracking-wider text-fog-500">Recent results</h2><div className="space-y-3">{done.slice(0, 8).map((d, i) => <Card key={d.id} d={d} i={i} />)}</div></>}
      </>}
    </div>
  );
}
