'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { ArrowRight, Check, Copy, Hash, Loader2, Plus, Users } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { callRpc } from '@/lib/rpc';
import { useToast } from '@/components/ui/toast';
import { Empty, PageHeader } from '@/components/ui/page-header';
import { Modal } from '@/components/ui/modal';
import type { Squad } from '@/lib/types';

type Row = Squad & { squad_members: { user_id: string; profiles: { display_name: string } | null }[] };

export function SquadList() {
  const router = useRouter();
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [modal, setModal] = useState<null | 'create' | 'join'>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().from('squads').select('*, squad_members(user_id, profiles(display_name))').order('created_at', { ascending: false });
    setRows((data as unknown as Row[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function submit() {
    setBusy(true);
    const r = modal === 'create' ? await callRpc<{ squad_id: string }>('create_squad', { p_name: text }) : await callRpc<{ squad_id: string }>('join_squad', { p_code: text });
    setBusy(false);
    if (!r.ok) return toast.push('error', r.message);
    toast.push('success', modal === 'create' ? 'Squad created — share the code!' : 'You are in.');
    setModal(null); setText(''); router.push(`/app/squads/${r.squad_id}`);
  }
  async function copy(code: string) {
    try { await navigator.clipboard.writeText(code); setCopied(code); setTimeout(() => setCopied(null), 1500); } catch { toast.push('info', `Code: ${code}`); }
  }

  return (
    <div>
      <PageHeader title="Squads" subtitle="Group up with classmates. Quorum finds the hours everyone is free, then books a room that fits all of you.">
        <div className="flex gap-2"><button className="btn-ghost" onClick={() => { setText(''); setModal('join'); }}><Hash className="h-4 w-4" />Join with code</button>
          <button className="btn-primary" onClick={() => { setText(''); setModal('create'); }}><Plus className="h-4 w-4" />New squad</button></div>
      </PageHeader>

      {rows === null ? <div className="grid gap-4 md:grid-cols-2">{[0, 1].map((i) => <div key={i} className="skeleton h-40" />)}</div>
        : rows.length === 0 ? <Empty icon={<Users className="h-6 w-6" />} title="No squads yet">Create one for your project group or study circle, then share the 8-letter code with friends.</Empty>
        : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{rows.map((s, i) => (
          <motion.div key={s.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="card flex flex-col gap-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><h3 className="truncate text-lg font-semibold">{s.name}</h3><p className="text-xs text-fog-500">{s.squad_members.length} member{s.squad_members.length === 1 ? '' : 's'}</p></div>
              <button onClick={() => copy(s.invite_code)} className="chip font-mono tracking-widest transition hover:text-white" aria-label="Copy invite code">
                {copied === s.invite_code ? <Check className="h-3 w-3 text-free" /> : <Copy className="h-3 w-3" />}{s.invite_code}</button>
            </div>
            <div className="flex -space-x-2">{s.squad_members.slice(0, 8).map((m) => (
              <div key={m.user_id} title={m.profiles?.display_name} className="grid h-8 w-8 place-items-center rounded-full border-2 border-ink-850 bg-gradient-to-br from-signal to-signal-deep text-xs font-semibold">{(m.profiles?.display_name ?? '?').slice(0, 1).toUpperCase()}</div>))}</div>
            <Link href={`/app/squads/${s.id}`} className="btn-ghost mt-auto justify-between">Find a time <ArrowRight className="h-4 w-4" /></Link>
          </motion.div>))}</div>}

      <Modal open={modal !== null} onClose={() => setModal(null)} title={modal === 'create' ? 'Create a squad' : 'Join a squad'}>
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4">
          <div><label className="label" htmlFor="sq">{modal === 'create' ? 'Squad name' : 'Invite code'}</label>
            <input id="sq" autoFocus className={`input ${modal === 'join' ? 'font-mono uppercase tracking-[0.3em]' : ''}`} value={text} onChange={(e) => setText(e.target.value)}
              placeholder={modal === 'create' ? 'OS Project Group' : 'A1B2C3D4'} maxLength={modal === 'create' ? 40 : 8} /></div>
          <button className="btn-primary w-full" disabled={busy || text.trim().length < 2}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{modal === 'create' ? 'Create squad' : 'Join squad'}</button>
        </form>
      </Modal>
    </div>
  );
}
