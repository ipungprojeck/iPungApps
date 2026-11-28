import { describe, expect, it } from 'vitest';
import {
  getDaysUntilDue,
  getDebtBalance,
  getDebtDisplayStatus,
  getDebtExpectedProfitMinor,
  getDebtRealizedProfitMinor,
  getMaxPaymentMinor,
  isDebtDueSoon,
  isDebtOverdue,
} from './debt-calculations';
import type { Debt, DebtPayment } from '@/types';

const timestamp = '2026-11-27T00:00:00.000Z';

function debt(overrides: Partial<Debt> = {}): Debt {
  return {
    id: 'debt-1',
    userId: 'user-1',
    direction: 'receivable',
    counterpartyName: 'Sari',
    originalAmountMinor: 53_000,
    outstandingAmountMinor: 53_000,
    currency: 'IDR',
    openedAt: timestamp,
    status: 'active',
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  };
}

function payment(id: string, amountMinor: number, overrides: Partial<DebtPayment> = {}) {
  return {
    id,
    debtId: 'debt-1',
    userId: 'user-1',
    amountMinor,
    paidAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  } satisfies DebtPayment;
}

describe('debt profit calculations', () => {
  it('calculates expected and proportional realized profit', () => {
    const record = debt({ costPriceMinor: 51_000 });
    expect(getDebtExpectedProfitMinor(record)).toBe(2_000);
    expect(getDebtRealizedProfitMinor(record, [payment('p1', 26_500)])).toBe(1_000);
    expect(getDebtRealizedProfitMinor(record, [payment('p1', 53_000)])).toBe(2_000);
  });

  it('treats a missing cost price as a plain loan with no profit', () => {
    const record = debt();
    const payments = [payment('p1', 20_000)];
    expect(getDebtExpectedProfitMinor(record)).toBe(0);
    expect(getDebtRealizedProfitMinor(record, payments)).toBe(0);
  });

  it('ignores deleted payments and never realizes profit above the markup', () => {
    const record = debt({ costPriceMinor: 50_000 });
    const payments = [
      payment('p1', 40_000),
      payment('p2', 20_000, { deletedAt: timestamp }),
      payment('p3', 20_000),
    ];
    expect(getDebtPaidSafe(payments)).toBe(60_000);
    expect(getDebtBalance(record, payments)).toMatchObject({
      paidMinor: 60_000,
      outstandingMinor: 0,
      progress: 1,
    });
    expect(getDebtRealizedProfitMinor(record, payments)).toBe(3_000);
  });

  it('supports negative profit when cost exceeds the selling price', () => {
    const record = debt({ costPriceMinor: 55_000 });
    expect(getDebtExpectedProfitMinor(record)).toBe(-2_000);
    expect(getDebtRealizedProfitMinor(record, [payment('p1', 26_500)])).toBe(-1_000);
  });
});

describe('debt status calculations', () => {
  const today = '2026-11-27';

  it('derives unpaid, partial, paid, and overdue states', () => {
    expect(getDebtDisplayStatus(debt({ dueDate: '2026-11-30' }), [], today)).toBe('unpaid');
    expect(
      getDebtDisplayStatus(debt({ dueDate: '2026-11-30' }), [payment('p1', 10_000)], today),
    ).toBe('partial');
    expect(getDebtDisplayStatus(debt(), [payment('p1', 53_000)], today)).toBe('paid');
    expect(getDebtDisplayStatus(debt({ dueDate: '2026-11-26' }), [], today)).toBe('overdue');
    expect(
      getDebtDisplayStatus(debt({ dueDate: '2026-11-26' }), [payment('p1', 10_000)], today),
    ).toBe('overdue');
  });

  it('detects due-soon and overdue dates', () => {
    expect(getDaysUntilDue('2026-11-30', today)).toBe(3);
    expect(isDebtDueSoon(debt({ dueDate: '2026-12-04' }), today)).toBe(true);
    expect(isDebtDueSoon(debt({ dueDate: '2026-12-05' }), today)).toBe(false);
    expect(isDebtDueSoon(debt({ dueDate: '2026-11-26' }), today)).toBe(false);
    expect(isDebtOverdue(debt({ dueDate: '2026-11-26' }), today)).toBe(true);
    expect(isDebtOverdue(debt({ dueDate: today }), today)).toBe(false);
  });
});

describe('debt payment limits', () => {
  it('allows the outstanding amount and the edited payment when updating', () => {
    const record = debt();
    const payments = [payment('p1', 30_000), payment('p2', 5_000)];
    expect(getMaxPaymentMinor(record, payments)).toBe(18_000);
    expect(getMaxPaymentMinor(record, payments, 'p1')).toBe(48_000);
  });

  it('returns zero when the debt is settled', () => {
    const record = debt({ originalAmountMinor: 10_000 });
    expect(getMaxPaymentMinor(record, [payment('p1', 10_000)])).toBe(0);
  });
});

function getDebtPaidSafe(payments: readonly DebtPayment[]): number {
  return getDebtBalance(debt(), payments).paidMinor;
}
