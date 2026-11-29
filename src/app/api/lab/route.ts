import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { supabaseServer } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

function mulberry32(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Load Lab backend. Fires `count` concurrent lab_attempt() RPCs at Postgres using the
 * service role (sandbox table only — no real bookings are touched) and reports per-call latency.
 * Guarded by: signed-in user + per-user rate limit + hard caps on every parameter.
 */
export async function POST(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon) return json({ ok: false, code: 'NO_DB', message: 'Database is not configured.' }, 503);
  if (!service) return json({ ok: false, code: 'NO_SERVICE_KEY', message: 'SUPABASE_SERVICE_ROLE_KEY is not set, so the load lab is disabled.' }, 503);

  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ ok: false, code: 'UNAUTHENTICATED', message: 'Sign in to run the load lab.' }, 401);

  let body: { action?: string; run_id?: string; from?: number; count?: number; slots?: number };
  try { body = await req.json(); } catch { return json({ ok: false, code: 'BAD_JSON', message: 'Invalid request.' }, 400); }
  if (!body.run_id || !UUID.test(body.run_id)) return json({ ok: false, code: 'BAD_RUN', message: 'Invalid run id.' }, 400);

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: allowed } = await admin.rpc('rate_limit_hit', { p_key: `lab:${user.id}`, p_max: 120, p_seconds: 60 });
  if (allowed === false) return json({ ok: false, code: 'RATE_LIMITED', message: 'Easy! Give the lab a minute to cool down.' }, 429);

  if (body.action === 'summary') {
    const { data, error } = await admin.rpc('lab_summary', { p_run: body.run_id });
    if (error) return json({ ok: false, code: 'DB', message: error.message }, 500);
    return json({ ok: true, summary: data });
  }
  if (body.action === 'cleanup') { await admin.rpc('lab_cleanup'); return json({ ok: true }); }

  const from = Math.floor(Number(body.from)), count = Math.floor(Number(body.count)), slots = Math.floor(Number(body.slots));
  if (!(from >= 0 && from < 5000 && count >= 1 && count <= 100 && slots >= 1 && slots <= 60)) return json({ ok: false, code: 'BAD_PARAMS', message: 'Parameters out of range.' }, 400);

  const t0 = performance.now();
  const results = await Promise.all(Array.from({ length: count }, async (_, k) => {
    const u = from + k;
    // Demand is skewed (squared) so early slots are hotter — like prime-time rooms.
    const slot = Math.min(slots - 1, Math.floor(Math.pow(mulberry32(u * 2654435761 + 7)(), 1.7) * slots));
    const s = performance.now();
    const { data, error } = await admin.rpc('lab_attempt', { p_run: body.run_id, p_vuser: u, p_slot: slot });
    return { u, slot, won: !error && data === 'won', err: error ? error.message : null, ms: Math.round((performance.now() - s) * 10) / 10 };
  }));
  return json({ ok: true, took_ms: Math.round(performance.now() - t0), results });
}
