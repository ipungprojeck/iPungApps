import { Fingerprint, LockKeyhole, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Logo } from '@/components/ui/Logo';
import { PasswordInput } from '@/components/ui/PasswordInput';
import {
  APP_LOCK_MAX_ATTEMPTS,
  clearAttempts,
  cooldownRemainingMs,
  EMPTY_APP_LOCK_ATTEMPTS,
  isFreshLogin,
  nextAttempts,
  readAttempts,
  readLastActivity,
  shouldLockForInactivity,
  writeAttempts,
  writeLastActivity,
  type AppLockAttempts,
} from '@/lib/app-lock';
import { resetAppLockWithPassword, verifyAppLockPin } from '@/lib/settings-service';
import type { KeyValueStorage } from '@/lib/session';
import { isBiometricSupported, verifyBiometric } from '@/lib/webauthn';
import { useAuthStore } from '@/store/authStore';

function getLocalStorage(): KeyValueStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function AppLockGate({ children }: { children: ReactNode }) {
  const user = useAuthStore((state) => state.user);
  const settings = useAuthStore((state) => state.settings);
  if (!user) return <>{children}</>;

  return (
    <LockShell
      key={user.id}
      userId={user.id}
      name={user.displayName}
      enabled={settings?.appLockEnabled === true}
      delayMinutes={settings?.appLockDelayMinutes ?? 0}
      biometricEnabled={settings?.biometricLockEnabled === true}
      biometricCredentialId={settings?.biometricCredentialId ?? ''}
    >
      {children}
    </LockShell>
  );
}

