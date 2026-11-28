import { describe, expect, it } from 'vitest';
import { defaultLocale, getIntlLocale, supportedLocales } from './config';
import en from './locales/en.json';
import id from './locales/id.json';

function flattenKeys(value: unknown, prefix = ''): string[] {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

function collectInterpolationTokens(
  value: unknown,
  prefix = '',
  tokens = new Map<string, Set<string>>(),
) {
  if (typeof value === 'string') {
    const key = prefix.replace(/_(one|other)$/, '');
    const matches = value.matchAll(/{{\s*([^}\s]+)\s*}}/g);
    const entry = tokens.get(key) ?? new Set<string>();
    for (const match of matches) {
      if (match[1]) entry.add(match[1]);
    }
    tokens.set(key, entry);
    return tokens;
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      collectInterpolationTokens(child, prefix ? `${prefix}.${key}` : key, tokens);
    }
  }
  return tokens;
}

describe('localization resources', () => {
  it('defaults to Indonesian and maps language codes to Intl locales', () => {
    expect(defaultLocale).toBe('id');
    expect(supportedLocales).toEqual(['id', 'en']);
    expect(getIntlLocale('id')).toBe('id-ID');
    expect(getIntlLocale('en')).toBe('en-US');
  });

  it('keeps Indonesian and English translation keys in parity', () => {
    const normalizePluralKey = (key: string) => key.replace(/_(one|other)$/, '');
    expect([...new Set(flattenKeys(id).map(normalizePluralKey))].sort()).toEqual(
      [...new Set(flattenKeys(en).map(normalizePluralKey))].sort(),
    );
  });

  it('keeps interpolation tokens in parity', () => {
    const serialize = (value: unknown) =>
      Object.fromEntries(
        [...collectInterpolationTokens(value)].map(([key, tokens]) => [key, [...tokens].sort()]),
      );
    expect(serialize(id)).toEqual(serialize(en));
  });
});
