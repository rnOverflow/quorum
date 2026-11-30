// Dev-only fixture server that speaks just enough of Supabase's REST/Auth surface to render and
// drive every screen in a headless browser. It contains NO business logic — that is tested in SQL
// (supabase/tests) and by pgbench (loadtest/). Run: node e2e/mock-supabase.mjs
import http from 'node:http';

const U = '11111111-1111-4111-8111-111111111111';
const R = (n) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const SQ = '22222222-2222-4222-8222-222222222222', DR1 = '33333333-3333-4333-8333-333333333331', DR2 = '33333333-3333-4333-8333-333333333332';
const now = Date.now(), H = 3600_000;
const iso = (t) => new Date(t).toISOString();
const range = (a, b) => `["${new Date(a).toISOString().replace('T', ' ').replace('Z', '+00')}","${new Date(b).toISOString().replace('T', ' ').replace('Z', '+00')}")`;
const res = (i, name, building, kind, cap, am, extra = {}) => ({ id: R(i), slug: `r${i}`, name, building, floor: 1, kind, capacity: cap, amenities: am, open_time: '08:00:00', close_time: '22:00:00', slot_minutes: 30, max_booking_minutes: 120, is_active: true, requires_checkin: true, ...extra });
const resources = [
  res(1, 'Quiet Pod 1', 'Central Library', 'study_room', 2, ['whiteboard', 'power']), res(2, 'Quiet Pod 2', 'Central Library', 'study_room', 4, ['power', 'display']),
  res(3, 'Design Room E3', 'Engineering Block', 'study_room', 8, ['whiteboard', 'display']), res(4, 'Compute Lab 2', 'Engineering Block', 'lab', 12, ['gpu workstations'], { max_booking_minutes: 180, close_time: '20:00:00' }),
  res(5, 'Practice Room 4', 'Arts Centre', 'music_room', 6, ['soundproof'], { slot_minutes: 60 }), res(6, 'Podcast Studio 1', 'Media House', 'studio', 3, ['mics']),
];
const profile = { id: U, handle: 'demo', display_name: 'Demo Student', role: process.env.MOCK_ROLE || 'student' };
const settings = { timezone: 'Asia/Kolkata', day_start: '08:00:00', day_end: '22:00:00', daily_limit_minutes: 240, horizon_days: 14, demo_mode: true, checkin_open_minutes: 10, checkin_grace_minutes: 15, no_show_release: true };
const tomorrow = (h, m = 0) => { const d = new Date(now + 24 * H); const ist = new Date(d.getTime() + 5.5 * H); ist.setUTCHours(h, m, 0, 0); return ist.getTime() - 5.5 * H; };

