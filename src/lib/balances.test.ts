import { describe, expect, it } from 'vitest';
import {
  calculateSavingsGoalCurrentMinor,
  calculateWalletBalanceMinor,
  calculateWalletBalances,
  getTransactionWalletImpactMinor,
  isCashflowTransaction,
  isEditableTransaction,
} from './balances';
import type { SavingsGoal, SavingsGoalContribution, Transaction, Wallet } from '@/types';

const timestamp = '2026-11-27T00:00:00.000Z';

function wallet(id: string, openingBalanceMinor = 0): Wallet {
  return {
    id,
    userId: 'user-1',
    name: id,
    type: 'cash',
    currency: 'IDR',
    openingBalanceMinor,
    color: '#10b981',
    isArchived: false,
    sortOrder: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function transaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: crypto.randomUUID(),
    userId: 'user-1',
    walletId: 'wallet-1',
    categoryId: 'category-1',
    type: 'expense',
    amountMinor: 10_000,
    currency: 'IDR',
    exchangeRate: 1,
    exchangeRateBase: 'IDR',
    occurredAt: timestamp,
    status: 'cleared',
    tags: [],
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  };
}

describe('wallet balance calculations', () => {
  it('adds opening balance, income, and expenses', () => {
    const account = wallet('wallet-1', 100_000);
    const records = [
      transaction({ type: 'income', amountMinor: 50_000 }),
      transaction({ type: 'expense', amountMinor: 25_000 }),
    ];
    expect(calculateWalletBalanceMinor(account, records)).toBe(125_000);
  });

  it('ignores pending and deleted transactions', () => {
    const account = wallet('wallet-1', 100_000);
    const records = [
      transaction({ type: 'income', amountMinor: 50_000, status: 'pending' }),
      transaction({ type: 'income', amountMinor: 75_000, deletedAt: timestamp }),
      transaction({ type: 'expense', amountMinor: 20_000 }),
    ];
    expect(calculateWalletBalanceMinor(account, records)).toBe(80_000);
  });

  it('uses the posting-time wallet amount instead of the original currency amount', () => {
    const record = transaction({
      type: 'expense',
      amountMinor: 1_000,
      currency: 'USD',
      walletAmountMinor: 16_000_000,
      walletCurrency: 'IDR',
    });
    expect(getTransactionWalletImpactMinor(record)).toBe(-16_000_000);
  });

  it('subtracts the source leg and adds the destination leg of a transfer', () => {
    const source = wallet('wallet-1', 100_000);
    const destination = wallet('wallet-2', 20_000);
    const records = [
      transaction({
        id: 'source-leg',
        walletId: source.id,
        type: 'transfer',
        transferLeg: 'source',
        transferGroupId: 'transfer-1',
        amountMinor: 30_000,
      }),
      transaction({
        id: 'destination-leg',
        walletId: destination.id,
        type: 'transfer',
        transferLeg: 'destination',
        transferGroupId: 'transfer-1',
        amountMinor: 30_000,
      }),
    ];
    const balances = calculateWalletBalances([source, destination], records);
    expect(balances.get(source.id)).toBe(70_000);
    expect(balances.get(destination.id)).toBe(50_000);
  });

  it('does not count transfer legs as income or expense totals', () => {
    expect(
      getTransactionWalletImpactMinor(
        transaction({ type: 'transfer', transferLeg: 'source', amountMinor: 30_000 }),
      ),
    ).toBe(-30_000);
    expect(
      getTransactionWalletImpactMinor(
        transaction({ type: 'transfer', transferLeg: 'destination', amountMinor: 30_000 }),
      ),
    ).toBe(30_000);
  });

  it('applies debt ledger legs to wallet balances but never to cash flow', () => {
    const account = wallet('wallet-1', 265_512);
    const records = [
      transaction({ type: 'debt_out', amountMinor: 51_000 }),
      transaction({ type: 'debt_in', amountMinor: 53_000 }),
    ];
    expect(calculateWalletBalanceMinor(account, records)).toBe(267_512);
    expect(isCashflowTransaction(records[0]!)).toBe(false);
    expect(isCashflowTransaction(records[1]!)).toBe(false);
    expect(isEditableTransaction(records[0]!)).toBe(false);
    expect(isCashflowTransaction(transaction({ type: 'income' }))).toBe(true);
    expect(isCashflowTransaction(transaction({ type: 'expense' }))).toBe(true);
    expect(isCashflowTransaction(transaction({ type: 'transfer' }))).toBe(false);
  });
});

describe('savings goal calculations', () => {
  const goal: SavingsGoal = {
    id: 'goal-1',
    userId: 'user-1',
    name: 'Emergency fund',
    targetAmountMinor: 100_000,
    currentAmountMinor: 0,
    currency: 'IDR',
    color: '#10b981',
    status: 'active',
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  it('sums active contributions', () => {
    const contributions: SavingsGoalContribution[] = [
      {
        id: 'contribution-1',
        userId: 'user-1',
        goalId: goal.id,
        amountMinor: 25_000,
        currency: 'IDR',
        contributedAt: timestamp,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: 'contribution-2',
        userId: 'user-1',
        goalId: goal.id,
        amountMinor: 15_000,
        currency: 'IDR',
        contributedAt: timestamp,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ];
    expect(calculateSavingsGoalCurrentMinor(goal, contributions)).toBe(40_000);
  });

  it('preserves legacy balances until a contribution ledger exists', () => {
    expect(calculateSavingsGoalCurrentMinor({ ...goal, currentAmountMinor: 30_000 }, [])).toBe(
      30_000,
    );
  });
});
