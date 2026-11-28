import {
  addDays,
  differenceInCalendarDays,
  endOfMonth,
  endOfYear,
  format,
  parseISO,
  startOfMonth,
  startOfYear,
  subDays,
} from 'date-fns';
import type { ISODate } from '@/types';

export type PeriodKey = 'today' | 'month' | 'year' | 'custom';

export const periodKeys: readonly PeriodKey[] = ['today', 'month', 'year', 'custom'];

/** Maps legacy or unknown values (e.g. a stored `'week'`) onto a supported key. */
export function normalizePeriodKey(value: unknown): PeriodKey {
  return typeof value === 'string' && (periodKeys as readonly string[]).includes(value)
    ? (value as PeriodKey)
    : 'month';
}

export interface DateRange {
  start: ISODate;
  end: ISODate;
}

export interface PeriodOptions {
  today?: Date;
  customStart?: string;
  customEnd?: string;
}

export function toDateKey(value: string | number | Date): string {
  if (value instanceof Date) return format(value, 'yyyy-MM-dd');
  return format(new Date(value), 'yyyy-MM-dd');
}

export function parseDateKey(value: string): Date {
  return parseISO(`${value}T00:00:00`);
}

function isValidDateKey(value: string | undefined): value is string {
  if (!value) return false;
  const parsed = parseDateKey(value);
  return !Number.isNaN(parsed.getTime()) && format(parsed, 'yyyy-MM-dd') === value;
}

export function resolvePeriodRange(period: PeriodKey, options: PeriodOptions = {}): DateRange {
  const today = options.today ?? new Date();

  switch (period) {
    case 'today':
      return { start: toDateKey(today), end: toDateKey(today) };
    case 'year':
      return {
        start: toDateKey(startOfYear(today)),
        end: toDateKey(endOfYear(today)),
      };
    case 'custom': {
      const start = isValidDateKey(options.customStart) ? options.customStart : toDateKey(today);
      const end = isValidDateKey(options.customEnd) ? options.customEnd : start;
      return start <= end ? { start, end } : { start: end, end: start };
    }
    case 'month':
    default:
      return {
        start: toDateKey(startOfMonth(today)),
        end: toDateKey(endOfMonth(today)),
      };
  }
}

export function getRangeLengthDays(range: DateRange): number {
  return differenceInCalendarDays(parseDateKey(range.end), parseDateKey(range.start)) + 1;
}

export function getPreviousRange(range: DateRange): DateRange {
  const length = getRangeLengthDays(range);
  const previousEnd = subDays(parseDateKey(range.start), 1);
  return {
    start: toDateKey(subDays(previousEnd, length - 1)),
    end: toDateKey(previousEnd),
  };
}

export function isDateKeyInRange(dateKey: string, range: DateRange): boolean {
  return dateKey >= range.start && dateKey <= range.end;
}

export interface TimeBucket {
  key: string;
  start: ISODate;
  end: ISODate;
}

export function createDailyBuckets(range: DateRange): TimeBucket[] {
  const buckets: TimeBucket[] = [];
  const length = getRangeLengthDays(range);
  const start = parseDateKey(range.start);
  for (let index = 0; index < length; index += 1) {
    const key = toDateKey(addDays(start, index));
    buckets.push({ key, start: key, end: key });
  }
  return buckets;
}

export function createMonthlyBuckets(range: DateRange): TimeBucket[] {
  const buckets: TimeBucket[] = [];
  let cursor = startOfMonth(parseDateKey(range.start));
  const last = startOfMonth(parseDateKey(range.end));
  while (cursor <= last) {
    const monthEnd = endOfMonth(cursor);
    const start = toDateKey(cursor) < range.start ? range.start : toDateKey(cursor);
    const end = toDateKey(monthEnd) > range.end ? range.end : toDateKey(monthEnd);
    buckets.push({ key: format(cursor, 'yyyy-MM'), start, end });
    cursor = startOfMonth(addDays(monthEnd, 1));
  }
  return buckets;
}

export function createTrendBuckets(range: DateRange): TimeBucket[] {
  return getRangeLengthDays(range) > 62 ? createMonthlyBuckets(range) : createDailyBuckets(range);
}

export function getTrailingMonthKeys(today: Date, count = 6): string[] {
  const keys: string[] = [];
  let cursor = startOfMonth(today);
  for (let index = 0; index < count; index += 1) {
    keys.unshift(format(cursor, 'yyyy-MM'));
    cursor = startOfMonth(subDays(cursor, 1));
  }
  return keys;
}

export function getCustomRangeError(range: DateRange): 'missing' | 'order' | null {
  if (!range.start || !range.end) return 'missing';
  if (range.start > range.end) return 'order';
  return null;
}
