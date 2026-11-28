import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  Link2,
  Pencil,
  Phone,
  Trash2,
  WalletCards,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Money } from '@/components/ui/Money';
import { useMoney } from '@/hooks/useMoney';
import {
  getDebtBalance,
  getDebtDisplayStatus,
  getDebtExpectedProfitMinor,
  getDebtRealizedProfitMinor,
} from '@/lib/debt-calculations';
import { deleteDebtPayment } from '@/lib/debt-service';
import { getFinanceErrorMessage } from '@/lib/finance-errors';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/authStore';
import type { Debt, DebtDisplayStatus, DebtPayment, Wallet } from '@/types';
import { PlanningEditor } from '@/features/planning-shared/PlanningEditor';
import { walletLabel } from '@/features/planning-shared/planning-utils';

const statusVariant: Record<
  DebtDisplayStatus,
  'neutral' | 'primary' | 'success' | 'danger' | 'warning'
> = {
  unpaid: 'neutral',
  partial: 'warning',
  paid: 'success',
  overdue: 'danger',
};

interface DebtDetailProps {
  open: boolean;
  debt: Debt;
  payments: readonly DebtPayment[];
  wallets: readonly Wallet[];
  today: string;
  onClose: () => void;
  onEdit: () => void;
  onPayment: () => void;
  onEditPayment: (payment: DebtPayment) => void;
}

