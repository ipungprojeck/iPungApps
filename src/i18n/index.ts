import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { defaultLocale, getIntlLocale, localeDefinitions, supportedLocales } from './config';
import en from './locales/en.json';
import id from './locales/id.json';

export const LANGUAGE_STORAGE_KEY = 'ipungapps-language';

function readSavedLanguage(): string | null {
  try {
    return localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    return null;
  }
}

const savedLanguage = readSavedLanguage();
const initialLanguage =
  supportedLocales.find((locale) => locale === savedLanguage) ?? defaultLocale;

function applyDocumentLanguage(language: string): void {
  document.documentElement.lang = getIntlLocale(language);
  document
    .querySelector('meta[name="description"]')
    ?.setAttribute('content', i18n.t('common.appDescription'));
}

void i18n.use(initReactI18next).init({
  lng: initialLanguage,
  fallbackLng: defaultLocale,
  supportedLngs: supportedLocales,
  load: 'languageOnly',
  resources: {
    en: { translation: en },
    id: { translation: id },
  },
  interpolation: {
    escapeValue: false,
  },
  returnNull: false,
});

i18n.on('languageChanged', (language) => {
  applyDocumentLanguage(language);
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    return;
  }
});

if (typeof document !== 'undefined') applyDocumentLanguage(initialLanguage);

export async function changeLanguage(language: string): Promise<void> {
  if (!supportedLocales.includes(language as (typeof supportedLocales)[number])) return;
  await i18n.changeLanguage(language);
}

export { defaultLocale, getIntlLocale, localeDefinitions, supportedLocales };
export type { LocaleCode } from './config';
export default i18n;
