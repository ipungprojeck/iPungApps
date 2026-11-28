import type { AccentColor } from '@/types';

export const brandShades = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;

type Palette = readonly [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];

const accentPalettes: Record<AccentColor, Palette> = {
  indigo: [
    '#eef2ff',
    '#e0e7ff',
    '#c7d2fe',
    '#a5b4fc',
    '#818cf8',
    '#6366f1',
    '#4f46e5',
    '#4338ca',
    '#3730a3',
    '#312e81',
    '#1e1b4b',
  ],
  violet: [
    '#f5f3ff',
    '#ede9fe',
    '#ddd6fe',
    '#c4b5fd',
    '#a78bfa',
    '#8b5cf6',
    '#7c3aed',
    '#6d28d9',
    '#5b21b6',
    '#4c1d95',
    '#2e1065',
  ],
  emerald: [
    '#ecfdf5',
    '#d1fae5',
    '#a7f3d0',
    '#6ee7b7',
    '#34d399',
    '#10b981',
    '#059669',
    '#047857',
    '#065f46',
    '#064e3b',
    '#022c22',
  ],
  rose: [
    '#fff1f2',
    '#ffe4e6',
    '#fecdd3',
    '#fda4af',
    '#fb7185',
    '#f43f5e',
    '#e11d48',
    '#be123c',
    '#9f1239',
    '#881337',
    '#4c0519',
  ],
  amber: [
    '#fffbeb',
    '#fef3c7',
    '#fde68a',
    '#fcd34d',
    '#fbbf24',
    '#f59e0b',
    '#d97706',
    '#b45309',
    '#92400e',
    '#78350f',
    '#451a03',
  ],
  sky: [
    '#f0f9ff',
    '#e0f2fe',
    '#bae6fd',
    '#7dd3fc',
    '#38bdf8',
    '#0ea5e9',
    '#0284c7',
    '#0369a1',
    '#075985',
    '#0c4a6e',
    '#082f49',
  ],
};

export const accentOptions = (Object.keys(accentPalettes) as AccentColor[]).map((value) => ({
  value,
  swatch: accentPalettes[value][6],
}));

export function isAccentColor(value: unknown): value is AccentColor {
  return typeof value === 'string' && value in accentPalettes;
}

export function hexToRgbTriplet(hex: string): string {
  const normalized = hex.replace('#', '');
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  return `${red} ${green} ${blue}`;
}

export function getAccentSwatch(accent: AccentColor): string {
  return accentPalettes[accent][6];
}

/** Deeper accent shade for surfaces that carry white text (keeps AA contrast). */
export function getAccentDeepSwatch(accent: AccentColor): string {
  return accentPalettes[accent][8];
}

export function applyAccentColor(accent: AccentColor): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const palette = accentPalettes[accent] ?? accentPalettes.indigo;
  brandShades.forEach((shade, index) => {
    const hex = palette[index];
    if (hex) root.style.setProperty(`--brand-${shade}`, hexToRgbTriplet(hex));
  });
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', palette[6] ?? '#4f46e5');
}
