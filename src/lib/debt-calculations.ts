import type { Debt, DebtDisplayStatus, DebtPayment } from '@/types';

export const DEBT_DUE_SOON_DAYS = 7;

export interface DebtBalance {
  paidMinor: number;
  outstandingMinor: number;
  progress: number;
}

function activePayments(payments: readonly DebtPayment[]): DebtPayment[] {
  return payments.filter((payment) => !payment.deletedAt);
}

export function getDebtPaidMinor(payments: readonly DebtPayment[]): number {
  return activePayments(payments).reduce((total, payment) => total + payment.amountMinor, 0);
}

export function getDebtBalance(debt: Debt, payments: readonly DebtPayment[]): DebtBalance {
  const paidMinor = getDebtPaidMinor(payments);
  const outstandingMinor = Math.max(0, debt.originalAmountMinor - paidMinor);
  const progress =
    debt.originalAmountMinor > 0
      ? Math.min(1, Math.max(0, paidMinor / debt.originalAmountMinor))
      : 0;
  return { paidMinor, outstandingMinor, progress };
}

export function getDebtExpectedProfitMinor(debt: Debt): number {
  if (debt.costPriceMinor == null) return 0;
  return debt.originalAmountMinor - debt.costPriceMinor;
}

export function getDebtRealizedProfitMinor(debt: Debt, payments: readonly DebtPayment[]): number {
  const expected = getDebtExpectedProfitMinor(debt);
  if (expected === 0 || debt.originalAmountMinor <= 0) return 0;
  const paid = Math.min(getDebtPaidMinor(payments), debt.originalAmountMinor);
  return Math.round((expected * paid) / debt.originalAmountMinor);
}

export function getDebtDisplayStatus(
  debt: Debt,
  payments: readonly DebtPayment[],
  today: string,
): DebtDisplayStatus {
  const { paidMinor, outstandingMinor } = getDebtBalance(debt, payments);
  if (outstandingMinor <= 0) return 'paid';
  if (debt.dueDate && debt.dueDate < today) return 'overdue';
  if (paidMinor > 0) return 'partial';
  return 'unpaid';
}

export function getDaysUntilDue(dueDate: string, today: string): number {
  const due = new Date(`${dueDate}T00:00:00`);
  const current = new Date(`${today}T00:00:00`);
  if (Number.isNaN(due.getTime()) || Number.isNaN(current.getTime())) return 0;
  return Math.round((due.getTime() - current.getTime()) / 86_400_000);
}

export function isDebtDueSoon(
  debt: Debt,
  today: string,
  payments: readonly DebtPayment[] = [],
): boolean {
  if (!debt.dueDate || getDebtBalance(debt, payments).outstandingMinor <= 0) return false;
  const days = getDaysUntilDue(debt.dueDate, today);
  return days >= 0 && days <= DEBT_DUE_SOON_DAYS;
}

export function isDebtOverdue(
  debt: Debt,
  today: string,
  payments: readonly DebtPayment[] = [],
): boolean {
  return Boolean(
    debt.dueDate && debt.dueDate < today && getDebtBalance(debt, payments).outstandingMinor > 0,
  );
}

export function getMaxPaymentMinor(
  debt: Debt,
  payments: readonly DebtPayment[],
  editingPaymentId?: string,
): number {
  const { outstandingMinor } = getDebtBalance(debt, payments);
  const editing = editingPaymentId
    ? activePayments(payments).find((payment) => payment.id === editingPaymentId)
    : undefined;
  return outstandingMinor + (editing?.amountMinor ?? 0);
}
