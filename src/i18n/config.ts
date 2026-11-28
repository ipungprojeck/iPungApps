export const localeDefinitions = [
  { code: 'id', intlLocale: 'id-ID', flag: '🇮🇩', nameKey: 'languages.id' },
  { code: 'en', intlLocale: 'en-US', flag: '🇺🇸', nameKey: 'languages.en' },
] as const;

export type LocaleCode = (typeof localeDefinitions)[number]['code'];

export const supportedLocales = localeDefinitions.map((locale) => locale.code);
export const defaultLocale: LocaleCode = 'id';

export function getIntlLocale(language: string): string {
  return localeDefinitions.find((locale) => locale.code === language)?.intlLocale ?? language;
}
