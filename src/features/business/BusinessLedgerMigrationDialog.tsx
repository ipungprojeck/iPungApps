import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';
import { db } from '@/db';
import { useMoney } from '@/hooks/useMoney';
import { calculateWalletBalances } from '@/lib/balances';
import { createBackup } from '@/lib/backup-service';
import {
  getBusinessLedgerMigrationCandidates,
  migrateBusinessLedger,
} from '@/lib/business-ledger-migration';
import { convertMoney } from '@/lib/currency';
import { downloadBlob } from '@/lib/data-portability';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { useAuthStore } from '@/store/authStore';
import type { Wallet } from '@/types';
import { walletLabel } from '@/features/planning-shared/planning-utils';

export function BusinessLedgerMigrationDialog() {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const [skippedUserId, setSkippedUserId] = useState<string>();
  const [walletId, setWalletId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const skipped =
    !!user &&
    (skippedUserId === user.id ||
      (typeof window !== 'undefined' &&
        window.localStorage.getItem(`business-ledger-migration-skipped:${user.id}`) === '1'));

  const skipMigration = () => {
    if (user) setSkippedUserId(user.id);
    if (user && typeof window !== 'undefined') {
      window.localStorage.setItem(`business-ledger-migration-skipped:${user.id}`, '1');
    }
  };

  const data = useLiveQuery(async () => {
    if (!user) return undefined;
    const [candidates, wallets, transactions] = await Promise.all([
      getBusinessLedgerMigrationCandidates(user.id),
      db.wallets
        .where('userId')
        .equals(user.id)
        .filter((wallet) => !wallet.deletedAt && !wallet.isArchived)
        .toArray(),
      db.transactions.where('userId').equals(user.id).toArray(),
    ]);
    return { candidates, wallets, transactions };
  }, [user?.id]);

  const wallets = useMemo(() => data?.wallets ?? [], [data?.wallets]);
  const selectedWalletId = wallets.some((wallet) => wallet.id === walletId)
    ? walletId
    : (wallets[0]?.id ?? '');
  const selectedWallet = wallets.find((wallet) => wallet.id === selectedWalletId);
  const walletBalances = useMemo(
    () => calculateWalletBalances(wallets, data?.transactions ?? []),
    [data?.transactions, wallets],
  );
  const candidateItems = data?.candidates.items ?? [];
  const candidateSales = data?.candidates.sales ?? [];
  const purchaseTotal = selectedWallet
    ? candidateItems.reduce<number | null>((total, item) => {
        if (total == null) return null;
        const converted = convertMoney(item.buyPriceMinor, item.currency, selectedWallet.currency, {
          rates: money.rates,
          rateBaseCurrency: money.baseCurrency,
        });
        return converted == null ? null : total + converted;
      }, 0)
    : null;
  const currentBalance = selectedWallet ? (walletBalances.get(selectedWallet.id) ?? 0) : 0;

  const backup = async () => {
    if (!user) return;
    setBusy(true);
    setError(undefined);
    try {
      const file = new Blob([JSON.stringify(await createBackup(user.id), null, 2)], {
        type: 'application/json',
      });
      if (!downloadBlob(file, `ipungapps-backup-${new Date().toISOString().slice(0, 10)}.json`)) {
        throw new Error('download_failed');
      }
      toast.success(t('settings.backupExported'));
    } catch (caught) {
      const message = getFinanceErrorMessage(caught);
      setError(t(message));
      toast.error(t(message));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!user || !selectedWalletId) return;
    setBusy(true);
    setError(undefined);
    try {
      await migrateBusinessLedger(user.id, selectedWalletId, {
        baseCurrency: money.baseCurrency,
        rates: money.rates,
      });
      setSkippedUserId(undefined);
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(`business-ledger-migration-skipped:${user.id}`);
      }
      toast.success(t('business.migration.done'));
    } catch (caught) {
      const message = getFinanceErrorMessage(caught);
      setError(t(message));
      toast.error(t(message));
    } finally {
      setBusy(false);
    }
  };

  if (!data || (candidateItems.length === 0 && candidateSales.length === 0)) return null;

  return (
    <>
      {skipped ? (
        <div className="fixed bottom-24 right-4 z-50 flex max-w-lg flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning-200 bg-warning-50/70 p-4 text-sm text-warning-900 shadow-elevated dark:border-warning-500/25 dark:bg-warning-500/10 dark:text-warning-100">
          <span>{t('business.migration.reminder')}</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setSkippedUserId(undefined);
              if (user && typeof window !== 'undefined') {
                window.localStorage.removeItem(`business-ledger-migration-skipped:${user.id}`);
              }
            }}
          >
            {t('business.migration.continue')}
          </Button>
        </div>
      ) : (
        <PlanningEditor
          open
          onClose={skipMigration}
          title={t('business.migration.title')}
          description={t('business.migration.description')}
          size="md"
          footer={
            <>
              <Button variant="secondary" onClick={skipMigration} disabled={busy}>
                {t('business.migration.skip')}
              </Button>
              <Button variant="secondary" onClick={() => void backup()} loading={busy}>
                {t('business.migration.backup')}
              </Button>
              <Button onClick={() => void confirm()} loading={busy} disabled={!selectedWalletId}>
                {t('business.migration.confirm')}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <p className="rounded-xl border border-warning-200 bg-warning-50/70 p-3 text-sm text-warning-900 dark:border-warning-500/25 dark:bg-warning-500/10 dark:text-warning-100">
              {t('business.migration.backupHint')}
            </p>
            <Select
              label={t('business.migration.wallet')}
              value={selectedWalletId}
              onChange={(event) => setWalletId(event.currentTarget.value)}
              options={wallets.map((wallet: Wallet) => ({
                value: wallet.id,
                label: `${walletLabel(wallet, t)} · ${wallet.currency}`,
              }))}
            />
            {selectedWallet && (
              <div className="grid gap-2 rounded-xl border border-line bg-surface-muted/50 p-3 text-sm sm:grid-cols-2">
                <p>
                  {t('business.migration.before')}:{' '}
                  {money.format(currentBalance, selectedWallet.currency)}
                </p>
                <p>
                  {t('business.migration.after')}:{' '}
                  {purchaseTotal == null
                    ? t('business.migration.noEstimate')
                    : money.format(currentBalance - purchaseTotal, selectedWallet.currency)}
                </p>
              </div>
            )}
            <div className="max-h-48 space-y-3 overflow-y-auto rounded-xl border border-line p-3 text-sm">
              {candidateItems.map((item) => (
                <p key={item.id}>
                  {item.name} · {money.format(item.buyPriceMinor, item.currency)} ·{' '}
                  {t('business.migration.purchase')}
                </p>
              ))}
              {candidateSales.map((sale) => (
                <p key={sale.id}>
                  {sale.buyerName} · {money.format(sale.salePriceMinor, sale.currency)} ·{' '}
                  {t('business.migration.sale')}
                </p>
              ))}
            </div>
            {error && (
              <p role="alert" className="text-sm text-expense-700 dark:text-expense-300">
                {error}
              </p>
            )}
          </div>
        </PlanningEditor>
      )}
    </>
  );
}
