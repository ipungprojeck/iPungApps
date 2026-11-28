import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Download, KeyRound, LockKeyhole, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { downloadBlob } from '@/lib/data-portability';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { buildVaultBackup, createVault, unlockVault } from '@/lib/vault-service';
import { VAULT_PIN_MIN_LENGTH } from '@/lib/vault-crypto';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import type { VaultMeta } from '@/types';

interface VaultPanelProps {
  meta: VaultMeta | undefined;
  credentialCount: number;
}

const iconTone = {
  locked: 'bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-300',
  unlocked: 'bg-income-50 text-income-700 dark:bg-income-500/10 dark:text-income-300',
} as const;

export function VaultPanel({ meta, credentialCount }: VaultPanelProps) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const user = useAuthStore((state) => state.user);
  const key = useVaultStore((state) => state.key);
  const unlockStore = useVaultStore((state) => state.unlock);
  const lockStore = useVaultStore((state) => state.lock);
  const [pin, setPin] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [attempts, setAttempts] = useState(0);

  const unlocked = key != null;
  const mode = !meta ? 'setup' : unlocked ? 'unlocked' : 'locked';
  const title = t(
    mode === 'setup'
      ? 'business.vault.setupTitle'
      : mode === 'unlocked'
        ? 'business.vault.unlockedTitle'
        : 'business.vault.lockedTitle',
  );
  const hint = t(
    mode === 'setup'
      ? 'business.vault.setupHint'
      : mode === 'unlocked'
        ? 'business.vault.unlockedHint'
        : 'business.vault.lockedHint',
    { count: credentialCount },
  );

  const handleSetup = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setError(undefined);
    if (pin.length < VAULT_PIN_MIN_LENGTH) {
      setError(t('business.vault.pinTooShort', { count: VAULT_PIN_MIN_LENGTH }));
      return;
    }
    if (pin !== confirmation) {
      setError(t('business.vault.pinMismatch'));
      return;
    }
    setBusy(true);
    try {
      const nextKey = await createVault(user.id, pin);
      unlockStore(nextKey);
      setPin('');
      setConfirmation('');
      toast.success(t('business.vault.setupDone'));
    } catch (caught) {
      const messageKey = getFinanceErrorMessage(caught);
      setError(t(messageKey));
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setError(undefined);
    setBusy(true);
    try {
      const nextKey = await unlockVault(user.id, pin);
      unlockStore(nextKey);
      setPin('');
      setAttempts(0);
      toast.success(t('business.vault.unlockedToast'));
    } catch (caught) {
      const messageKey = getFinanceErrorMessage(caught);
      setError(t(messageKey));
      setPin('');
      setAttempts((current) => current + 1);
    } finally {
      setBusy(false);
    }
  };

  const handleLock = () => {
    lockStore();
    setError(undefined);
    toast.info(t('business.vault.lockedToast'));
  };

  const handleExport = async () => {
    if (!user) return;
    setExporting(true);
    try {
      const backup = await buildVaultBackup(user.id);
      const fileName = `ipungapps-vault-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const started = downloadBlob(
        new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
        fileName,
      );
      if (!started) throw new Error('DOWNLOAD_UNAVAILABLE');
      toast.success(t('business.vault.backupDone', { count: backup.credentials.length }));
    } catch (caught) {
      toast.error(t(getFinanceErrorMessage(caught)));
    } finally {
      setExporting(false);
    }
  };

  return (
    <section
      aria-label={t('business.vault.region')}
      className="overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="relative">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={`${mode}-${attempts}`}
                initial={reduceMotion ? false : { scale: 0.7, rotate: -14, opacity: 0 }}
                animate={
                  reduceMotion
                    ? { opacity: 1 }
                    : {
                        scale: 1,
                        rotate: 0,
                        opacity: 1,
                        x: attempts > 0 && mode === 'locked' ? [0, -6, 6, -4, 4, 0] : 0,
                      }
                }
                exit={reduceMotion ? { opacity: 0 } : { scale: 0.7, rotate: 14, opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                  mode === 'unlocked' ? iconTone.unlocked : iconTone.locked
                }`}
              >
                {mode === 'unlocked' ? (
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <LockKeyhole className="h-5 w-5" aria-hidden="true" />
                )}
              </motion.span>
            </AnimatePresence>
            {mode === 'unlocked' && !reduceMotion && (
              <motion.span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-income-400"
                initial={{ opacity: 0.55, scale: 0.8 }}
                animate={{ opacity: 0, scale: 1.45 }}
                transition={{ duration: 0.7, ease: 'easeOut' }}
              />
            )}
          </div>
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 font-bold text-content">
              {title}
              {mode === 'unlocked' && (
                <span className="rounded-full bg-income-50 px-2 py-0.5 text-[11px] font-semibold text-income-700 dark:bg-income-500/10 dark:text-income-300">
                  {t('business.vault.openBadge')}
                </span>
              )}
            </p>
            <p className="mt-0.5 text-xs leading-5 text-content-muted">{hint}</p>
          </div>
        </div>

        {mode === 'setup' && (
          <form
            className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
            onSubmit={(event) => void handleSetup(event)}
          >
            <PasswordInput
              id="vault-pin"
              label={t('business.vault.pin')}
              value={pin}
              onChange={(event) => setPin(event.currentTarget.value)}
              autoComplete="new-password"
              hint={t('business.vault.pinHint', { count: VAULT_PIN_MIN_LENGTH })}
            />
            <PasswordInput
              id="vault-pin-confirm"
              label={t('business.vault.pinConfirm')}
              value={confirmation}
              onChange={(event) => setConfirmation(event.currentTarget.value)}
              autoComplete="new-password"
            />
            <Button
              type="submit"
              loading={busy}
              leftIcon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
            >
              {t('business.vault.create')}
            </Button>
          </form>
        )}

        {mode === 'locked' && (
          <form
            className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
            onSubmit={(event) => void handleUnlock(event)}
          >
            <PasswordInput
              id="vault-pin-unlock"
              label={t('business.vault.pin')}
              value={pin}
              onChange={(event) => setPin(event.currentTarget.value)}
              autoComplete="current-password"
            />
            <Button
              type="submit"
              loading={busy}
              leftIcon={<LockKeyhole className="h-4 w-4" aria-hidden="true" />}
            >
              {t('business.vault.unlock')}
            </Button>
          </form>
        )}

        {mode === 'unlocked' && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              loading={exporting}
              leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void handleExport()}
            >
              {t('business.vault.exportBackup')}
            </Button>
            <Button
              variant="ghost"
              leftIcon={<LockKeyhole className="h-4 w-4" aria-hidden="true" />}
              onClick={handleLock}
            >
              {t('business.vault.lockNow')}
            </Button>
          </div>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-xl bg-expense-50 px-3 py-2 text-sm text-expense-700 dark:bg-expense-500/10 dark:text-expense-300"
        >
          {error}
        </p>
      )}
    </section>
  );
}
