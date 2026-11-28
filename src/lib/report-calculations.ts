import type { TransactionType } from '@/types';
import type { TimeBucket } from '@/lib/periods';

export interface ReportTransaction {
  id: string;
  date: string;
  type: TransactionType;
  amountMinor: number;
  categoryId?: string | undefined;
  walletId: string;
}

export interface IncomeExpenseTotals {
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
  transactionCount: number;
}

export function sumIncomeExpense(entries: readonly ReportTransaction[]): IncomeExpenseTotals {
  let incomeMinor = 0;
  let expenseMinor = 0;
  let transactionCount = 0;
  for (const entry of entries) {
    if (entry.type === 'income') {
      incomeMinor += entry.amountMinor;
      transactionCount += 1;
    } else if (entry.type === 'expense') {
      expenseMinor += entry.amountMinor;
      transactionCount += 1;
    }
  }
  return { incomeMinor, expenseMinor, netMinor: incomeMinor - expenseMinor, transactionCount };
}

export interface CategoryTotal {
  categoryId: string | null;
  totalMinor: number;
  share: number;
}

export function calculateCategoryTotals(
  entries: readonly ReportTransaction[],
  kind: 'income' | 'expense',
): CategoryTotal[] {
  const totals = new Map<string | null, number>();
  let grandTotal = 0;
  for (const entry of entries) {
    if (entry.type !== kind) continue;
    const key = entry.categoryId ?? null;
    totals.set(key, (totals.get(key) ?? 0) + entry.amountMinor);
    grandTotal += entry.amountMinor;
  }
  return [...totals.entries()]
    .map(([categoryId, totalMinor]) => ({
      categoryId,
      totalMinor,
      share: grandTotal > 0 ? totalMinor / grandTotal : 0,
    }))
    .sort((left, right) => right.totalMinor - left.totalMinor);
}

export interface TrendPoint {
  key: string;
  incomeMinor: number;
  expenseMinor: number;
}

export function buildTrend(
  entries: readonly ReportTransaction[],
  buckets: readonly TimeBucket[],
): TrendPoint[] {
  const points = new Map<string, TrendPoint>(
    buckets.map((bucket) => [bucket.key, { key: bucket.key, incomeMinor: 0, expenseMinor: 0 }]),
  );
  for (const entry of entries) {
    if (entry.type === 'transfer') continue;
    const bucket = buckets.find(
      (candidate) => entry.date >= candidate.start && entry.date <= candidate.end,
    );
    const point = bucket ? points.get(bucket.key) : undefined;
    if (!point) continue;
    if (entry.type === 'income') point.incomeMinor += entry.amountMinor;
    else point.expenseMinor += entry.amountMinor;
  }
  return [...points.values()];
}

export interface CashflowMonth {
  key: string;
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
}

export function buildMonthlyCashflow(
  entries: readonly ReportTransaction[],
  monthKeys: readonly string[],
): CashflowMonth[] {
  const months = new Map<string, CashflowMonth>(
    monthKeys.map((key) => [key, { key, incomeMinor: 0, expenseMinor: 0, netMinor: 0 }]),
  );
  for (const entry of entries) {
    const month = entry.date.slice(0, 7);
    const bucket = months.get(month);
    if (!bucket) continue;
    if (entry.type === 'income') bucket.incomeMinor += entry.amountMinor;
    else if (entry.type === 'expense') bucket.expenseMinor += entry.amountMinor;
  }
  for (const month of months.values()) {
    month.netMinor = month.incomeMinor - month.expenseMinor;
  }
  return [...months.values()];
}

export function sumByType(entries: readonly ReportTransaction[], type: TransactionType): number {
  return entries.reduce(
    (total, entry) => (entry.type === type ? total + entry.amountMinor : total),
    0,
  );
}

/** Percentage change rounded to one decimal, or null when the previous value is zero. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}
