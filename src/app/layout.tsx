import type { Metadata, Viewport } from 'next';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import './globals.css';
import { ToastProvider } from '@/components/ui/toast';

export const metadata: Metadata = {
  title: { default: 'Quorum — never fight for a room again', template: '%s · Quorum' },
  description: 'Race-proof room booking, fair-lottery drops for scarce slots, and one-tap squad scheduling for campus life.',
};
export const viewport: Viewport = { themeColor: '#07080c', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh font-sans"><ToastProvider>{children}</ToastProvider></body>
    </html>
  );
}
