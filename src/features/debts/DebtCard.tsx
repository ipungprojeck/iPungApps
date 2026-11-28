import { useTranslation } from 'react-i18next';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  Pencil,
  Trash2,
  WalletCards,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Money } from '@/components/ui/Money';
import { useMoney } from '@/hooks/useMoney';
import {
  getDaysUntilDue,
  getDebtBalance,
  getDebtDisplayStatus,
  getDebtExpectedProfitMinor,
  getDebtRealizedProfitMinor,
} from '@/lib/debt-calculations';
import { cn } from '@/lib/utils';
import type { Debt, DebtDisplayStatus, DebtPayment } from '@/types';
import { PlanningItem } from '@/features/planning-shared/PlanningCollection';

const statusVariant: Record<
  DebtDisplayStatus,
  'neutral' | 'primary' | 'success' | 'danger' | 'warning'
> = {
  unpaid: 'neutral',
  partial: 'warning',
  paid: 'success',
  overdue: 'danger',
};

interface DebtCardProps {
  debt: Debt;
  payments: readonly DebtPayment[];
  today: string;
  index: number;
  onPay: () => void;
  onDetails: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function DebtCard({
  debt,
  payments,
  today,
  index,
  onPay,
  onDetails,
  onEdit,
  onDelete,
}: DebtCardProps) {
  const { t } = useTranslation();
  const money = useMoney();
  const balance = getDebtBalance(debt, payments);
  const status = getDebtDisplayStatus(debt, payments, today);
  const expectedProfit = getDebtExpectedProfitMinor(debt);
  const realizedProfit = getDebtRealizedProfitMinor(debt, payments);
  const hasMarkup = debt.costPriceMinor != null;
  const product = debt.productType || debt.description || t('debts.card.loan');
  const DirectionIcon = debt.direction === 'receivable' ? ArrowDownLeft : ArrowUpRight;
  const percent = Math.round(balance.progress * 100);
  const days = debt.dueDate ? getDaysUntilDue(debt.dueDate, today) : null;
  const dueLabel = !debt.dueDate
    ? t('debts.card.noDueDate')
    : balance.outstandingMinor <= 0
      ? money.formatDate(`${debt.dueDate}T00:00:00`, { dateStyle: 'medium' })
      : days === 0
        ? t('debts.card.dueToday')
        : days != null && days < 0
          ? t('debts.card.overdueDays', { count: Math.abs(days) })
          : t('debts.card.daysLeft', { count: days ?? 0 });

  return (
    <PlanningItem itemKey={debt.id} index={index}>
      <article
        className={cn(
          'flex h-full flex-col rounded-2xl border bg-surface p-4 shadow-card transition-colors',
          status === 'overdue'
            ? 'border-expense-300 bg-expense-50/40 dark:border-expense-500/40 dark:bg-expense-500/5'
            : 'border-line',
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-content-subtle">
              <DirectionIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {t(`debts.tabs.${debt.direction}`)}
              <span aria-hidden="true">·</span>
              <span className="truncate">{debt.counterpartyName}</span>
            </p>
            <h4 className="mt-1 truncate text-base font-bold text-content" title={product}>
              {product}
            </h4>
          </div>
          {status === 'overdue' ? (
            <Badge variant="danger" size="sm">
              <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60 motion-reduce:hidden" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
              </span>
              {t('debts.statuses.overdue')}
            </Badge>
          ) : (
            <Badge variant={statusVariant[status]} size="sm">
              {t(`debts.statuses.${status}`)}
            </Badge>
          )}
        </div>

        <div className="mt-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-content-subtle">
              {t('debts.card.remaining')}
            </p>
            <p className="mt-0.5 text-xl font-bold tabular-nums text-content">
              <Money
                amountMinor={balance.outstandingMinor}
                currency={debt.currency}
                convert={false}
                currencyDisplay="code"
              />
            </p>
          </div>
          <p className="text-right text-xs font-medium text-content-muted">
            {t('debts.card.paidPercent', { percent })}
          </p>
        </div>

        <div
          className="mt-3 h-1.5 overflow-hidden rounded-pill bg-surface-muted"
          role="progressbar"
          aria-label={t('debts.card.paidPercent', { percent })}
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={cn(
              'h-full rounded-pill transition-[width] duration-500 ease-premium motion-reduce:transition-none',
              status === 'overdue' ? 'bg-expense-500' : 'bg-primary-gradient',
            )}
            style={{ width: `${percent === 0 ? 0 : Math.max(2, percent)}%` }}
          />
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
          <div>
            <dt className="text-content-subtle">{t('debts.card.principal')}</dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-content">
              {money.format(debt.originalAmountMinor, debt.currency)}
            </dd>
          </div>
          <div>
            <dt className="text-content-subtle">{t('debts.card.paid')}</dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-content">
              {money.format(balance.paidMinor, debt.currency)}
            </dd>
          </div>
          {debt.direction === 'receivable' && (
            <>
              <div>
                <dt className="text-content-subtle">{t('debts.card.expectedProfit')}</dt>
                <dd
                  className={cn(
                    'mt-0.5 font-semibold tabular-nums',
                    expectedProfit >= 0
                      ? 'text-income-700 dark:text-income-300'
                      : 'text-expense-700 dark:text-expense-300',
                  )}
                >
                  {hasMarkup
                    ? money.format(expectedProfit, debt.currency)
                    : t('debts.card.noMarkup')}
                </dd>
              </div>
              <div>
                <dt className="text-content-subtle">{t('debts.card.realizedProfit')}</dt>
                <dd
                  className={cn(
                    'mt-0.5 font-semibold tabular-nums',
                    realizedProfit >= 0
                      ? 'text-income-700 dark:text-income-300'
                      : 'text-expense-700 dark:text-expense-300',
                  )}
                >
                  {hasMarkup
                    ? money.format(realizedProfit, debt.currency)
                    : t('debts.card.noMarkup')}
                </dd>
              </div>
            </>
          )}
        </dl>

        <div
          className={cn(
            'mt-3 flex items-center gap-1.5 text-xs font-semibold',
            status === 'overdue'
              ? 'text-expense-700 dark:text-expense-300'
              : status === 'paid'
                ? 'text-income-700 dark:text-income-300'
                : 'text-content-muted',
          )}
        >
          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
          {dueLabel}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
          {balance.outstandingMinor > 0 && (
            <Button
              size="sm"
              leftIcon={<WalletCards className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={onPay}
            >
              {t('debts.card.pay')}
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            rightIcon={<ChevronRight className="h-4 w-4" aria-hidden="true" />}
            onClick={onDetails}
          >
            {t('debts.card.details')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('debts.card.edit')}
            title={t('debts.card.edit')}
            onClick={onEdit}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-expense-700 hover:bg-expense-50 hover:text-expense-800 dark:text-expense-300 dark:hover:bg-expense-500/10"
            aria-label={t('debts.card.delete')}
            title={t('debts.card.delete')}
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </article>
    </PlanningItem>
  );
}
