import { useCallback } from 'react';
import { changeLanguage } from '@/i18n';
import { updateBaseCurrency, updateDisplayCurrency } from '@/lib/exchange-rates';
import { updateUserPreferences } from '@/lib/auth';
import { useAuthStore } from '@/store/authStore';
import type { CurrencyCode, ThemePreference } from '@/types';

export function usePreferences() {
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const patchSettings = useAuthStore((state) => state.patchSettings);

  const saveLanguage = useCallback(
    async (locale: string) => {
      await changeLanguage(locale);
      if (!user) return;
      const settings = await updateUserPreferences({ userId: user.id, locale });
      setUser({ ...user, locale });
      patchSettings({ locale: settings.locale, updatedAt: settings.updatedAt });
    },
    [patchSettings, setUser, user],
  );

  const saveTheme = useCallback(
    async (theme: ThemePreference) => {
      if (!user) return;
      const settings = await updateUserPreferences({ userId: user.id, theme });
      patchSettings({ theme: settings.theme, updatedAt: settings.updatedAt });
    },
    [patchSettings, user],
  );

  const saveDisplayCurrency = useCallback(
    async (displayCurrency: CurrencyCode) => {
      if (!user) return;
      const settings = await updateDisplayCurrency(user.id, displayCurrency);
      patchSettings({ displayCurrency: settings.displayCurrency, updatedAt: settings.updatedAt });
    },
    [patchSettings, user],
  );

  const saveBaseCurrency = useCallback(
    async (baseCurrency: CurrencyCode) => {
      if (!user) return;
      const settings = await updateBaseCurrency(user.id, baseCurrency);
      setUser({ ...user, baseCurrency });
      patchSettings({ baseCurrency: settings.baseCurrency, updatedAt: settings.updatedAt });
    },
    [patchSettings, setUser, user],
  );

  return { saveLanguage, saveTheme, saveDisplayCurrency, saveBaseCurrency };
}