export function DebtDetail({
  open,
  debt,
  payments,
  wallets,
  today,
  onClose,
  onEdit,
  onPayment,
  onEditPayment,
}: DebtDetailProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const money = useMoney();
  const [deleteTarget, setDeleteTarget] = useState<DebtPayment>();
  const [deleting, setDeleting] = useState(false);
  const activePayments = payments
    .filter((payment) => !payment.deletedAt)
    .sort((left, right) => right.paidAt.localeCompare(left.paidAt));
  const balance = getDebtBalance(debt, activePayments);
  const status = getDebtDisplayStatus(debt, activePayments, today);
  const expectedProfit = getDebtExpectedProfitMinor(debt);
  const realizedProfit = getDebtRealizedProfitMinor(debt, activePayments);
  const hasMarkup = debt.costPriceMinor != null;
  const DirectionIcon = debt.direction === 'receivable' ? ArrowDownLeft : ArrowUpRight;
  const progressPercent = Math.round(balance.progress * 100);
  const walletName = (walletId?: string) => {
    const wallet = wallets.find((item) => item.id === walletId);
    return wallet ? walletLabel(wallet, t) : undefined;
  };

  const confirmDeletePayment = async () => {
    if (!user || !deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDebtPayment(user.id, deleteTarget.id);
      toast.success(t('debts.details.paymentDeleted'));
      setDeleteTarget(undefined);
    } catch (error) {
      toast.error(t(getFinanceErrorMessage(error)));
    } finally {
      setDeleting(false);
    }
  };

  const product = debt.productType || debt.description || t('debts.card.loan');

  return (
    <>
      <PlanningEditor
        open={open}
        onClose={onClose}
        title={t('debts.details.title')}
        description={t('debts.details.description')}
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              {t('common.close')}
            </Button>
            <Button
              variant="secondary"
              leftIcon={<Pencil className="h-4 w-4" aria-hidden="true" />}
              onClick={onEdit}
            >
              {t('debts.card.edit')}
            </Button>
            {balance.outstandingMinor > 0 && (
              <Button
                leftIcon={<WalletCards className="h-4 w-4" aria-hidden="true" />}
                onClick={onPayment}
              >
                {t('debts.card.pay')}
              </Button>
            )}
          </>
        }
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-content-muted">
                <DirectionIcon className="h-4 w-4" aria-hidden="true" />
                {t(`debts.tabs.${debt.direction}`)}
              </div>
              <h3 className="mt-1 truncate text-lg font-bold text-content">
                {debt.counterpartyName}
              </h3>
              <p className="mt-0.5 text-sm text-content-muted">{product}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {status === 'overdue' ? (
                <Badge variant="danger">
                  <span className="relative flex h-2 w-2" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60 motion-reduce:hidden" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
                  </span>
                  {t('debts.statuses.overdue')}
                </Badge>
              ) : (
                <Badge variant={statusVariant[status]} dot>
                  {t(`debts.statuses.${status}`)}
                </Badge>
              )}
              <Badge variant="neutral">{debt.currency}</Badge>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface-muted/50 p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-content-muted">
                  {t('debts.card.remaining')}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-content">
                  <Money
                    amountMinor={balance.outstandingMinor}
                    currency={debt.currency}
                    convert={false}
                    currencyDisplay="code"
                  />
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs font-semibold text-content-muted">{t('debts.card.paid')}</p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-content">
                  <Money
                    amountMinor={balance.paidMinor}
                    currency={debt.currency}
                    convert={false}
                    currencyDisplay="code"
                  />
                </p>
              </div>
            </div>
            <div
              className="mt-3 h-2 overflow-hidden rounded-pill bg-surface"
              role="progressbar"
              aria-label={t('debts.card.paidPercent', { percent: progressPercent })}
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={cn(
                  'h-full rounded-pill transition-[width] duration-500 ease-premium motion-reduce:transition-none',
                  status === 'overdue' ? 'bg-expense-500' : 'bg-primary-gradient',
                )}
                style={{
                  width: `${progressPercent === 0 ? 0 : Math.max(2, progressPercent)}%`,
                }}
              />
            </div>
            <p className="mt-2 text-xs font-medium text-content-muted">
              {t('debts.card.paidPercent', { percent: progressPercent })}
            </p>
          </div>

          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-line bg-surface p-3">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-content-subtle">
                {t('debts.card.principal')}
              </dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-content">
                <Money
                  amountMinor={debt.originalAmountMinor}
                  currency={debt.currency}
                  convert={false}
                  currencyDisplay="code"
                />
              </dd>
            </div>
            {hasMarkup && (
              <div className="rounded-2xl border border-line bg-surface p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-content-subtle">
                  {t('debts.card.costPrice')}
                </dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums text-content">
                  <Money
                    amountMinor={debt.costPriceMinor ?? 0}
                    currency={debt.currency}
                    convert={false}
                    currencyDisplay="code"
                  />
                </dd>
              </div>
            )}
            {debt.direction === 'receivable' && (
              <>
                <div className="rounded-2xl border border-line bg-surface p-3">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-content-subtle">
                    {t('debts.card.expectedProfit')}
                  </dt>
                  <dd
                    className={cn(
                      'mt-1 text-sm font-semibold tabular-nums',
                      expectedProfit >= 0
                        ? 'text-income-700 dark:text-income-300'
                        : 'text-expense-700 dark:text-expense-300',
                    )}
                  >
                    {hasMarkup ? (
                      <Money
                        amountMinor={expectedProfit}
                        currency={debt.currency}
                        convert={false}
                        currencyDisplay="code"
                      />
                    ) : (
                      t('debts.card.noMarkup')
                    )}
                  </dd>
                </div>
                <div className="rounded-2xl border border-line bg-surface p-3">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-content-subtle">
                    {t('debts.card.realizedProfit')}
                  </dt>
                  <dd
                    className={cn(
                      'mt-1 text-sm font-semibold tabular-nums',
                      realizedProfit >= 0
                        ? 'text-income-700 dark:text-income-300'
                        : 'text-expense-700 dark:text-expense-300',
                    )}
                  >
                    {hasMarkup ? (
                      <Money
                        amountMinor={realizedProfit}
                        currency={debt.currency}
                        convert={false}
                        currencyDisplay="code"
                      />
                    ) : (
                      t('debts.card.noMarkup')
                    )}
                  </dd>
                </div>
              </>
            )}
            <div className="rounded-2xl border border-line bg-surface p-3">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-content-subtle">
                {t('debts.card.due')}
              </dt>
              <dd className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-content">
                <CalendarDays className="h-3.5 w-3.5 text-content-muted" aria-hidden="true" />
                {debt.dueDate
                  ? money.formatDate(`${debt.dueDate}T00:00:00`, { dateStyle: 'medium' })
                  : t('debts.card.noDueDate')}
              </dd>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-3">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-content-subtle">
                {t('debts.form.openedAt')}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-content">
                {money.formatDate(debt.openedAt, { dateStyle: 'medium' })}
              </dd>
            </div>
          </dl>

          <div className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-content-subtle">
                  {t('debts.details.contact')}
                </p>
                <p className="mt-1 font-semibold text-content">{debt.counterpartyName}</p>
              </div>
              {debt.phone ? (
                <a
                  href={`tel:${debt.phone}`}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline dark:text-brand-300"
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  {debt.phone}
                </a>
              ) : (
                <span className="text-xs text-content-muted">{t('debts.details.noPhone')}</span>
              )}
            </div>
            {debt.description && (
              <p className="mt-3 text-sm leading-6 text-content-muted">{debt.description}</p>
            )}
            {debt.notes && (
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-content-muted">
                {debt.notes}
              </p>
            )}
          </div>

          <section aria-label={t('debts.details.timeline')}>
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-sm font-bold text-content">{t('debts.details.timeline')}</h4>
              <span className="text-xs font-semibold text-content-muted">
                {activePayments.length}
              </span>
            </div>
            {activePayments.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line p-4 text-sm text-content-muted">
                {t('debts.details.noPayments')}
              </p>
            ) : (
              <ol className="space-y-2">
                {activePayments.map((payment) => (
                  <li key={payment.id} className="rounded-2xl border border-line bg-surface p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold tabular-nums text-content">
                          <Money
                            amountMinor={payment.amountMinor}
                            currency={debt.currency}
                            convert={false}
                            currencyDisplay="code"
                          />
                        </p>
                        <p className="mt-0.5 text-xs text-content-muted">
                          {t('debts.details.paidAt', {
                            date: money.formatDate(payment.paidAt, { dateStyle: 'medium' }),
                          })}
                          {walletName(payment.walletId) ? ` · ${walletName(payment.walletId)}` : ''}
                        </p>
                        {payment.note && (
                          <p className="mt-1.5 whitespace-pre-line text-xs leading-5 text-content-muted">
                            {payment.note}
                          </p>
                        )}
                        {payment.transactionId && (
                          <p className="mt-1.5 inline-flex items-center gap-1 rounded-pill bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-content-muted">
                            <Link2 className="h-3 w-3" aria-hidden="true" />
                            {t('debts.details.transactionLinked')}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={t('debts.details.editPayment')}
                          title={t('debts.details.editPayment')}
                          onClick={() => onEditPayment(payment)}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-expense-700 hover:bg-expense-50 hover:text-expense-800 dark:text-expense-300 dark:hover:bg-expense-500/10"
                          aria-label={t('debts.details.deletePayment')}
                          title={t('debts.details.deletePayment')}
                          onClick={() => setDeleteTarget(payment)}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </PlanningEditor>

      <ConfirmDialog
        open={deleteTarget !== undefined}
        onClose={() => setDeleteTarget(undefined)}
        onConfirm={() => void confirmDeletePayment()}
        title={t('debts.details.deletePaymentTitle')}
        description={t('debts.details.deletePaymentDescription')}
        confirmLabel={t('debts.details.deletePayment')}
        loading={deleting}
      />
    </>
  );
}
