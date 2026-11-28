export function getLocalDateKey(value: string | number | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface FormatDateOptions {
  dateStyle?: 'full' | 'long' | 'medium' | 'short';
  timeStyle?: 'full' | 'long' | 'medium' | 'short';
}

export function formatDate(
  value: string | number | Date,
  locale = 'id-ID',
  options: FormatDateOptions = { dateStyle: 'medium' },
): string {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat(locale, options).format(date);
}

export function formatRelativeTime(
  value: string | number | Date,
  locale = 'id-ID',
  now = Date.now(),
): string {
  const date = value instanceof Date ? value : new Date(value);
  const differenceInSeconds = (date.getTime() - now) / 1000;
  const absoluteSeconds = Math.abs(differenceInSeconds);

  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['week', 604_800],
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ];

  const [unit, seconds] =
    units.find(([, divisor]) => absoluteSeconds >= divisor) ?? (['second', 1] as const);
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
    Math.round(differenceInSeconds / seconds),
    unit,
  );
}
