import { Database } from 'lucide-react';
import { Logo } from './logo';

/** Shown instead of crashing when the Supabase env vars are missing. */
export function SetupNotice() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 px-6 py-16">
      <Logo />
      <div className="card p-6">
        <div className="mb-3 flex items-center gap-2 text-held"><Database className="h-5 w-5" /><b>Connect Supabase to continue</b></div>
        <p className="text-sm text-fog-300">This deployment has no database configured yet. Add these environment variables (Vercel → Settings → Environment Variables, or <code className="kbd">.env.local</code>) and redeploy:</p>
        <pre className="mt-4 overflow-x-auto rounded-xl bg-ink-950 p-4 font-mono text-xs leading-6 text-fog-300">{`NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY   # load lab only`}</pre>
        <p className="mt-4 text-sm text-fog-400">Then run the SQL in <code className="kbd">supabase/migrations</code> and <code className="kbd">supabase/seed.sql</code>. See README for the 5-minute setup.</p>
      </div>
    </main>
  );
}
