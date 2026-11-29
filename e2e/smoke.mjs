// Headless-browser smoke test across every screen. Requires: mock-supabase on :54321, `next dev` on :3000.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
import fs from 'node:fs';

const OUT = process.argv[2] || '/tmp/shots'; fs.mkdirSync(OUT, { recursive: true });
const U = '11111111-1111-4111-8111-111111111111';
const jwt = ['e30', Buffer.from(JSON.stringify({ sub: U, role: 'authenticated', aud: 'authenticated', exp: 4102444800, email: 'demo@uni.edu' })).toString('base64url'), 'sig'].join('.');
const session = { access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 99999, expires_at: 4102444800, user: { id: U, aud: 'authenticated', role: 'authenticated', email: 'demo@uni.edu', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } };
const cookie = { name: 'sb-localhost-auth-token', value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url'), domain: 'localhost', path: '/' };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 });
await ctx.addCookies([cookie]);
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|realtime|net::ERR|Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`); });

const visit = async (path, name, wait = 1500, act) => {
  await page.goto('http://localhost:3000' + path, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(wait); if (act) await act();
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false }); console.log('ok', path);
};
await visit('/', 'landing', 2500);
await visit('/engineering', 'engineering', 1500);
await visit('/login', 'login-redirect', 800); // signed in → redirected to /app
await visit('/app', 'explore', 2000, async () => {
  const cells = page.locator('[role=gridcell][aria-label$="free"]');
  const n = await cells.count(); console.log('free cells:', n);
  const a = cells.nth(Math.min(40, n - 1)), box = await a.boundingBox();
  if (box) { await page.mouse.move(box.x + 8, box.y + 8); await page.mouse.down(); await page.mouse.move(box.x + 8 + 70, box.y + 8, { steps: 5 }); await page.mouse.up(); }
  await page.waitForTimeout(700);
});
const bar = await page.getByRole('button', { name: 'Book', exact: true }).count(); console.log('booking bar visible:', bar > 0);
if (bar) { await page.getByRole('button', { name: 'Book', exact: true }).click(); await page.waitForTimeout(1200); await page.screenshot({ path: `${OUT}/explore-booked.png` }); }
await visit('/app/bookings', 'bookings', 1800, async () => { const b = page.getByRole('button', { name: 'Check in' }); console.log('check-in button:', await b.count()); if (await b.count()) { await b.first().click(); await page.waitForTimeout(800); } });
await visit('/app/squads', 'squads');
await visit('/app/squads/22222222-2222-4222-8222-222222222222', 'squad-detail', 2500, async () => { await page.locator('button[title*="–"]').first().click().catch(() => {}); await page.waitForTimeout(1200); });
await visit('/app/drops', 'drops');
await visit('/app/drops/33333333-3333-4333-8333-333333333331', 'drop-open', 1500);
await visit('/app/drops/33333333-3333-4333-8333-333333333332', 'drop-results', 2000, async () => { await page.getByText('Verify in my browser').click().catch(() => {}); await page.waitForTimeout(1500); });
await visit('/app/timetable', 'timetable');
if (process.env.MOCK_ROLE === 'admin') {
  await visit('/app/admin', 'admin', 2500, async () => { await page.locator('svg[role=img] rect[tabindex="0"]').nth(8).hover(); await page.waitForTimeout(400); });
  await page.getByRole('button', { name: 'Table view' }).first().click(); await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/admin-table.png` });
}
await ctx.setDefaultTimeout(5000);
await page.setViewportSize({ width: 390, height: 844 });
await visit('/app', 'explore-mobile', 1800);
await visit('/', 'landing-mobile', 1500);

console.log(problems.length ? 'PROBLEMS:\n' + [...new Set(problems)].join('\n') : 'NO RUNTIME ERRORS');
await browser.close();
