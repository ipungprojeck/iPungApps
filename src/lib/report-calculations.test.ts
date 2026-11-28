import { describe, expect, it } from 'vitest';
import {
  buildMonthlyCashflow,
  buildTrend,
  calculateCategoryTotals,
  percentChange,
  sumByType,
  sumIncomeExpense,
  type ReportTransaction,
} from './report-calculations';

function entry(overrides: Partial<ReportTransaction> = {}): ReportTransaction {
  return {
    id: 'entry-1',
    date: '2026-11-26',
    type: 'expense',
    amountMinor: 10_000,
    walletId: 'wallet-1',
    ...overrides,
  };
}

const entries: ReportTransaction[] = [
  entry({ id: 'e1', type: 'income', amountMinor: 500_000, categoryId: 'salary' }),
  entry({ id: 'e2', type: 'expense', amountMinor: 20_000, categoryId: 'food' }),
  entry({ id: 'e3', type: 'expense', amountMinor: 30_000, categoryId: 'food' }),
  entry({ id: 'e4', type: 'expense', amountMinor: 50_000, categoryId: undefined }),
  entry({ id: 'e5', type: 'transfer', amountMinor: 1_000_000 }),
];

describe('report totals', () => {
  it('sums income and expense while ignoring transfers', () => {
    expect(sumIncomeExpense(entries)).toEqual({
      incomeMinor: 500_000,
      expenseMinor: 100_000,
      netMinor: 400_000,
      transactionCount: 4,
    });
    expect(sumByType(entries, 'transfer')).toBe(1_000_000);
    expect(sumByType(entries, 'income')).toBe(500_000);
  });

  it('groups category totals with uncategorised share and sorts descending', () => {
    const totals = calculateCategoryTotals(entries, 'expense');
    expect(totals).toEqual([
      { categoryId: 'food', totalMinor: 50_000, share: 0.5 },
      { categoryId: null, totalMinor: 50_000, share: 0.5 },
    ]);
    expect(calculateCategoryTotals(entries, 'income')).toEqual([
      { categoryId: 'salary', totalMinor: 500_000, share: 1 },
    ]);
    expect(calculateCategoryTotals([], 'expense')).toEqual([]);
  });

  it('computes percentage change, including zero baselines', () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(133, 100)).toBe(33);
    expect(percentChange(0, 100)).toBe(-100);
    expect(percentChange(100, 0)).toBeNull();
    expect(percentChange(0, 0)).toBe(0);
  });
});

describe('trend and cashflow', () => {
  it('buckets entries into trend points and skips transfers', () => {
    const points = buildTrend(entries, [
      { key: '2026-11-25', start: '2026-11-25', end: '2026-11-25' },
      { key: '2026-11-26', start: '2026-11-26', end: '2026-11-26' },
    ]);
    expect(points).toEqual([
      { key: '2026-11-25', incomeMinor: 0, expenseMinor: 0 },
      { key: '2026-11-26', incomeMinor: 500_000, expenseMinor: 100_000 },
    ]);
  });

  it('builds monthly cashflow in the requested month order', () => {
    const cashflow = buildMonthlyCashflow(
      [
        entry({ date: '2026-10-05', type: 'income', amountMinor: 100_000 }),
        entry({ date: '2026-11-05', type: 'expense', amountMinor: 40_000 }),
        entry({ date: '2026-09-05', type: 'income', amountMinor: 1_000 }),
        entry({ date: '2026-11-06', type: 'transfer', amountMinor: 5_000 }),
      ],
      ['2026-10', '2026-11', '2026-12'],
    );
    expect(cashflow).toEqual([
      { key: '2026-10', incomeMinor: 100_000, expenseMinor: 0, netMinor: 100_000 },
      { key: '2026-11', incomeMinor: 0, expenseMinor: 40_000, netMinor: -40_000 },
      { key: '2026-12', incomeMinor: 0, expenseMinor: 0, netMinor: 0 },
    ]);
  });
});