function LockShell({
  enabled,
  delayMinutes,
  biometricEnabled,
  biometricCredentialId,
  userId,
  name,
  children,
}: {
  enabled: boolean;
  delayMinutes: number;
  biometricEnabled: boolean;
  biometricCredentialId: string;
  userId: string;
  name: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [locked, setLocked] = useState(
    () =>
      enabled &&
      !isFreshLogin(userId) &&
      shouldLockForInactivity(
        readLastActivity(getLocalStorage() ?? emptyStorage, userId),
        delayMinutes,
      ),
  );
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempts, setAttempts] = useState<AppLockAttempts>(() =>
    readAttempts(getLocalStorage() ?? emptyStorage, userId),
  );
  const [now, setNow] = useState(() => Date.now());
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState(false);

  useEffect(() => {
    if (!biometricEnabled || !biometricCredentialId) return;
    let active = true;
    void isBiometricSupported().then((supported) => {
      if (active) setBiometricAvailable(supported);
    });
    return () => {
      active = false;
    };
  }, [biometricEnabled, biometricCredentialId]);

  useEffect(() => {
    if (!attempts.lockedUntil) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= attempts.lockedUntil) window.clearInterval(timer);
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [attempts.lockedUntil]);

  useEffect(() => {
    if (!enabled || locked) return;
    const storage = getLocalStorage();
    if (!storage) return;
    let lastWrite = 0;
    const record = (force = false) => {
      const current = Date.now();
      if (!force && current - lastWrite < 5_000) return;
      lastWrite = current;
      writeLastActivity(storage, userId, current);
    };
    record(true);

    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart'];
    const onActivity = () => record();
    events.forEach((event) => window.addEventListener(event, onActivity, { passive: true }));
    window.addEventListener('scroll', onActivity, { passive: true, capture: true });

    const relockIfIdle = () => {
      // "Immediately" applies when the app is reopened, not while it stays visible.
      if (delayMinutes === 0 && document.visibilityState === 'visible') return;
      if (
        shouldLockForInactivity(readLastActivity(storage, userId), delayMinutes) &&
        useAuthStore.getState().settings?.appLockEnabled
      ) {
        setAttempts(readAttempts(storage, userId));
        setError(false);
        setLocked(true);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        relockIfIdle();
      } else {
        record(true);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    const timer = window.setInterval(relockIfIdle, 30_000);

    return () => {
      events.forEach((event) => window.removeEventListener(event, onActivity));
      window.removeEventListener('scroll', onActivity, { capture: true });
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(timer);
    };
  }, [delayMinutes, enabled, locked, userId]);

  if (!enabled || !locked) return <>{children}</>;

  const storage = getLocalStorage();
  const remainingMs = cooldownRemainingMs(attempts, now);
  const cooldownSeconds = Math.ceil(remainingMs / 1_000);
  const blocked = remainingMs > 0;

  const unlock = () => {
    if (storage) clearAttempts(storage, userId);
    setAttempts(EMPTY_APP_LOCK_ATTEMPTS);
    setLocked(false);
    setPin('');
    setError(false);
    if (storage) writeLastActivity(storage, userId);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!pin || busy || blocked) return;
    const current = storage ? readAttempts(storage, userId) : EMPTY_APP_LOCK_ATTEMPTS;
    if (cooldownRemainingMs(current) > 0) {
      setAttempts(current);
      setNow(Date.now());
      return;
    }
    setBusy(true);
    setError(false);
    try {
      const valid = await verifyAppLockPin(userId, pin);
      if (valid) {
        unlock();
      } else {
        const next = nextAttempts(current, Date.now());
        if (storage) writeAttempts(storage, userId, next);
        setAttempts(next);
        setNow(Date.now());
        setError(true);
        setPin('');
      }
    } finally {
      setBusy(false);
    }
  };

  const unlockWithBiometrics = async () => {
    if (!biometricCredentialId || busy) return;
    setBusy(true);
    try {
      const valid = await verifyBiometric(biometricCredentialId);
      if (valid) {
        unlock();
      } else {
        toast.error(t('appLock.biometricFailed'));
      }
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async () => {
    setResetBusy(true);
    setResetError(false);
    try {
      const next = await resetAppLockWithPassword(userId, resetPassword);
      useAuthStore.getState().patchSettings(next);
      setResetOpen(false);
      setResetPassword('');
      unlock();
      toast.success(t('appLock.resetComplete'));
    } catch {
      setResetError(true);
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex min-h-screen flex-col items-center justify-center overflow-y-auto bg-canvas px-4 py-10">
      <div className="pointer-events-none absolute inset-0 bg-mesh" aria-hidden="true" />
      <div className="relative w-full max-w-sm">
        <div className="flex justify-center">
          <Logo />
        </div>
        <div className="mt-8 rounded-3xl border border-line bg-surface p-6 shadow-elevated sm:p-8">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
            <LockKeyhole className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-5 text-center text-xl font-semibold text-content">
            {t('appLock.title')}
          </h1>
          <p className="mt-2 text-center text-sm text-content-muted">
            {t('appLock.description', { name })}
          </p>
          <form className="mt-6 space-y-4" onSubmit={(event) => void submit(event)}>
            <Input
              id="app-lock-pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              maxLength={8}
              label={t('appLock.pin')}
              placeholder={t('appLock.pinPlaceholder')}
              value={pin}
              disabled={blocked || busy}
              error={
                blocked
                  ? t('appLock.tooManyAttempts', { seconds: cooldownSeconds })
                  : error
                    ? t('appLock.wrongPin', {
                        remaining: Math.max(0, APP_LOCK_MAX_ATTEMPTS - attempts.failures),
                      })
                    : undefined
              }
              onChange={(event) => {
                setPin(event.target.value.replace(/\D/g, '').slice(0, 8));
                setError(false);
              }}
            />
            <Button type="submit" fullWidth loading={busy} disabled={blocked || pin.length < 4}>
              {t('appLock.unlock')}
            </Button>
            {remainingMs > 0 && (
              <p role="status" className="text-center text-xs font-medium text-expense-700">
                {t('appLock.cooldown', { seconds: cooldownSeconds })}
              </p>
            )}
          </form>
          {biometricAvailable && biometricCredentialId && (
            <Button
              variant="secondary"
              fullWidth
              className="mt-3"
              disabled={busy || blocked}
              leftIcon={<Fingerprint className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void unlockWithBiometrics()}
            >
              {t('appLock.useBiometrics')}
            </Button>
          )}
          <button
            type="button"
            onClick={() => {
              setResetPassword('');
              setResetError(false);
              setResetOpen(true);
            }}
            className="mx-auto mt-4 block text-xs font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:text-brand-300"
          >
            {t('appLock.forgotPin')}
          </button>
          <p className="mt-5 flex items-center justify-center gap-2 text-xs text-content-muted">
            <ShieldCheck className="h-4 w-4 text-income-700" aria-hidden="true" />
            {t('appLock.localOnly')}
          </p>
        </div>
      </div>

      <Dialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title={t('appLock.resetTitle')}
        description={t('appLock.resetDescription')}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setResetOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              loading={resetBusy}
              disabled={!resetPassword}
              onClick={() => void submitReset()}
            >
              {t('appLock.resetAction')}
            </Button>
          </div>
        }
      >
        <PasswordInput
          id="app-lock-reset-password"
          label={t('auth.password')}
          autoComplete="current-password"
          value={resetPassword}
          error={resetError ? t('appLock.wrongPassword') : undefined}
          onChange={(event) => {
            setResetPassword(event.target.value);
            setResetError(false);
          }}
        />
      </Dialog>
    </div>
  );
}

const emptyStorage: KeyValueStorage = {
  getItem: () => null,
  setItem: () => undefined,
  removeItem: () => undefined,
};
