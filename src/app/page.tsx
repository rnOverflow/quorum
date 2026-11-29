import Link from 'next/link';
import { ArrowRight, Cpu, Dices, DoorOpen, Lock, Radio, ShieldCheck, Users, Zap } from 'lucide-react';
import { Logo } from '@/components/logo';
import { Reveal } from '@/components/landing/reveal';
import { HeroDemo } from '@/components/landing/hero-demo';
import { LotteryDemo, RaceDemo, SquadDemo } from '@/components/landing/mini-demos';

const FEATURES = [
  { icon: Lock, tag: 'Race-proof booking', title: 'Two people can never hold the same slot.', body: 'It isn’t a check in app code that can race — it’s a Postgres exclusion constraint. Under a thousand simultaneous attempts on one slot, exactly one wins and the rest get an instant, friendly “taken”.', demo: <RaceDemo /> },
  { icon: Dices, tag: 'Fair drops', title: 'Scarce slots, decided by a lottery you can audit.', body: 'Exam-week prime time shouldn’t go to whoever has the fastest wifi. Enter during a window, and a seeded lottery picks winners. The seed’s hash is public before the drop; afterwards you can recompute every rank in your browser.', demo: <LotteryDemo /> },
  { icon: Users, tag: 'Squad scheduler', title: 'From “when are we all free?” to a booked room in one tap.', body: 'Add your timetable once. Quorum intersects everyone’s hours with Postgres multiranges, shows only the shared free windows (never anyone’s schedule), and suggests rooms that fit the group.', demo: <SquadDemo /> },
];

export default function Home() {
  return (
    <div className="relative overflow-x-clip">
      <div className="grid-bg pointer-events-none absolute inset-x-0 top-0 h-[780px]" />
      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <nav className="flex items-center gap-1 text-sm">
          <Link href="/engineering" className="hidden rounded-lg px-3 py-2 text-fog-300 transition hover:text-white sm:block">Under the hood</Link>
          <Link href="/login" className="rounded-lg px-3 py-2 text-fog-300 transition hover:text-white">Sign in</Link>
          <Link href="/app" className="btn-primary !py-2">Open app</Link>
        </nav>
      </header>

      <section className="relative z-10 mx-auto grid max-w-6xl items-center gap-12 px-6 pb-24 pt-14 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
        <div>
          <Reveal><span className="chip !border-signal/30 !bg-signal/10 text-signal-soft"><Zap className="h-3.5 w-3.5" />Built for exam-week traffic</span></Reveal>
          <Reveal delay={0.05}><h1 className="mt-5 text-[2.6rem] font-semibold leading-[1.05] tracking-tight sm:text-6xl">Never fight for a <span className="bg-gradient-to-r from-signal-soft via-white to-free bg-clip-text text-transparent">room</span> again.</h1></Reveal>
          <Reveal delay={0.1}><p className="mt-5 max-w-lg text-lg leading-relaxed text-fog-300">Quorum is the campus coordination layer: live availability for every study room, lab and studio, a fair lottery for the slots everyone wants, and one-tap scheduling for your whole squad.</p></Reveal>
          <Reveal delay={0.15}>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/app" className="btn-primary !px-6 !py-3">Start booking <ArrowRight className="h-4 w-4" /></Link>
              <Link href="/engineering" className="btn-ghost !px-6 !py-3"><Cpu className="h-4 w-4" />See how it holds 1,000 users</Link>
            </div>
          </Reveal>
          <Reveal delay={0.2}>
            <dl className="mt-12 grid max-w-md grid-cols-3 gap-6 border-t border-white/10 pt-6">
              {[['0', 'double bookings, by construction'], ['1,000+', 'concurrent students tested'], ['<2s', 'from tap to confirmed']].map(([n, l]) => (
                <div key={l}><dt className="text-2xl font-semibold tabular">{n}</dt><dd className="mt-1 text-xs leading-snug text-fog-500">{l}</dd></div>))}
            </dl>
          </Reveal>
        </div>
        <Reveal delay={0.1}><div className="animate-floaty"><HeroDemo /></div></Reveal>
      </section>

      <section className="relative z-10 mx-auto max-w-6xl space-y-24 px-6 pb-24">
        {FEATURES.map((f, i) => (
          <div key={f.tag} className={`grid items-center gap-10 md:grid-cols-2 ${i % 2 ? 'md:[&>*:first-child]:order-2' : ''}`}>
            <Reveal><div><span className="chip"><f.icon className="h-3.5 w-3.5 text-signal-soft" />{f.tag}</span><h2 className="mt-4 text-3xl font-semibold leading-tight tracking-tight">{f.title}</h2><p className="mt-4 leading-relaxed text-fog-300">{f.body}</p></div></Reveal>
            <Reveal delay={0.1}>{f.demo}</Reveal>
          </div>
        ))}
      </section>

      <section className="relative z-10 mx-auto max-w-6xl px-6 pb-24">
        <Reveal>
          <div className="card grid gap-8 p-8 md:grid-cols-4">
            {[[Radio, 'Live by broadcast', 'Availability updates over Supabase Realtime broadcast with jittered refetch — built to fan out to a thousand listeners.'],
              [ShieldCheck, 'Secure by default', 'Row-level security everywhere. Every write goes through a validated RPC. Nobody sees anyone else’s schedule.'],
              [DoorOpen, 'Fair by design', 'Daily quotas and drop lotteries keep a few power users from hoarding the best rooms.'],
              [Cpu, 'Measured, not claimed', 'A built-in load lab fires 1,000 virtual students at one slot — and proves nothing double-books.']].map(([I, t, d]) => {
              const Icon = I as typeof Radio; return <div key={t as string}><Icon className="h-5 w-5 text-signal-soft" /><p className="mt-3 font-medium">{t as string}</p><p className="mt-1.5 text-sm leading-relaxed text-fog-400">{d as string}</p></div>; })}
          </div>
        </Reveal>
      </section>

      <section className="relative z-10 mx-auto max-w-4xl px-6 pb-28 text-center">
        <Reveal><h2 className="text-4xl font-semibold tracking-tight">Your next study session is one drag away.</h2>
          <p className="mx-auto mt-4 max-w-xl text-fog-300">Jump in as a guest in two seconds — no email needed.</p>
          <Link href="/app" className="btn-primary mt-8 !px-8 !py-3.5 text-base">Open Quorum <ArrowRight className="h-4 w-4" /></Link></Reveal>
      </section>
      <footer className="relative z-10 border-t border-white/[0.06] py-8 text-center text-xs text-fog-500">Quorum · Next.js · Supabase Postgres · deployed on Vercel · <Link href="/engineering" className="underline-offset-4 hover:underline">architecture & load test</Link></footer>
    </div>
  );
}
