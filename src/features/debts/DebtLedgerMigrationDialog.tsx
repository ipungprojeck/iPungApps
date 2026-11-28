import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { ArrowRight, WalletCards } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { Select } from '@/components/ui/Select';
import { useMoney } from '@/hooks/useMoney';
import {
  backfillDebtLedger,
  getDebtLedgerCandidates,
  type DebtLedgerCandidate,
} from '@/lib/debt-service';
import { convertMoney } from '@/lib/currency';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { useAuthStore } from '@/store/authStore';
import type { Wallet } from '@/types';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';
import {
  definedProperties,
  majorToMinor,
  minorToMajor,
  walletLabel,
} from '@/features/planning-shared/planning-utils';

interface MigrationStepProps {
  candidate: DebtLedgerCandidate;
  wallets: readonly Wallet[];
  walletBalances: ReadonlyMap<string, number>;
  progress: { current: number; total: number };
  canSkip: boolean;
  onSkip: () => void;
  onLater: () => void;
}

function MigrationStep({
  candidate,
  wallets,
  walletBalances,
  progress,
  canSkip,
  onSkip,
  onLater,
}: MigrationStepProps) {
  const { t } = useTranslation();
  const money = useMoney();
  const user = useAuthStore((state) => state.user);
  const { debt } = candidate;
  const receivable = debt.direction === 'receivable';
  const [walletId, setWalletId] = useState(() => wallets[0]?.id ?? '');
  const [costMajor, setCostMajor] = useState<number | null>(() =>
    receivable
      ? minorToMajor(debt.costPriceMinor ?? debt.originalAmountMinor, debt.currency)
      : null,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const costMinor =
    receivable && costMajor != null && Number.isFinite(costMajor)
      ? majorToMinor(costMajor, debt.currency)
      : undefined;
  const openingMinor = receivable
    ? (costMinor ?? debt.originalAmountMinor)
    : debt.originalAmountMinor;
  const selectedWallet = wallets.find((wallet) => wallet.id === walletId);
  const openingInWalletCurrency = selectedWallet
    ? convertMoney(openingMinor, debt.currency, selectedWallet.currency, {
        rates: money.rates,
        rateBaseCurrency: money.baseCurrency,
      })
    : null;
  const selectedWalletBalance = selectedWallet ? (walletBalances.get(selectedWallet.id) ?? 0) : 0;
  const insufficient =
    receivable &&
    selectedWallet != null &&
    openingInWalletCurrency != null &&
    openingInWalletCurrency > selectedWalletBalance;

  const confirm = async () => {
    if (!user || !walletId) return;
    setSaving(true);
    setError(undefined);
    try {
      await backfillDebtLedger(
        user.id,
        debt.id,
        {
          walletId,
          ...(receivable && costMinor != null ? { costPriceMinor: costMinor } : {}),
        },
        { baseCurrency: money.baseCurrency, rates: money.rates },
      );
      toast.success(t('debts.migration.created'));
    } catch (caught) {
      const message = getFinanceErrorMessage(caught);
      setError(message);
      toast.error(t(message));
    } finally {
      setSaving(false);
    }
  };

  return (
    <PlanningEditor
      open
      onClose={onLater}
      title={t('debts.migration.title')}
      description={t('debts.migration.description')}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onLater} disabled={saving}>
            {t('debts.migration.later')}
          </Button>
          {canSkip && (
            <Button variant="secondary" onClick={onSkip} disabled={saving}>
              {t('debts.migration.skip')}
            </Button>
          )}
          <Button
            onClick={() => void confirm()}
            loading={saving}
            disabled={wallets.length === 0 || !walletId}
          >
            {t('debts.migration.confirm')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-line bg-surface-muted/50 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-content-subtle">
            {t(`debts.tabs.${debt.direction}`)}
          </p>
          <p className="mt-0.5 font-semibold text-content">{debt.counterpartyName}</p>
          <p className="text-xs text-content-muted">
            {debt.productType || debt.description || t('debts.card.loan')}
            <span aria-hidden="true"> · </span>
            {money.format(debt.originalAmountMinor, debt.currency)}
          </p>
          <p className="mt-2 text-xs font-semibold text-content-muted">
            {t('debts.migration.progress', progress)}
          </p>
        </div>

        {receivable && (
          <CurrencyInput
            id="debt-migration-cost"
            label={t('debts.migration.costPrice')}
            hint={t('debts.migration.costPriceHint')}
            currency={debt.currency}
            value={costMajor}
            onValueChange={(value) => setCostMajor(value ?? null)}
            className="h-14 text-lg"
          />
        )}

        <Select
          id="debt-migration-wallet"
          label={receivable ? t('debts.form.walletReceivable') : t('debts.form.walletPayable')}
          options={wallets.map((wallet) => ({
            value: wallet.id,
            label: `${walletLabel(wallet, t)} · ${money.format(
              walletBalances.get(wallet.id) ?? 0,
              wallet.currency,
            )}`,
          }))}
          {...definedProperties({
            placeholder: wallets.length === 0 ? t('debts.form.noWallet') : undefined,
          })}
          value={walletId}
          onChange={(event) => setWalletId(event.currentTarget.value)}
        />

        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3.5 text-sm">
          <span className="font-semibold text-content">{t('debts.migration.effect')}</span>
          <ArrowRight className="h-4 w-4 text-content-muted" aria-hidden="true" />
          <span
            className={
              receivable
                ? 'text-expense-700 dark:text-expense-300'
                : 'text-income-700 dark:text-income-300'
            }
          >
            {t(receivable ? 'debts.migration.decrease' : 'debts.migration.increase', {
              amount: money.format(openingMinor, debt.currency),
            })}
          </span>
        </div>

        {wallets.length === 0 && (
          <p className="flex items-center gap-2 rounded-2xl bg-warning-50 p-3 text-sm text-warning-800 dark:bg-warning-500/10 dark:text-warning-200">
            <WalletCards className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('debts.form.noWallet')}
          </p>
        )}
        {insufficient && selectedWallet && (
          <p
            role="status"
            className="flex items-start gap-2 rounded-2xl bg-warning-50 p-3 text-sm text-warning-800 dark:bg-warning-500/10 dark:text-warning-200"
          >
            <WalletCards className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {t('debts.form.insufficientWallet', {
                wallet: walletLabel(selectedWallet, t),
                amount: money.format(selectedWalletBalance, selectedWallet.currency),
              })}
            </span>
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-2xl bg-expense-50 p-3 text-sm text-expense-700 dark:bg-expense-500/10 dark:text-expense-300"
          >
            {t(error)}
          </p>
        )}
      </div>
    </PlanningEditor>
  );
}

