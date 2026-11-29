'use client';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, Mail, Sparkles, KeyRound } from 'lucide-react';
import { Logo } from '@/components/logo';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useToast } from '@/components/ui/toast';
import { AuthArt } from './auth-art';

type Mode = 'signin' | 'signup' | 'magic';

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const next = params.get('next') ?? '/app';
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/app';
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<null | 'form' | 'guest'>(null);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(params.get('error') ? 'That sign-in link expired. Try again.' : null);

  const supabase = () => supabaseBrowser();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setBusy('form');
    try {
      if (mode === 'magic') {
        const { error } = await supabase().auth.signInWithOtp({
          email, options: { emailRedirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}` },
        });
        if (error) throw error;
        setSent(true);
      } else if (mode === 'signup') {
        const { data, error } = await supabase().auth.signUp({
          email, password, options: { data: { name: name.trim() }, emailRedirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}` },
        });
        if (error) throw error;
        if (data.session) { router.replace(safeNext); router.refresh(); }
        else { setSent(true); toast.push('info', 'Check your inbox to confirm your email.'); }
      } else {
        const { error } = await supabase().auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(safeNext); router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally { setBusy(null); }
  }

  async function guest() {
    setError(null); setBusy('guest');
    const { error } = await supabase().auth.signInAnonymously();
    setBusy(null);
    if (error) { setError(error.message.includes('disabled') ? 'Guest mode is not enabled for this project yet.' : error.message); return; }
    router.replace(safeNext); router.refresh();
  }

  const tabs: { id: Mode; label: string }[] = [{ id: 'signin', label: 'Sign in' }, { id: 'signup', label: 'Create account' }, { id: 'magic', label: 'Magic link' }];

  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex flex-col justify-center px-6 py-12 sm:px-14">
        <div className="mx-auto w-full max-w-sm">
          <Logo />
          <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-10 text-3xl font-semibold tracking-tight">
            Get your time back.
          </motion.h1>
          <p className="mt-2 text-sm text-fog-400">Book rooms, win fair drops and sync your squad in seconds.</p>

          <div role="tablist" className="mt-8 grid grid-cols-3 rounded-xl border border-white/10 bg-ink-900 p-1 text-xs">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={mode === t.id} onClick={() => { setMode(t.id); setSent(false); setError(null); }}
                className="relative rounded-lg px-2 py-2 font-medium text-fog-300 transition aria-selected:text-white">
                {mode === t.id && <motion.span layoutId="tab-pill" className="absolute inset-0 rounded-lg bg-white/10" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
                <span className="relative">{t.label}</span>
              </button>
            ))}
          </div>

          <AnimatePresence mode="wait">
            {sent ? (
              <motion.div key="sent" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="card mt-6 p-6 text-center">
                <Mail className="mx-auto h-8 w-8 text-signal-soft" />
                <p className="mt-3 font-medium">Check your inbox</p>
                <p className="mt-1 text-sm text-fog-400">We sent a link to <b className="text-fog-100">{email}</b>. It signs you in on this device.</p>
              </motion.div>
            ) : (
              <motion.form key={mode} onSubmit={submit} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-6 space-y-4">
                {mode === 'signup' && (
                  <div><label className="label" htmlFor="name">Name</label>
                    <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ada Lovelace" autoComplete="name" required maxLength={40} /></div>
                )}
                <div><label className="label" htmlFor="email">Campus email</label>
                  <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@university.edu" autoComplete="email" required /></div>
                {mode !== 'magic' && (
                  <div><label className="label" htmlFor="pw">Password</label>
                    <input id="pw" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder="At least 8 characters" required /></div>
                )}
                <AnimatePresence>{error && (
                  <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} role="alert"
                    className="rounded-lg border border-booked/30 bg-booked/10 px-3 py-2 text-sm text-booked">{error}</motion.p>)}</AnimatePresence>
                <button className="btn-primary w-full" disabled={busy !== null}>
                  {busy === 'form' ? <Loader2 className="h-4 w-4 animate-spin" /> : mode === 'magic' ? <Mail className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
                  {mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Email me a link'}
                </button>
              </motion.form>
            )}
          </AnimatePresence>

          <div className="my-6 flex items-center gap-3 text-xs text-fog-500"><span className="h-px flex-1 bg-white/10" />or<span className="h-px flex-1 bg-white/10" /></div>
          <button onClick={guest} className="btn-ghost w-full" disabled={busy !== null}>
            {busy === 'guest' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4 text-held" />} Continue as guest
          </button>
          <p className="mt-3 text-center text-xs text-fog-500">Guest accounts are instant and perfect for trying things out.</p>
        </div>
      </div>
      <AuthArt />
    </main>
  );
}
