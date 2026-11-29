import { describe, expect, it } from 'vitest';
import { addDays, dateInTz, fmtCountdown, fmtDuration, fmtMin, hhmmToMin, minutesInTz, parsePgRange, parsePgTs, tzOffsetMs, weekdayOf, zonedToUtc } from '../time';

describe('zonedToUtc', () => {
  it('converts campus wall-clock time in a fixed-offset zone (IST, +05:30)', () => {
    expect(zonedToUtc('2026-03-10', 10 * 60, 'Asia/Kolkata').toISOString()).toBe('2026-03-10T04:30:00.000Z');
    expect(zonedToUtc('2026-03-10', 0, 'Asia/Kolkata').toISOString()).toBe('2026-03-09T18:30:00.000Z');
  });
  it('respects DST on both sides of a US transition', () => {
    expect(zonedToUtc('2026-03-07', 12 * 60, 'America/New_York').toISOString()).toBe('2026-03-07T17:00:00.000Z'); // EST
    expect(zonedToUtc('2026-03-09', 12 * 60, 'America/New_York').toISOString()).toBe('2026-03-09T16:00:00.000Z'); // EDT
  });
  it('lands midnight of a DST day correctly (day is 23h long in spring)', () => {
    const a = zonedToUtc('2026-03-08', 0, 'America/New_York'), b = zonedToUtc('2026-03-09', 0, 'America/New_York');
    expect((b.getTime() - a.getTime()) / 3600_000).toBe(23);
  });
  it('lands midnight of a DST day correctly (day is 25h long in autumn)', () => {
    const a = zonedToUtc('2026-11-01', 0, 'America/New_York'), b = zonedToUtc('2026-11-02', 0, 'America/New_York');
    expect((b.getTime() - a.getTime()) / 3600_000).toBe(25);
  });
  it('accepts minutes ≥ 1440 (used for "end of day" = next midnight)', () => {
    expect(zonedToUtc('2026-03-10', 1440, 'Asia/Kolkata').toISOString()).toBe(zonedToUtc('2026-03-11', 0, 'Asia/Kolkata').toISOString());
  });
  it('round-trips with dateInTz / minutesInTz for every half hour of a normal day', () => {
    for (let m = 0; m < 1440; m += 30) {
      const d = zonedToUtc('2026-06-15', m, 'Europe/London');
      expect(dateInTz(d, 'Europe/London')).toBe('2026-06-15');
      expect(minutesInTz(d, 'Europe/London')).toBe(m);
    }
  });
});

describe('date helpers', () => {
  it('tzOffsetMs', () => { expect(tzOffsetMs(Date.UTC(2026, 0, 1), 'Asia/Kolkata')).toBe(5.5 * 3600_000); });
  it('dateInTz crosses the date line correctly', () => {
    const t = Date.UTC(2026, 0, 1, 20, 0);            // 20:00 UTC
    expect(dateInTz(t, 'Asia/Kolkata')).toBe('2026-01-02');
    expect(dateInTz(t, 'America/Los_Angeles')).toBe('2026-01-01');
  });
  it('addDays handles month/year boundaries and negatives', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
  it('weekdayOf matches the SQL convention (0 = Sunday)', () => {
    expect(weekdayOf('2026-11-29')).toBe(0); expect(weekdayOf('2026-11-30')).toBe(1);
  });
});

describe('formatting', () => {
  it('fmtMin', () => { expect(fmtMin(0)).toBe('12am'); expect(fmtMin(9 * 60 + 30)).toBe('9:30am'); expect(fmtMin(12 * 60)).toBe('12pm'); expect(fmtMin(23 * 60 + 5)).toBe('11:05pm'); });
  it('fmtDuration', () => { expect(fmtDuration(90)).toBe('1h 30m'); expect(fmtDuration(120)).toBe('2h'); expect(fmtDuration(45)).toBe('45m'); expect(fmtDuration(0)).toBe('0m'); });
  it('fmtCountdown rounds up and pads', () => { expect(fmtCountdown(61_000)).toBe('1:01'); expect(fmtCountdown(500)).toBe('0:01'); expect(fmtCountdown(3_725_000)).toBe('1:02:05'); expect(fmtCountdown(-5)).toBe('0:00'); });
  it('hhmmToMin', () => { expect(hhmmToMin('08:30')).toBe(510); expect(hhmmToMin('22:00')).toBe(1320); });
});

describe('Postgres timestamp parsing', () => {
  it('parses PostgREST tstzrange text', () => {
    const r = parsePgRange('["2026-12-03 12:30:00+00","2026-12-03 13:30:00+00")')!;
    expect(r.start.toISOString()).toBe('2026-12-03T12:30:00.000Z'); expect(r.end.toISOString()).toBe('2026-12-03T13:30:00.000Z');
  });
  it('handles fractional seconds and non-UTC offsets', () => {
    expect(parsePgTs('2026-12-03 18:00:00.5+05:30').toISOString()).toBe('2026-12-03T12:30:00.500Z');
    expect(parsePgTs('2026-12-03 12:30:00+00').toISOString()).toBe('2026-12-03T12:30:00.000Z');
  });
  it('returns null for junk', () => { expect(parsePgRange('nonsense')).toBeNull(); expect(parsePgRange('empty')).toBeNull(); });
});