interface DebtLedgerMigrationDialogProps {
  wallets: readonly Wallet[];
  walletBalances: ReadonlyMap<string, number>;
}

export function DebtLedgerMigrationDialog({
  wallets,
  walletBalances,
}: DebtLedgerMigrationDialogProps) {
  const user = useAuthStore((state) => state.user);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [dismissed, setDismissed] = useState(false);
  const candidates = useLiveQuery<DebtLedgerCandidate[] | undefined>(
    async () => (user ? getDebtLedgerCandidates(user.id) : []),
    [user?.id],
  );
  const activeWallets = useMemo(
    () => wallets.filter((wallet) => !wallet.deletedAt && !wallet.isArchived),
    [wallets],
  );
  const pending = useMemo(
    () => (candidates ?? []).filter((candidate) => !skipped.includes(candidate.debt.id)),
    [candidates, skipped],
  );
  const current = pending[0];

  if (dismissed || !current) return null;

  return (
    <MigrationStep
      key={current.debt.id}
      candidate={current}
      wallets={activeWallets}
      walletBalances={walletBalances}
      progress={{
        current: (candidates?.length ?? 0) - pending.length + 1,
        total: candidates?.length ?? 0,
      }}
      canSkip={pending.length > 1}
      onSkip={() => setSkipped((previous) => [...previous, current.debt.id])}
      onLater={() => setDismissed(true)}
    />
  );
}
