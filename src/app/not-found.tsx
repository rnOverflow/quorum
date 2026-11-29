import Link from 'next/link';
import { Logo } from '@/components/logo';
export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div><div className="mx-auto w-fit"><Logo /></div><p className="mt-10 font-mono text-6xl font-semibold text-signal-soft">404</p>
        <p className="mt-3 text-fog-400">That room doesn&apos;t exist — or someone already booked it.</p><Link href="/" className="btn-primary mt-8">Back home</Link></div>
    </main>
  );
}
