import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast, Toaster } from 'sonner';
import { useUIStore } from '@/store/uiStore';
import { initializeAuth, useAuthStore } from '@/store/authStore';
import { MoneyProvider } from '@/components/MoneyProvider';
import { useMoney } from '@/hooks/useMoney';
import { dispatchReminderNotifications } from '@/lib/notifications';
import { isSessionExpired } from '@/lib/session';
import { applyAccentColor } from '@/lib/theme';
import { AppLockGate } from '@/components/AppLockGate';
import type { CurrencyCode } from '@/types';

function ThemeManager() {
  const theme = useUIStore((state) => state.theme);
  const accent = useAuthStore((state) => state.settings?.accentColor ?? 'indigo');

  useEffect(() => {
    applyAccentColor(accent);
  }, [accent]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const isDark = theme === 'dark' || (theme === 'system' && mediaQuery.matches);
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    };

    applyTheme();
    mediaQuery.addEventListener('change', applyTheme);
    return () => mediaQuery.removeEventListener('change', applyTheme);
  }, [theme]);

  return null;
}

function SessionManager() {
  const { t } = useTranslation();
  const status = useAuthStore((state) => state.status);

  useEffect(() => {
    void initializeAuth().catch(() => {
      useAuthStore.setState({ status: 'anonymous' });
    });
  }, []);

  useEffect(() => {
    if (status !== 'authenticated') return;
    const recordActivity = () => useAuthStore.getState().touch();
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach((event) => window.addEventListener(event, recordActivity, { passive: true }));
    window.addEventListener('scroll', recordActivity, { passive: true, capture: true });

    const expireIfIdle = () => {
      const session = useAuthStore.getState().session;
      if (!session || !isSessionExpired(session)) return false;
      useAuthStore.getState().signOut();
      toast.warning(t('auth.sessionExpired'), {
        description: t('auth.sessionExpiredDescription'),
      });
      return true;
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        expireIfIdle();
      } else {
        // Persist the moment the user left so background time counts as inactivity.
        useAuthStore.getState().touch(true);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    const timer = window.setInterval(expireIfIdle, 30_000);

    return () => {
      events.forEach((event) => window.removeEventListener(event, recordActivity));
      window.removeEventListener('scroll', recordActivity, { capture: true });
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(timer);
    };
  }, [status, t]);

  return null;
}

function NotificationScheduler() {
  const { t } = useTranslation();
  const money = useMoney();
  const user = useAuthStore((state) => state.user);
  const settings = useAuthStore((state) => state.settings);

  useEffect(() => {
    if (!user || !settings?.notificationsEnabled) return;
    const options = {
      dueDebts: settings.dueDateRemindersEnabled,
      budgets: settings.budgetAlertsEnabled,
    };
    const run = () => {
      void dispatchReminderNotifications(
        user.id,
        t as unknown as (key: string, options?: Record<string, unknown>) => string,
        (amountMinor, currency) => money.money(amountMinor, currency as CurrencyCode),
        new Date(),
        options,
      ).catch(() => undefined);
    };
    const initial = window.setTimeout(run, 4_000);
    const interval = window.setInterval(run, 15 * 60_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [money, settings, t, user]);

  return null;
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <>
      <ThemeManager />
      <SessionManager />
      <MoneyProvider>
        <NotificationScheduler />
        <AppLockGate>{children}</AppLockGate>
      </MoneyProvider>
      <Toaster
        position="top-right"
        richColors
        closeButton
        toastOptions={{
          duration: 4000,
        }}
      />
    </>
  );
}
