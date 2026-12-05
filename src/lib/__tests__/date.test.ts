import { describe, it, expect } from 'vitest';
import { parseLocalDate, toLocalDateKey, formatJournalDate } from '../date';

describe('journal date helpers', () => {
  it('parses YYYY-MM-DD as the same local calendar day', () => {
    const d = parseLocalDate('2026-01-15');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(0);
    expect(d.getDate()).toBe(15);
  });

  it('round-trips a date key without drifting a day', () => {
    expect(toLocalDateKey('2026-03-01')).toBe('2026-03-01');
    expect(toLocalDateKey('2026-12-31')).toBe('2026-12-31');
  });

  it('formats a date-only value as that day, not the previous one', () => {
    expect(formatJournalDate('2026-01-15')).toMatch(/Jan 15, 2026/);
  });

  it('returns an empty string for unparseable input', () => {
    expect(formatJournalDate('not a date')).toBe('');
  });
});
