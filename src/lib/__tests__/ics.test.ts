import { describe, expect, it } from 'vitest';
import { buildIcs } from '../ics';

const base = { uid: 'abc', title: 'Algo study', start: new Date('2026-12-03T12:30:00Z'), end: new Date('2026-12-03T14:00:00Z') };

describe('buildIcs', () => {
  it('emits a valid VCALENDAR with UTC times and CRLF endings', () => {
    const s = buildIcs(base);
    expect(s.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true); expect(s.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(s).toContain('DTSTART:20261203T123000Z'); expect(s).toContain('DTEND:20261203T140000Z'); expect(s).toContain('UID:abc@quorum');
    expect(s.replace(/\r\n/g, '').includes('\n')).toBe(false);
  });
  it('escapes commas, semicolons, backslashes and newlines in text', () => {
    const s = buildIcs({ ...base, title: 'A, B; C\\D', location: 'Room 1, Block 2', description: 'line1\nline2' });
    expect(s).toContain('SUMMARY:A\\, B\; C\\\\D'); expect(s).toContain('LOCATION:Room 1\\, Block 2'); expect(s).toContain('DESCRIPTION:line1\\nline2');
  });
  it('folds lines longer than 75 octets', () => {
    const s = buildIcs({ ...base, title: 'x'.repeat(200) });
    for (const line of s.split('\r\n')) expect(line.length).toBeLessThanOrEqual(75);
  });
  it('includes a 15-minute reminder', () => { expect(buildIcs(base)).toContain('TRIGGER:-PT15M'); });
});
