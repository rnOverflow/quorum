'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useApp } from '@/components/app-context';
import { zonedToUtc } from '@/lib/time';
import type { AvailRow, Resource } from '@/lib/types';

let resourceCache: Resource[] | null = null;

/** Resources are near-static: fetch once per tab session. */
export function useResources() {
  const [resources, setResources] = useState<Resource[]>(resourceCache ?? []);
  const [loading, setLoading] = useState(!resourceCache);
  useEffect(() => {
    if (resourceCache) return;
    supabaseBrowser().from('resources').select('*').eq('is_active', true).order('building').order('name')
      .then(({ data }) => { resourceCache = (data as Resource[]) ?? []; setResources(resourceCache); setLoading(false); });
  }, []);
  return { resources, loading };
}

/**
 * Availability for one campus day, kept fresh by:
 *  1. Realtime *broadcast* on topic `avail:<date>` (tiny message per booking change)
 *  2. a jittered refetch, so 1000 listeners don't stampede the API in the same millisecond
 *  3. a slow poll + refetch-on-focus as a safety net if the websocket sleeps
 */
export function useAvailability(date: string) {
  const { tz } = useApp();
  const [rows, setRows] = useState<AvailRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reqId = useRef(0);

  const fetchNow = useCallback(async () => {
    const id = ++reqId.current;
    const from = zonedToUtc(date, 0, tz), to = zonedToUtc(date, 24 * 60, tz);
    const { data, error } = await supabaseBrowser().rpc('get_availability', { p_from: from.toISOString(), p_to: to.toISOString() });
    if (id !== reqId.current) return;            // a newer request superseded this one
    if (!error) setRows((data as AvailRow[]) ?? []);
    setLoading(false);
  }, [date, tz]);

  const refresh = useCallback((jitter = true) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(fetchNow, jitter ? 150 + Math.random() * 1100 : 0);
  }, [fetchNow]);

  useEffect(() => {
    setLoading(true);
    fetchNow();
    const sb = supabaseBrowser();
    const ch = sb.channel(`avail:${date}`)
      .on('broadcast', { event: 'booking_changed' }, () => refresh(true))
      .subscribe((s) => setLive(s === 'SUBSCRIBED'));
    const poll = setInterval(fetchNow, 60_000);
    const onVis = () => document.visibilityState === 'visible' && fetchNow();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      sb.removeChannel(ch); clearInterval(poll);
      document.removeEventListener('visibilitychange', onVis);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [date, fetchNow, refresh]);

  return { rows, loading, live, refetch: () => refresh(false), setRows };
}