const state = { booked: [] };
const results = { seed_commit: '9c2a045065196edb58a47e794e84679d60d1a3a7eb0915c959ef7dfb1e198b41', seed: '0000000000000000000000000000002a', entrants: [{"user_id": "44444444-4444-4444-8444-444444444405", "handle": "student6", "rank_hash": "0deee664f9f5005051d90df24fbaa257819431d5a3e59f0b05a5a9d4b0e57a21", "result": "won", "is_me": false, "slot_start": null, "slot_end": null, "_slot": 0}, {"user_id": "11111111-1111-4111-8111-111111111111", "handle": "demo", "rank_hash": "27c11a555cb63158390e18628e705ab167310495f1cfe43532364b3900e16b59", "result": "won", "is_me": true, "slot_start": null, "slot_end": null, "_slot": 1}, {"user_id": "44444444-4444-4444-8444-444444444404", "handle": "student5", "rank_hash": "2b7b4a33716228da0fdc7a372f7287efd200f7562a6f771cfee8d53aad2a1753", "result": "won", "is_me": false, "slot_start": null, "slot_end": null, "_slot": 2}, {"user_id": "44444444-4444-4444-8444-444444444400", "handle": "student1", "rank_hash": "2dc739c21b898ac70b78d44616b2e8735c6c7fef645c05c55f76159523337181", "result": "lost", "is_me": false, "slot_start": null, "slot_end": null, "_slot": null}, {"user_id": "44444444-4444-4444-8444-444444444408", "handle": "student9", "rank_hash": "3691678517898ec722c2d6d7d0150413242921bdb07dea35a9adb2d349ab5cc6", "result": "lost", "is_me": false, "slot_start": null, "slot_end": null, "_slot": null}, {"user_id": "44444444-4444-4444-8444-444444444413", "handle": "student14", "rank_hash": "3ebf351a8afa917f31de5ad74e6776c1d4fed91498e2b50f4be92bf81371f573", "result": "lost", "is_me": false, "slot_start": null, "slot_end": null, "_slot": null}, {"user_id": "44444444-4444-4444-8444-444444444412", "handle": "student13", "rank_hash": "409531188a2d245414c8e6f2ab8de728cfcbca37e98193ae90a718cd4114ce82", "result": "lost", "is_me": false, "slot_start": null, "slot_end": null, "_slot": null}, {"user_id": "44444444-4444-4444-8444-444444444406", "handle": "student7", "rank_hash": "4fd4e7d9873923dc3fce270be906d73696f46738278606d9bc47475cd9442026", "result": "lost", "is_me": false, "slot_start": null, "slot_end": null, "_slot": null}, {"user_id": "44444444-4444-4444-8444-444444444411", "handle": "student12", "rank_hash": "7dc9f4fc9723f85aea09a95e26f04ba69b32dae909ba5387ec4712c150bd554a", "result": "lost", "is_me": false, "slot_start": null, "slot_end": null, "_slot": null}, {"user_id": "44444444-4444-4444-8444-444444444401", "handle": "student2", "rank_hash": "80b0bae6247888690c83bae6db9157d69425d8c2a557e58603fdea5af49179b0", "result": "lost", "is_me": false, "slot_start": null, "slot_end": null, "_slot": null}, {"user_id": "44444444-4444-4444-8444-444444444410", "handle": "student11", "rank_hash": "888dee8b03bd2480e0a3fcb965bebe672fe8c689fae8ae41159e5b3b699c54c3", "result": "lost", "is_me": false, "slot_start": null, "slot_end": null, "_slot": null}, {"user_id": "44444444-4444-4444-8444-444444444407", "handle": "student8", "rank_hash": "8a982489ce5b32423fcfe11d08343827a3c6a2fed78b445077e5417b1aaf7213", "result": "lost", "is_me": false, "slot_start": null, "slot_end": null, "_slot": null}, {"user_id": "44444444-4444-4444-8444-444444444409", "handle": "student10", "rank_hash": "9b1d9336275a4adb699d6f9084f95c6034ea6459cc1604e38e9d421eef1ddb51", "result": "lost", "is_me": false, "slot_start": null, "slot_end": null, "_slot": null}, {"user_id": "44444444-4444-4444-8444-444444444403", "handle": "student4", "rank_hash": "cd5dcc27df1e6441c479b0de6f0df5e435c10a95ff274a4d289f9102993b2994", "result": "lost", "is_me": false, "slot_start": null, "slot_end": null, "_slot": null}, {"user_id": "44444444-4444-4444-8444-444444444402", "handle": "student3", "rank_hash": "e253b92cffb26eff2bde3656e904227240ba868eb2fcd7606195f951e11ce175", "result": "lost", "is_me": false, "slot_start": null, "slot_end": null, "_slot": null}].map((e) => ({ ...e, slot_start: e._slot === null ? null : iso(tomorrow(18 + e._slot)), slot_end: e._slot === null ? null : iso(tomorrow(19 + e._slot)) })) };

