import { db } from '@/db';
import { calculateBudgetSpentMinor, getBudgetDateRange } from '@/lib/budget-service';
import { toRateMap } from '@/lib/currency';
import { DEBT_DUE_SOON_DAYS, getDebtBalance, getDaysUntilDue } from '@/lib/debt-calculations';
import { format } from 'date-fns';

export const DUE_REMINDER_WINDOW_DAYS = DEBT_DUE_SOON_DAYS;
export const BUDGET_ALERT_THRESHOLD = 0.85;

export interface DueReminder {
  debtId: string;
  counterpartyName: string;
  direction: 'receivable' | 'payable';
  dueDate: string;
  daysUntil: number;
  outstandingMinor: number;
  currency: string;
}

export interface BudgetAlert {
  budgetId: string;
  name: string;
  percentUsed: number;
  spentMinor: number;
  amountMinor: number;
}

export interface ReminderSnapshot {
  dueDebts: DueReminder[];
  budgetAlerts: BudgetAlert[];
}

export async function collectReminders(
  userId: string,
  today = new Date(),
): Promise<ReminderSnapshot> {
  const todayKey = format(today, 'yyyy-MM-dd');
  const [settings, debts, debtPayments, budgets, wallets, transactions, rateRecords] =
    await Promise.all([
      db.settings.where('userId').equals(userId).first(),
      db.debts
        .where('userId')
        .equals(userId)
        .filter((debt) => !debt.deletedAt && debt.status === 'active')
        .toArray(),
      db.debtPayments.where('userId').equals(userId).toArray(),
      db.budgets
        .where('userId')
        .equals(userId)
        .filter((budget) => !budget.deletedAt && !budget.isArchived)
        .toArray(),
      db.wallets
        .where('userId')
        .equals(userId)
        .filter((wallet) => !wallet.deletedAt)
        .toArray(),
      db.transactions.where('userId').equals(userId).toArray(),
      db.exchangeRates.where('userId').equals(userId).toArray(),
    ]);

  const paymentsByDebt = new Map<string, typeof debtPayments>();
  for (const payment of debtPayments) {
    if (payment.deletedAt) continue;
    const list = paymentsByDebt.get(payment.debtId) ?? [];
    list.push(payment);
    paymentsByDebt.set(payment.debtId, list);
  }

  const dueDebts = debts
    .map((debt) => ({
      debt,
      outstandingMinor: getDebtBalance(debt, paymentsByDebt.get(debt.id) ?? []).outstandingMinor,
    }))
    .filter(({ debt, outstandingMinor }) => Boolean(debt.dueDate) && outstandingMinor > 0)
    .map(({ debt, outstandingMinor }) => ({
      debtId: debt.id,
      counterpartyName: debt.counterpartyName,
      direction: debt.direction,
      dueDate: debt.dueDate ?? '',
      daysUntil: getDaysUntilDue(debt.dueDate ?? todayKey, todayKey),
      outstandingMinor,
      currency: debt.currency,
    }))
    .filter((debt) => debt.daysUntil <= DUE_REMINDER_WINDOW_DAYS)
    .sort((left, right) => left.daysUntil - right.daysUntil)
    .slice(0, 5);

  const baseCurrency = settings?.baseCurrency ?? 'IDR';
  const context = {
    baseCurrency,
    rates: toRateMap(rateRecords, baseCurrency),
  };
  const budgetAlerts = budgets
    .filter((budget) => {
      const range = getBudgetDateRange(budget);
      return range.start <= todayKey && range.end >= todayKey;
    })
    .map((budget) => {
      const spentMinor = calculateBudgetSpentMinor(budget, transactions, wallets, context);
      return {
        budgetId: budget.id,
        name: budget.name,
        percentUsed: budget.amountMinor > 0 ? spentMinor / budget.amountMinor : 0,
        spentMinor,
        amountMinor: budget.amountMinor,
      };
    })
    .filter((alert) => alert.percentUsed >= BUDGET_ALERT_THRESHOLD)
    .sort((left, right) => right.percentUsed - left.percentUsed)
    .slice(0, 3);

  return { dueDebts, budgetAlerts };
}

const NOTIFIED_KEY = 'ipungapps-reminders';

interface NotifiedLog {
  date: string;
  ids: string[];
}

function readNotified(todayKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(NOTIFIED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as Partial<NotifiedLog>;
    if (parsed.date !== todayKey || !Array.isArray(parsed.ids)) return new Set();
    return new Set(parsed.ids.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

function writeNotified(todayKey: string, ids: string[]): void {
  try {
    localStorage.setItem(
      NOTIFIED_KEY,
      JSON.stringify({ date: todayKey, ids } satisfies NotifiedLog),
    );
  } catch {
    return;
  }
}

export interface ReminderOptions {
  dueDebts?: boolean;
  budgets?: boolean;
}

export async function dispatchReminderNotifications(
  userId: string,
  translate: (key: string, options?: Record<string, unknown>) => string,
  formatAmount: (amountMinor: number, currency: string) => string,
  today = new Date(),
  options: ReminderOptions = {},
): Promise<number> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 0;
  if (Notification.permission !== 'granted') return 0;
  const todayKey = format(today, 'yyyy-MM-dd');
  const notified = readNotified(todayKey);
  const snapshot = await collectReminders(userId, today);
  let sent = 0;
  const sentIds: string[] = [];
  const notify = (id: string, title: string, body: string) => {
    if (notified.has(id)) return;
    new Notification(title, {
      body,
      icon: '/icons/icon-192.png',
      tag: id,
    });
    sentIds.push(id);
    sent += 1;
  };

  for (const debt of options.dueDebts === false ? [] : snapshot.dueDebts) {
    notify(
      `debt:${debt.debtId}:${todayKey}`,
      translate('notifications.debtTitle', { name: debt.counterpartyName }),
      translate(`notifications.debtBody.${debt.direction}`, {
        amount: formatAmount(debt.outstandingMinor, debt.currency),
        days: Math.abs(debt.daysUntil),
      }),
    );
  }
  for (const alert of options.budgets === false ? [] : snapshot.budgetAlerts) {
    notify(
      `budget:${alert.budgetId}:${todayKey}`,
      translate('notifications.budgetTitle', { name: alert.name }),
      translate('notifications.budgetBody', {
        percent: Math.round(alert.percentUsed * 100),
      }),
    );
  }

  if (sent > 0) writeNotified(todayKey, [...notified, ...sentIds]);
  return sent;
}
