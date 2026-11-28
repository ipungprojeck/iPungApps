import { describe, expect, it } from 'vitest';
import {
  createMonthlyBuckets,
  createTrendBuckets,
  getCustomRangeError,
  getPreviousRange,
  getRangeLengthDays,
  getTrailingMonthKeys,
  isDateKeyInRange,
  normalizePeriodKey,
  resolvePeriodRange,
} from './periods';

const today = new Date(2026, 10, 26);

describe('resolvePeriodRange', () => {
  it('resolves today, month, and year ranges', () => {
    expect(resolvePeriodRange('today', { today })).toEqual({
      start: '2026-11-26',
      end: '2026-11-26',
    });
    expect(resolvePeriodRange('month', { today })).toEqual({
      start: '2026-11-01',
      end: '2026-11-30',
    });
    expect(resolvePeriodRange('year', { today })).toEqual({
      start: '2026-01-01',
      end: '2026-12-31',
    });
  });

  it('falls back to the month period for legacy or unknown values', () => {
    expect(normalizePeriodKey('week')).toBe('month');
    expect(normalizePeriodKey('quarter')).toBe('month');
    expect(normalizePeriodKey(undefined)).toBe('month');
    expect(normalizePeriodKey('year')).toBe('year');
    expect(normalizePeriodKey('custom')).toBe('custom');
  });

  it('normalises reversed custom ranges and falls back for invalid dates', () => {
    expect(
      resolvePeriodRange('custom', { today, customStart: '2026-11-20', customEnd: '2026-11-10' }),
    ).toEqual({ start: '2026-11-10', end: '2026-11-20' });
    expect(
      resolvePeriodRange('custom', { today, customStart: '2026-02-30', customEnd: '' }),
    ).toEqual({ start: '2026-11-26', end: '2026-11-26' });
    expect(
      resolvePeriodRange('custom', { today, customStart: '2026-11-05', customEnd: '2026-11-09' }),
    ).toEqual({ start: '2026-11-05', end: '2026-11-09' });
  });
});

describe('range helpers', () => {
  it('computes inclusive range length and the equal-length previous range', () => {
    const range = { start: '2026-11-01', end: '2026-11-30' };
    expect(getRangeLengthDays(range)).toBe(30);
    expect(getPreviousRange(range)).toEqual({ start: '2026-10-02', end: '2026-10-31' });
    expect(getPreviousRange({ start: '2026-11-26', end: '2026-11-26' })).toEqual({
      start: '2026-11-25',
      end: '2026-11-25',
    });
    expect(getPreviousRange({ start: '2026-01-01', end: '2026-01-31' })).toEqual({
      start: '2025-12-01',
      end: '2025-12-31',
    });
  });

  it('checks inclusive membership and custom range errors', () => {
    const range = { start: '2026-11-01', end: '2026-11-30' };
    expect(isDateKeyInRange('2026-11-01', range)).toBe(true);
    expect(isDateKeyInRange('2026-11-30', range)).toBe(true);
    expect(isDateKeyInRange('2026-12-01', range)).toBe(false);
    expect(getCustomRangeError({ start: '2026-11-01', end: '2026-11-02' })).toBeNull();
    expect(getCustomRangeError({ start: '2026-11-02', end: '2026-11-01' })).toBe('order');
    expect(getCustomRangeError({ start: '', end: '2026-11-01' })).toBe('missing');
  });
});

describe('time buckets', () => {
  it('uses daily buckets for short ranges and monthly buckets for long ones', () => {
    const daily = createTrendBuckets({ start: '2026-11-24', end: '2026-11-26' });
    expect(daily.map((bucket) => bucket.key)).toEqual(['2026-11-24', '2026-11-25', '2026-11-26']);

    const monthly = createTrendBuckets({ start: '2026-01-15', end: '2026-04-10' });
    expect(monthly).toEqual([
      { key: '2026-01', start: '2026-01-15', end: '2026-01-31' },
      { key: '2026-02', start: '2026-02-01', end: '2026-02-28' },
      { key: '2026-03', start: '2026-03-01', end: '2026-03-31' },
      { key: '2026-04', start: '2026-04-01', end: '2026-04-10' },
    ]);
  });

  it('clips monthly buckets to the range and lists trailing months', () => {
    expect(createMonthlyBuckets({ start: '2025-12-20', end: '2026-01-05' })).toEqual([
      { key: '2025-12', start: '2025-12-20', end: '2025-12-31' },
      { key: '2026-01', start: '2026-01-01', end: '2026-01-05' },
    ]);
    expect(getTrailingMonthKeys(today, 3)).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(getTrailingMonthKeys(new Date(2026, 1, 10), 3)).toEqual([
      '2025-12',
      '2026-01',
      '2026-02',
    ]);
  });
});
