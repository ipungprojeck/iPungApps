import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowDownLeft, ArrowUpRight, Bell, CheckCircle2, ChevronRight, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useMoney } from '@/hooks/useMoney';
import { db } from '@/db';
import {
  DEBT_DUE_SOON_DAYS,
  getDaysUntilDue,
  getDebtBalance,
  getDebtDisplayStatus,
} from '@/lib/debt-calculations';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/authStore';
import type { Debt, DebtPayment } from '@/types';
import { todayDate } from '@/features/planning-shared/planning-utils';

interface NotificationAlert {
  debt: Debt;
  overdue: boolean;
  days: number;
}

export function DebtNotifications() {
  const { t } = useTranslation();
  const money = useMoney();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const today = todayDate();

  const data = useLiveQuery(async () => {
    if (!user) return { debts: [] as Debt[], payments: [] as DebtPayment[] };
    const [debts, payments] = await Promise.all([
      db.debts
        .where('userId')
        .equals(user.id)
        .filter((debt) => !debt.deletedAt)
        .toArray(),
      db.debtPayments
        .where('userId')
        .equals(user.id)
        .filter((payment) => !payment.deletedAt)
        .toArray(),
    ]);
    return { debts, payments };
  }, [user?.id]);

  const alerts = useMemo<NotificationAlert[]>(() => {
    if (!data) return [];
    const paymentsByDebt = new Map<string, DebtPayment[]>();
    for (const payment of data.payments) {
      const list = paymentsByDebt.get(payment.debtId) ?? [];
      list.push(payment);
      paymentsByDebt.set(payment.debtId, list);
    }
    return data.debts
      .map((debt) => {
        const payments = paymentsByDebt.get(debt.id) ?? [];
        const balance = getDebtBalance(debt, payments);
        if (balance.outstandingMinor <= 0 || !debt.dueDate) return undefined;
        const status = getDebtDisplayStatus(debt, payments, today);
        const days = getDaysUntilDue(debt.dueDate, today);
        const overdue = status === 'overdue';
        const dueSoon = days >= 0 && days <= DEBT_DUE_SOON_DAYS;
        if (!overdue && !dueSoon) return undefined;
        const alert: NotificationAlert = { debt, overdue, days };
        return alert;
      })
      .filter((alert): alert is NotificationAlert => alert !== undefined)
      .sort(
        (left, right) =>
          Number(right.overdue) - Number(left.overdue) ||
          (left.debt.dueDate || '').localeCompare(right.debt.dueDate || ''),
      );
  }, [data, today]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const count = alerts.length;
  const openDebts = () => {
    setOpen(false);
    navigate('/debts');
  };

  return (
    <div ref={wrapperRef} className="relative">
      <Button
        variant="ghost"
        size="icon"
        className="relative text-content-muted"
        aria-label={
          count > 0 ? t('debts.notifications.count', { count }) : t('common.notifications')
        }
        title={t('common.notifications')}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
        {count > 0 && (
          <span
            className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-pill bg-expense-500 px-1 text-[9px] font-bold text-white ring-2 ring-surface"
            aria-hidden="true"
          >
            {count > 9 ? '9+' : count}
          </span>
        )}
      </Button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={panelId}
            role="dialog"
            aria-label={t('debts.notifications.title')}
            initial={reduceMotion ? false : { opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-surface-raised shadow-elevated"
          >
            <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
              <div>
                <p className="text-sm font-bold text-content">{t('debts.notifications.title')}</p>
                <p className="mt-0.5 text-xs text-content-muted">
                  {t('debts.notifications.description')}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="-mr-1 -mt-1 h-11 w-11 shrink-0"
                aria-label={t('common.close')}
                onClick={() => setOpen(false)}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>

            <div className="max-h-[22rem] overflow-y-auto overscroll-contain p-2">
              {count === 0 ? (
                <div className="flex flex-col items-center px-4 py-8 text-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-income-50 text-income-700 dark:bg-income-500/10 dark:text-income-300">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="mt-3 text-sm font-semibold text-content">
                    {t('debts.notifications.emptyTitle')}
                  </p>
                  <p className="mt-1 text-xs text-content-muted">
                    {t('debts.notifications.emptyDescription')}
                  </p>
                </div>
              ) : (
                <ul className="space-y-1">
                  {alerts.slice(0, 6).map((alert) => {
                    const DirectionIcon =
                      alert.debt.direction === 'receivable' ? ArrowDownLeft : ArrowUpRight;
                    return (
                      <li key={alert.debt.id}>
                        <button
                          type="button"
                          onClick={openDebts}
                          className="flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transition-none"
                        >
                          <span
                            className={cn(
                              'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl',
                              alert.overdue
                                ? 'bg-expense-50 text-expense-700 dark:bg-expense-500/10 dark:text-expense-300'
                                : 'bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-300',
                            )}
                          >
                            <DirectionIcon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-semibold text-content">
                                {alert.debt.counterpartyName}
                              </span>
                              <span
                                className={cn(
                                  'shrink-0 rounded-pill px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide',
                                  alert.overdue
                                    ? 'bg-expense-50 text-expense-700 dark:bg-expense-500/10 dark:text-expense-300'
                                    : 'bg-warning-50 text-warning-800 dark:bg-warning-500/10 dark:text-warning-200',
                                )}
                              >
                                {alert.overdue
                                  ? t('debts.notifications.overdue')
                                  : t('debts.notifications.upcoming')}
                              </span>
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-content-muted">
                              {alert.debt.productType ||
                                alert.debt.description ||
                                t('debts.card.loan')}
                              <span aria-hidden="true"> · </span>
                              {money.format(alert.debt.outstandingAmountMinor, alert.debt.currency)}
                            </span>
                            <span
                              className={cn(
                                'mt-0.5 block text-[11px] font-semibold',
                                alert.overdue
                                  ? 'text-expense-700 dark:text-expense-300'
                                  : 'text-warning-700 dark:text-warning-300',
                              )}
                            >
                              {alert.days === 0
                                ? t('debts.card.dueToday')
                                : alert.days < 0
                                  ? t('debts.card.overdueDays', { count: Math.abs(alert.days) })
                                  : t('debts.card.daysLeft', { count: alert.days })}
                            </span>
                          </span>
                          <ChevronRight
                            className="mt-2 h-4 w-4 shrink-0 text-content-subtle"
                            aria-hidden="true"
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="border-t border-line p-2">
              <Button variant="ghost" fullWidth size="sm" onClick={openDebts}>
                {t('debts.notifications.open')}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
