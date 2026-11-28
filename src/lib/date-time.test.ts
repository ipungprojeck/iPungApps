import { describe, expect, it } from 'vitest';
import { formatDate, formatRelativeTime, getLocalDateKey } from './date-time';

describe('locale-aware date and time formatting', () => {
  const now = Date.UTC(2026, 10, 26, 12, 0, 0);

  it('uses the local calendar day for date keys', () => {
    const date = new Date(2026, 10, 27, 0, 30);
    expect(getLocalDateKey(date)).toBe('2026-11-27');
    expect(getLocalDateKey(date.toISOString())).toBe('2026-11-27');
  });

  it('formats the same date using the selected locale', () => {
    const date = '2026-11-20T10:00:00Z';
    const indonesian = formatDate(date, 'id-ID', { dateStyle: 'medium' });
    const english = formatDate(date, 'en-US', { dateStyle: 'medium' });
    expect(indonesian).toContain('2026');
    expect(english).toContain('2026');
    expect(indonesian).not.toBe(english);
  });

  it('formats relative days in the selected locale', () => {
    const threeDaysAgo = now - 3 * 86_400_000;
    expect(formatRelativeTime(threeDaysAgo, 'id-ID', now)).toBe('3 hari yang lalu');
    expect(formatRelativeTime(threeDaysAgo, 'en-US', now)).toBe('3 days ago');
  });

  it('chooses an appropriate relative unit', () => {
    expect(formatRelativeTime(now - 3_600_000, 'en-US', now)).toBe('1 hour ago');
  });
});
