import { redirect } from 'next/navigation';
import { hasSupabaseEnv } from '@/lib/supabase/client';
import { supabaseServer } from '@/lib/supabase/server';
import { SetupNotice } from '@/components/setup-notice';
import { AppProvider } from '@/components/app-context';
import { Shell } from '@/components/shell';
import type { Profile, Settings } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!hasSupabaseEnv()) return <SetupNotice />;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const [{ data: profile }, { data: settings }] = await Promise.all([
    supabase.from('profiles').select('id, handle, display_name, role').eq('id', user.id).maybeSingle(),
    supabase.from('app_settings').select('timezone, day_start, day_end, daily_limit_minutes, horizon_days, demo_mode, checkin_open_minutes, checkin_grace_minutes, no_show_release').maybeSingle(),
  ]);
  if (!profile || !settings) {
    return (
      <main className="mx-auto max-w-lg px-6 py-24 text-center">
        <h1 className="text-xl font-semibold">Database not initialised</h1>
        <p className="mt-2 text-sm text-fog-400">Your profile or app settings are missing. Run the SQL migrations in <code className="kbd">supabase/migrations</code> and <code className="kbd">supabase/seed.sql</code>, then reload.</p>
      </main>
    );
  }
  return (
    <AppProvider profile={profile as Profile} settings={{ ...(settings as Settings), day_start: String(settings.day_start).slice(0, 5), day_end: String(settings.day_end).slice(0, 5) }}>
      <Shell>{children}</Shell>
    </AppProvider>
  );
}
