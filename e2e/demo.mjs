// Paced, recorded walkthrough of the whole product (video + key screenshots).
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const OUT = process.argv[2]; fs.mkdirSync(OUT, { recursive: true });
const U = '11111111-1111-4111-8111-111111111111';
const jwt = ['e30', Buffer.from(JSON.stringify({ sub: U, role: 'authenticated', aud: 'authenticated', exp: 4102444800, email: 'demo@uni.edu' })).toString('base64url'), 'sig'].join('.');
const session = { access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 99999, expires_at: 4102444800, user: { id: U, aud: 'authenticated', role: 'authenticated', email: 'demo@uni.edu', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } };
const cookie = { name: 'sb-localhost-auth-token', value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url'), domain: 'localhost', path: '/' };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 780 }, recordVideo: { dir: OUT, size: { width: 1280, height: 780 } } });
await ctx.addCookies([cookie]);
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const go = async (p, ms = 1800) => { await page.goto('http://localhost:3000' + p, { waitUntil: 'networkidle' }).catch(() => {}); await page.waitForTimeout(ms); };
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const glide = async (x, y, steps = 18) => page.mouse.move(x, y, { steps });

await go('/', 3500); await shot('01-landing');
await page.mouse.wheel(0, 700); await page.waitForTimeout(1600); await page.mouse.wheel(0, 700); await page.waitForTimeout(1800);
await go('/engineering', 2500); await shot('02-engineering');
await page.mouse.wheel(0, 900); await page.waitForTimeout(1500);

await go('/app', 2500);
// drag-to-book on a free row
const cells = page.locator('[role=gridcell][aria-label$="free"]'); const box = await cells.nth(44).boundingBox();
await glide(box.x + 10, box.y + 10); await page.mouse.down(); await glide(box.x + 10 + 92, box.y + 10, 24); await page.mouse.up();
await page.waitForTimeout(1500); await shot('03-select');
await page.getByPlaceholder('What for? (optional)').fill('Algorithms exam prep'); await page.waitForTimeout(700);
await page.getByRole('button', { name: 'Book', exact: true }).click(); await page.waitForTimeout(2200); await shot('04-booked');

await go('/app/bookings', 1800);
const ci = page.getByRole('button', { name: 'Check in' }); if (await ci.count()) { await shot('05-checkin-open'); await ci.first().click(); await page.waitForTimeout(1800); } await shot('06-checked-in');

await go('/app/squads/22222222-2222-4222-8222-222222222222', 2500);
await page.locator('button[title*="–"]').nth(1).click(); await page.waitForTimeout(1800); await page.mouse.wheel(0, 650); await page.waitForTimeout(1500); await shot('07-squad');

await go('/app/drops/33333333-3333-4333-8333-333333333331', 3000); await shot('08-drop-open');
await page.getByRole('button', { name: /Enter the draw/ }).click(); await page.waitForTimeout(1800); await shot('09-drop-entered');

await go('/app/drops/33333333-3333-4333-8333-333333333332', 2500); await shot('10-drop-result');
await page.getByText('Verify in my browser').click(); await page.waitForTimeout(2200);

await go('/app/timetable', 2200); await shot('11-timetable');
await go('/app/admin', 3000); await shot('12-admin');
const bars = page.locator('svg[role=img] rect[tabindex="0"]'); const bb = await bars.nth(5).boundingBox(); await glide(bb.x + 6, bb.y + 60, 20); await page.waitForTimeout(1500);
await page.mouse.wheel(0, 700); await page.waitForTimeout(2000);

await page.setViewportSize({ width: 390, height: 800 }); await go('/app', 2200); await shot('13-mobile');
const v = page.video(); await ctx.close(); console.log('video:', await v.path()); console.log(errors.length ? 'ERRORS ' + errors.join('|') : 'NO RUNTIME ERRORS'); await browser.close();
