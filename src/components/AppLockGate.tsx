import { LockKeyhole, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Logo } from '@/components/ui/Logo';
import { verifyAppLockPin } from '@/lib/settings-service';
import { useAuthStore } from '@/store/authStore';

export function AppLockGate({ children }: { children: ReactNode }) {
  const user = useAuthStore((state) => state.user);
  const settings = useAuthStore((state) => state.settings);
  if (!user) return <>{children}</>;

  const enabled = settings?.appLockEnabled === true;
  return (
    <LockShell key={user.id} enabled={enabled} userId={user.id} name={user.displayName}>
      {children}
    </LockShell>
  );
}

function LockShell({
  enabled,
  userId,
  name,
  children,
}: {
  enabled: boolean;
  userId: string;
  name: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [unlocked, setUnlocked] = useState(!enabled);
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!enabled || unlocked) return <>{children}</>;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!pin) return;
    setBusy(true);
    setError(false);
    try {
      const valid = await verifyAppLockPin(userId, pin);
      if (valid) {
        setUnlocked(true);
      } else {
        setError(true);
        setPin('');
      }
    } finally {
      setBusy(false);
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
              error={error ? t('appLock.wrongPin') : undefined}
              onChange={(event) => {
                setPin(event.target.value.replace(/\D/g, '').slice(0, 8));
                setError(false);
              }}
            />
            <Button type="submit" fullWidth loading={busy} disabled={pin.length < 4}>
              {t('appLock.unlock')}
            </Button>
          </form>
          <p className="mt-5 flex items-center justify-center gap-2 text-xs text-content-muted">
            <ShieldCheck className="h-4 w-4 text-income-700" aria-hidden="true" />
            {t('appLock.localOnly')}
          </p>
        </div>
      </div>
    </div>
  );
}
