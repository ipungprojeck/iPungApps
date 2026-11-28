import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Bell, CheckCircle2, ChevronRight, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';
import { useMediaQuery } from '@/hooks/useMediaQuery';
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
  outstandingMinor: number;
}

interface PopoverPosition {
  top?: number;
  bottom?: number;
  right: number;
  width: number;
  maxHeight: number;
}

const VIEWPORT_MARGIN = 16;

export function DebtNotifications() {
  const { t } = useTranslation();
  const money = useMoney();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const titleId = useId();
  const today = todayDate();
  const showSheet = open && !isDesktop;

  useDialogBehavior({ open: showSheet, onClose: () => setOpen(false), panelRef: sheetRef });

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
        const alert: NotificationAlert = {
          debt,
          overdue,
          days,
          outstandingMinor: balance.outstandingMinor,
        };
        return alert;
      })
      .filter((alert): alert is NotificationAlert => alert !== undefined)
      .sort(
        (left, right) =>
          Number(right.overdue) - Number(left.overdue) ||
          (left.debt.dueDate || '').localeCompare(right.debt.dueDate || ''),
      );
  }, [data, today]);

  const updatePosition = useCallback(() => {
    const element = triggerRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const width = Math.min(352, window.innerWidth - VIEWPORT_MARGIN * 2);
    const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    const placeAbove = spaceBelow < 280 && spaceAbove > spaceBelow;
    const available = Math.max(200, placeAbove ? spaceAbove : spaceBelow) - 8;
    setPosition({
      ...(placeAbove ? { bottom: window.innerHeight - rect.top + 8 } : { top: rect.bottom + 8 }),
      right: Math.max(VIEWPORT_MARGIN, window.innerWidth - rect.right),
      width,
      maxHeight: Math.min(available, 420),
    });
  }, []);

  useEffect(() => {
    if (!open || !isDesktop) return;
    updatePosition();
    const handleScroll = () => updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open, isDesktop, updatePosition]);

  useEffect(() => {
    if (!open || !isDesktop) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    popoverRef.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, isDesktop]);

  const count = alerts.length;
  const openDebts = () => {
    setOpen(false);
    navigate('/debts');
  };

  const renderList = () =>
    count === 0 ? (
      <div className="flex flex-col items-center px-4 py-8 text-center">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-income-50 text-income-700 dark:bg-income-500/10 dark:text-income-300">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
        </span>
        <p className="mt-3 text-sm font-semibold text-content">
          {t('debts.notifications.emptyTitle')}
        </p>
        <p className="mt-1 max-w-xs text-xs leading-relaxed text-content-muted">
          {t('debts.notifications.emptyDescription')}
        </p>
      </div>
    ) : (
      <ul className="space-y-1">
        {alerts.slice(0, 8).map((alert) => {
          const DirectionIcon =
            alert.debt.direction === 'receivable' ? ArrowDownLeft : ArrowUpRight;
          return (
            <li key={alert.debt.id}>
              <button
                type="button"
                onClick={openDebts}
                className="flex w-full min-h-11 items-start gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transition-none"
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
                  <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    <span className="min-w-0 break-words text-sm font-semibold text-content">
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
                  <span className="mt-0.5 block break-words text-xs leading-5 text-content-muted">
                    {alert.debt.productType || alert.debt.description || t('debts.card.loan')}
                    <span aria-hidden="true"> · </span>
                    <span className="[overflow-wrap:anywhere]">
                      {money.format(alert.outstandingMinor, alert.debt.currency)}
                    </span>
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
    );

  const header = (
    <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
      <div className="min-w-0">
        <h2 id={titleId} className="break-words text-sm font-bold text-content">
          {t('debts.notifications.title')}
        </h2>
        <p className="mt-0.5 break-words text-xs text-content-muted">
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
  );

  const footer = (
    <div className="border-t border-line p-2">
      <Button variant="ghost" fullWidth size="sm" onClick={openDebts}>
        {t('debts.notifications.open')}
      </Button>
    </div>
  );

  const sheet =
    showSheet &&
    createPortal(
      <div className="fixed inset-0 z-[100] flex items-end justify-center">
        <div
          className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm dark:bg-slate-950/70"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
        <div
          ref={sheetRef}
          id={panelId}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className="sheet-enter relative flex max-h-[min(85dvh,40rem)] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border-x border-t border-line bg-surface-raised shadow-elevated outline-none"
        >
          <div className="flex h-5 shrink-0 items-center justify-center" aria-hidden="true">
            <span className="h-1 w-10 rounded-pill bg-line-strong" />
          </div>
          {header}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
            {renderList()}
          </div>
          <div style={{ paddingBottom: 'max(0px, env(safe-area-inset-bottom))' }}>{footer}</div>
        </div>
      </div>,
      document.body,
    );

  const popover =
    open &&
    isDesktop &&
    position &&
    createPortal(
      <div
        ref={popoverRef}
        id={panelId}
        role="dialog"
        aria-label={t('debts.notifications.title')}
        tabIndex={-1}
        className="popover-enter fixed z-[100] flex flex-col overflow-hidden rounded-2xl border border-line bg-surface-raised shadow-elevated outline-none"
        style={{
          top: position.top,
          bottom: position.bottom,
          right: position.right,
          width: position.width,
          maxHeight: position.maxHeight,
        }}
      >
        {header}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">{renderList()}</div>
        {footer}
      </div>,
      document.body,
    );

  return (
    <div ref={triggerRef} className="relative">
      <Button
        variant="ghost"
        size="icon"
        className="relative h-11 w-11 text-content-muted"
        aria-label={
          count > 0 ? t('debts.notifications.count', { count }) : t('common.notifications')
        }
        title={t('common.notifications')}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
        {count > 0 && (
          <span
            className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-pill bg-expense-500 px-1 text-[9px] font-bold text-white ring-2 ring-surface"
            aria-hidden="true"
          >
            {count > 9 ? '9+' : count}
          </span>
        )}
      </Button>
      {sheet}
      {popover}
    </div>
  );
}
