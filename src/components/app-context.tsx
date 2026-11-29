'use client';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Profile, Settings } from '@/lib/types';
import { supabaseBrowser } from '@/lib/supabase/client';

type Ctx = { settings: Settings; profile: Profile; tz: string; serverNow: () => number };
const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(AppCtx); if (!c) throw new Error('useApp outside provider'); return c; };

export function AppProvider({ settings, profile, children }: { settings: Settings; profile: Profile; children: ReactNode }) {
  const [skew, setSkew] = useState(0);
  useEffect(() => {
    // Measure local-vs-server clock skew once so countdowns follow the server.
    const t0 = Date.now();
    supabaseBrowser().rpc('server_time').then(({ data }) => {
      if (typeof data === 'string') {
        const t1 = Date.now();
        setSkew(new Date(data).getTime() - (t0 + t1) / 2);
      }
    });
  }, []);
  const value = useMemo<Ctx>(() => ({ settings, profile, tz: settings.timezone, serverNow: () => Date.now() + skew }), [settings, profile, skew]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

/** Re-renders every `ms` with the (skew-corrected) current server time. */
export function useNow(ms = 1000) {
  const { serverNow } = useApp();
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => { const i = setInterval(() => setNow(serverNow()), ms); return () => clearInterval(i); }, [ms, serverNow]);
  return now;
}
