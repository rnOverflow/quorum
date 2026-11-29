'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { CalendarDays, Dices, LayoutGrid, LogOut, Users, Ticket, Cpu, ShieldCheck } from 'lucide-react';
import { Logo } from './logo';
import { useApp } from './app-context';
import { supabaseBrowser } from '@/lib/supabase/client';

const NAV = [
  { href: '/app', label: 'Explore', icon: LayoutGrid, exact: true },
  { href: '/app/squads', label: 'Squads', icon: Users },
  { href: '/app/drops', label: 'Drops', icon: Dices },
  { href: '/app/timetable', label: 'Timetable', icon: CalendarDays },
  { href: '/app/bookings', label: 'Bookings', icon: Ticket },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { profile } = useApp();
  const items = profile.role === 'admin' ? [...NAV, { href: '/app/admin', label: 'Admin', icon: ShieldCheck, exact: false }] : NAV;
  const active = (n: (typeof NAV)[number]) => (n.exact ? path === n.href : path.startsWith(n.href));

  async function signOut() {
    await supabaseBrowser().auth.signOut();
    router.replace('/');
    router.refresh();
  }

  return (
    <div className="min-h-dvh md:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-white/[0.06] bg-ink-900/70 p-5 backdrop-blur md:flex">
        <Logo href="/app" />
        <nav className="mt-10 flex flex-1 flex-col gap-1">
          {items.map((n) => (
            <Link key={n.href} href={n.href} className="relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-fog-300 transition hover:text-white" aria-current={active(n) ? 'page' : undefined}>
              {active(n) && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-xl bg-white/[0.07] ring-1 ring-white/10" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
              <n.icon className={`relative h-[18px] w-[18px] ${active(n) ? 'text-signal-soft' : ''}`} />
              <span className="relative">{n.label}</span>
            </Link>
          ))}
          <Link href="/engineering" className="mt-auto flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-fog-400 transition hover:text-white">
            <Cpu className="h-[18px] w-[18px]" /> Under the hood
          </Link>
        </nav>
        <div className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.03] p-3">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-signal to-signal-deep text-sm font-semibold">{profile.display_name.slice(0, 1).toUpperCase()}</div>
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{profile.display_name}</p><p className="truncate text-xs text-fog-500">@{profile.handle}</p></div>
          <button onClick={signOut} aria-label="Sign out" className="rounded-lg p-2 text-fog-400 transition hover:bg-white/10 hover:text-white"><LogOut className="h-4 w-4" /></button>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.06] bg-ink-950/80 px-4 py-3 backdrop-blur md:hidden">
        <Logo href="/app" />
        <button onClick={signOut} aria-label="Sign out" className="rounded-lg p-2 text-fog-400 hover:bg-white/10"><LogOut className="h-4 w-4" /></button>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 pb-28 pt-6 md:px-8 md:pb-12 md:pt-8">{children}</main>

      <nav className={`fixed inset-x-0 bottom-0 z-40 grid ${items.length > 5 ? 'grid-cols-6' : 'grid-cols-5'} border-t border-white/[0.08] bg-ink-900/90 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden`}>
        {items.map((n) => (
          <Link key={n.href} href={n.href} className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${active(n) ? 'text-signal-soft' : 'text-fog-500'}`}>
            <n.icon className="h-5 w-5" />{n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