const tables = {
  profiles: () => [profile], app_settings: () => [settings], resources: () => resources,
  bookings: () => [{ id: '66666666-6666-4666-8666-666666666666', resource_id: R(2), user_id: U, squad_id: null, during: range(now + 3 * 60_000, now + 63 * 60_000), title: 'Study block', status: 'confirmed', source: 'direct', created_at: iso(now - 24 * H), checked_in_at: null, cancel_reason: null },
    { id: '77777777-7777-4777-8777-777777777777', resource_id: R(3), user_id: U, squad_id: SQ, during: range(tomorrow(16), tomorrow(17)), title: 'OS project sync', status: 'confirmed', source: 'squad', created_at: iso(now - 5 * H), checked_in_at: null, cancel_reason: null, resources: { name: 'Design Room E3', building: 'Engineering Block' } },
    { id: '55555555-5555-4555-8555-555555555555', resource_id: R(3), user_id: U, squad_id: null, during: range(tomorrow(10), tomorrow(11)), title: 'Algo study', status: 'confirmed', source: 'direct', created_at: iso(now), checked_in_at: null, cancel_reason: null, resources: { name: 'Design Room E3', building: 'Engineering Block' } }],
  squads: () => [{ id: SQ, name: 'OS Project Group', invite_code: 'A1B2C3D4', owner_id: U, created_at: iso(now), squad_members: [{ user_id: U, profiles: { display_name: 'Demo Student' } }, { user_id: 'x2', profiles: { display_name: 'Maya Rao' } }, { user_id: 'x3', profiles: { display_name: 'Noah Kim' } }] }],
  squad_members: () => [{ squad_id: SQ, user_id: U, profiles: { handle: 'demo', display_name: 'Demo Student' } }, { squad_id: SQ, user_id: 'x2', profiles: { handle: 'maya', display_name: 'Maya Rao' } }, { squad_id: SQ, user_id: 'x3', profiles: { handle: 'noah', display_name: 'Noah Kim' } }],
  busy_blocks: () => [{ id: 'b1', user_id: U, weekday: 1, start_min: 600, end_min: 660, label: 'Algorithms' }, { id: 'b2', user_id: U, weekday: 3, start_min: 840, end_min: 960, label: 'Databases lab' }],
  drops: () => [
    { id: DR1, resource_id: R(2), title: 'Evening prime-time · Quiet Pod 2', opens_at: iso(now - 20_000), closes_at: iso(now + 25 * 60_000), status: 'scheduled', seed_commit: 'c'.repeat(64), revealed_seed: null, resolved_at: null, drop_slots: [0, 1, 2].map((i) => ({ id: 's' + i, drop_id: DR1, during: range(tomorrow(18 + i), tomorrow(19 + i)), winner_id: null })) },
    { id: DR2, resource_id: R(1), title: 'Finals-week pod', opens_at: iso(now - 9 * H), closes_at: iso(now - 8 * H), status: 'resolved', seed_commit: '9c2a045065196edb58a47e794e84679d60d1a3a7eb0915c959ef7dfb1e198b41', revealed_seed: '0000000000000000000000000000002a', resolved_at: iso(now - 8 * H), drop_slots: [{ id: 's9', drop_id: DR2, during: range(tomorrow(9), tomorrow(10)), winner_id: U }] }],
  drop_slots: () => [...[0, 1, 2].map((i) => ({ id: 's' + i, drop_id: DR1, during: range(tomorrow(18 + i), tomorrow(19 + i)), winner_id: null })), ...[0, 1, 2].map((i) => ({ id: 'r' + i, drop_id: DR2, during: range(tomorrow(18 + i), tomorrow(19 + i)), winner_id: null }))],
  drop_entries: () => [],
};
const lab = new Map(); // run_id -> Set(slot) — stand-in for the exclusion constraint, UI demo only
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rpcs = {
  rate_limit_hit: () => true, lab_cleanup: () => null,
  lab_attempt: async (b) => { await sleep(6 + Math.random() * 38); const set = lab.get(b.p_run) ?? lab.set(b.p_run, new Set()).get(b.p_run); if (set.has(b.p_slot)) return 'conflict'; set.add(b.p_slot); return 'won'; },
  lab_summary: (b) => { const n = lab.get(b.p_run)?.size ?? 0; return { wins: n, winners: n, overlaps: 0 }; },
  server_time: () => iso(Date.now()), drop_entrant_count: () => 7,
  get_availability: (b) => { const f = Date.parse(b.p_from), t = Date.parse(b.p_to), mid = f + (t - f) / 2;
    const rows = [[R(1), 9.5, 12, 'booked'], [R(2), 14, 16, 'booked'], [R(3), 10, 11, 'mine'], [R(4), 13, 15, 'booked'], [R(5), 18, 19, 'held'], [R(6), 9, 10, 'squad']];
    return rows.map(([rid, a, bb, kind]) => { const base = f + 0; const dayStart = f; return { resource_id: rid, start_ts: iso(dayStart + (a * 60 - 330 + 330 - 0) * 60000 - 0), end_ts: iso(dayStart + bb * 3600_000), kind, booking_id: kind === 'mine' ? 'bk1' : null, title: kind === 'booked' ? null : 'Demo' }; })
      .map((r, i) => { const [, a, b2] = rows[i]; const istMidnight = f; return { ...r, start_ts: iso(istMidnight + a * 3600_000), end_ts: iso(istMidnight + b2 * 3600_000) }; }).concat(state.booked); },
  find_squad_windows: () => [0, 1, 2].flatMap((d) => [{ day: new Date(tomorrow(0) + (d - 1) * 24 * H + 5.5 * H).toISOString().slice(0, 10), win_start: iso(tomorrow(16) + (d - 1) * 24 * H), win_end: iso(tomorrow(21) + (d - 1) * 24 * H) }]),
  suggest_rooms: () => resources.slice(1, 4).map((r) => ({ id: r.id, name: r.name, building: r.building, floor: 1, capacity: r.capacity, amenities: r.amenities, kind: r.kind })),
  book_resource: (b) => { state.booked.push({ resource_id: b.p_resource, start_ts: b.p_start, end_ts: b.p_end, kind: 'mine', booking_id: 'bk-new', title: b.p_title }); return { ok: true, booking_id: 'bk-new' }; },
  housekeeping: () => ({ ok: true }), check_in: () => ({ ok: true }), admin_set_resource_active: () => ({ ok: true }), admin_create_drop: () => ({ ok: true, drop_id: DR1 }),
  admin_stats: (b) => { const n = b.p_days || 14; const day = (i) => new Date(now - (n - 1 - i) * 24 * H).toISOString().slice(0, 10);
    return { days: n, totals: { bookings: 412, confirmed: 387, no_shows: 25, checked_in: 301, active_users: 164, via_drops: 18, via_squads: 52 }, users: 1042, squads: 63, drops: { total: 9, resolved: 8, entries: 211 },
      daily: Array.from({ length: n }, (_, i) => ({ day: day(i), bookings: Math.round(18 + 14 * Math.abs(Math.sin(i * 0.9)) + (i % 7 === 5 ? 20 : 0)), minutes: 3000 + i * 40 })),
      hourly: Array.from({ length: 24 }, (_, h) => ({ hour: h, n: h < 8 || h > 21 ? 0 : Math.round(40 * Math.exp(-Math.pow((h - 15) / 4, 2)) + (h === 11 ? 20 : 0)) })),
      by_resource: resources.map((r, i) => ({ id: r.id, name: r.name, building: r.building, kind: r.kind, is_active: i !== 5, capacity: r.capacity, bookings: 90 - i * 11, minutes: (90 - i * 11) * 75, no_shows: i + 1 })) }; },
  cancel_booking: () => ({ ok: true }), join_drop: () => ({ ok: true, entrants: 8 }), leave_drop: () => ({ ok: true }), resolve_drop: () => ({ ok: true }),
  get_drop_results: () => results, create_squad: () => ({ ok: true, squad_id: SQ, invite_code: 'A1B2C3D4' }), join_squad: () => ({ ok: true, squad_id: SQ }),
  demo_spawn_drop: () => ({ ok: true, drop_id: DR1 }), leave_squad: () => ({ ok: true }),
};
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': '*' };
http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const url = new URL(req.url, 'http://x'); let body = '';
  req.on('data', (c) => (body += c)); req.on('end', () => {
    const send = (code, data) => { res.writeHead(code, { ...cors, 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    const single = /vnd\.pgrst\.object/.test(req.headers.accept || '');
    if (url.pathname === '/auth/v1/user') return send(200, { id: U, aud: 'authenticated', role: 'authenticated', email: 'demo@uni.edu', app_metadata: {}, user_metadata: {}, created_at: iso(now) });
    const m = url.pathname.match(/^\/rest\/v1\/(?:rpc\/)?(.+)$/); if (!m) return send(404, {});
    const name = m[1];
    if (url.pathname.includes('/rpc/')) { const fn = rpcs[name]; if (!fn) return send(404, { message: `no rpc ${name}` }); let b = {}; try { b = body ? JSON.parse(body) : {}; } catch {} return Promise.resolve(fn(b)).then((out) => send(200, out)); }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(201, []);
    const t = tables[name]; if (!t) return send(404, { message: `no table ${name}` });
    let rows = t(); const eq = [...url.searchParams].filter(([, v]) => v.startsWith('eq.'));
    for (const [k, v] of eq) { const val = v.slice(3); rows = rows.filter((r) => String(r[k]) === val || k === 'status' && false); }
    if (single) return rows.length ? send(200, rows[0]) : send(406, { message: 'no rows' });
    send(200, rows);
  });
}).listen(54321, () => console.log('mock supabase on :54321'));
