// Recorded walkthrough + documentation screenshots, driven against e2e/mock-supabase.mjs.
// usage: node e2e/demo.mjs <video-out-dir> <screenshots-dir>
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const [VID, SHOTS] = [process.argv[2], process.argv[3]]; fs.mkdirSync(VID, { recursive: true }); fs.mkdirSync(SHOTS, { recursive: true });
const U = '11111111-1111-4111-8111-111111111111';
const jwt = ['e30', Buffer.from(JSON.stringify({ sub: U, role: 'authenticated', aud: 'authenticated', exp: 4102444800, email: 'demo@uni.edu' })).toString('base64url'), 'sig'].join('.');
const session = { access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 99999, expires_at: 4102444800, user: { id: U, aud: 'authenticated', role: 'authenticated', email: 'demo@uni.edu', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } };
const cookie = { name: 'sb-localhost-auth-token', value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url'), domain: 'localhost', path: '/' };
const browser = await chromium.launch();
const errors = [];

// 0 · signed-out login screen (separate context, no cookie)
{ const c = await browser.newContext({ viewport: { width: 1280, height: 800 } }); const p = await c.newPage();
  await p.goto('http://localhost:3000/login', { waitUntil: 'networkidle' }); await p.waitForTimeout(2200); await p.screenshot({ path: `${SHOTS}/00-login.png` }); await c.close(); }

const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: VID, size: { width: 1280, height: 800 } } });
await ctx.addCookies([cookie]);
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
// Fake the Realtime websocket handshake so the "Live" indicator is truthful in the demo.
await page.routeWebSocket(/realtime\/v1\/websocket/, (ws) => {
  ws.onMessage((raw) => { let m; try { m = JSON.parse(raw); } catch { return; }
    const arr = Array.isArray(m); const [jr, ref, topic, event] = arr ? m : [m.join_ref, m.ref, m.topic, m.event];
    if (event === 'phx_join' || event === 'heartbeat') ws.send(JSON.stringify(arr ? [jr, ref, topic, 'phx_reply', { status: 'ok', response: {} }] : { join_ref: jr, ref, topic, event: 'phx_reply', payload: { status: 'ok', response: {} } })); });
});
const go = async (p, ms = 1800) => { await page.goto('http://localhost:3000' + p, { waitUntil: 'networkidle' }).catch(() => {}); await page.waitForTimeout(ms); };
const shot = (n) => page.screenshot({ path: `${SHOTS}/${n}.png` });
const glide = (x, y, steps = 18) => page.mouse.move(x, y, { steps });

await go('/', 3800); await shot('01-landing');
await page.mouse.wheel(0, 650); await page.waitForTimeout(1500); await page.mouse.wheel(0, 650); await page.waitForTimeout(1800);
await go('/engineering', 2600); await shot('11-engineering');
await page.getByRole('button', { name: /Run 1,000 users/ }).scrollIntoViewIfNeeded(); await page.getByRole('button', { name: /Run 1,000 users/ }).click();
await page.waitForTimeout(6000); await page.locator('text=Integrity audit').scrollIntoViewIfNeeded().catch(() => {}); await page.waitForTimeout(800); await shot('12-load-lab');

await go('/app', 2500);
await page.getByRole('button', { name: /Tue.*1 Dec/ }).click(); await page.waitForTimeout(1800);   // tomorrow: a full open day, independent of the time you run this
const cells = page.locator('[role=gridcell][aria-label$="free"]'); const box = await cells.nth(23 * 28 / 28 + 30).boundingBox();
await glide(box.x + 10, box.y + 10); await page.mouse.down(); await glide(box.x + 10 + 120, box.y + 10, 24); await page.mouse.up();
await page.waitForTimeout(1500); await shot('02-explore-select');
await page.getByPlaceholder('What for? (optional)').fill('Algorithms exam prep'); await page.waitForTimeout(700);
await page.getByRole('button', { name: 'Book', exact: true }).click(); await page.waitForTimeout(2200); await shot('03-explore-booked');

await go('/app/bookings', 1800);
const ci = page.getByRole('button', { name: 'Check in' }); await shot('04-bookings-checkin'); if (await ci.count()) { await ci.first().click(); await page.waitForTimeout(1800); }

await go('/app/squads/22222222-2222-4222-8222-222222222222', 2500);
await page.locator('button[title*="–"]').nth(1).click(); await page.waitForTimeout(1800); await page.waitForTimeout(800); await page.screenshot({ path: `${SHOTS}/05-squad-finder.png`, fullPage: true }); await page.mouse.wheel(0, 380); await page.waitForTimeout(1200);

await go('/app/drops/33333333-3333-4333-8333-333333333331', 3000); await shot('06-drop-lobby');
await page.getByRole('button', { name: /Enter the draw/ }).click(); await page.waitForTimeout(1800);

await go('/app/drops/33333333-3333-4333-8333-333333333332', 2500);
await page.getByText('Verify in my browser').click(); await page.waitForTimeout(3200); await page.mouse.wheel(0, 430); await page.waitForTimeout(900); await shot('07-drop-results-verified');

await go('/app/timetable', 2200); await shot('08-timetable');
await go('/app/admin', 3200); await shot('09-admin');
const bars = page.locator('svg[role=img] rect[tabindex="0"]'); const bb = await bars.nth(5).boundingBox(); await glide(bb.x + 6, bb.y + 60, 20); await page.waitForTimeout(1200);
await page.mouse.wheel(0, 640); await page.waitForTimeout(2000); await shot('10-admin-usage');

await page.setViewportSize({ width: 390, height: 844 }); await go('/app', 2400); await shot('13-mobile-explore');
const v = page.video(); await ctx.close(); console.log('video:', await v.path()); console.log(errors.length ? 'ERRORS ' + errors.join('|') : 'NO RUNTIME ERRORS'); await browser.close();
