// Timezone-correct helpers with zero dependencies. Everything on screen is shown
// in the *campus* timezone (from app_settings), regardless of the viewer's device.

export function tzOffsetMs(ts: number, tz: string): number {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(new Date(ts))) p[part.type] = part.value;
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return asUtc - Math.floor(ts / 1000) * 1000;
}

/** Wall-clock `minutes` after midnight on `dateStr` (YYYY-MM-DD) in `tz` → real instant. */
export function zonedToUtc(dateStr: string, minutes: number, tz: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutes, 0);
  let t = guess - tzOffsetMs(guess, tz);
  t = guess - tzOffsetMs(t, tz); // second pass settles DST edges
  return new Date(t);
}

export function dateInTz(ts: number | Date, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(typeof ts === 'number' ? new Date(ts) : ts);
}

export function minutesInTz(ts: number | Date, tz: string): number {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
  const parts = f.formatToParts(typeof ts === 'number' ? new Date(ts) : ts);
  const h = +(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const m = +(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

export function addDays(dateStr: string, n: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function weekdayOf(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export const hhmmToMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

export function fmtMin(min: number): string {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  const ap = h >= 12 ? 'pm' : 'am';
  return `${h % 12 === 0 ? 12 : h % 12}${m ? ':' + String(m).padStart(2, '0') : ''}${ap}`;
}

export function fmtTime(ts: string | number | Date, tz: string): string {
  return fmtMin(minutesInTz(new Date(ts), tz));
}

export function fmtDay(dateStr: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

export function fmtDuration(min: number): string {
  const h = Math.floor(min / 60), m = min % 60;
  return [h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ') || '0m';
}

export function fmtCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`;
}

/** Postgres timestamptz text ("2026-03-01 10:00:00+00") → Date, safely across browsers. */
export function parsePgTs(s: string): Date {
  return new Date(s.trim().replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));
}
/** Postgres tstzrange text → {start,end}. */
export function parsePgRange(s: string): { start: Date; end: Date } | null {
  const m = s.match(/^[\[(]"?([^,"]+)"?,\s*"?([^,")\]]+)"?[\])]$/);
  return m ? { start: parsePgTs(m[1]), end: parsePgTs(m[2]) } : null;
}
