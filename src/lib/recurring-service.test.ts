import 'fake-indexeddb/auto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { createCategory } from '@/lib/category-service';
import {
  advanceRecurringDate,
  createRecurring,
  runDueRecurringTransactions,
  updateRecurring,
} from '@/lib/recurring-service';
import { deleteTransaction } from '@/lib/transaction-service';
import { createWallet } from '@/lib/wallet-service';

const userId = 'user-1';

beforeEach(async () => {
  await db.open();
  await Promise.all(db.tables.map((table) => table.clear()));
});

afterAll(() => {
  db.close();
});

describe('recurring date advancement', () => {
  it('advances daily, weekly, monthly, and yearly schedules', () => {
    expect(advanceRecurringDate('2026-11-27', 'daily', 2)).toBe('2026-11-29');
    expect(advanceRecurringDate('2026-11-27', 'weekly', 2)).toBe('2026-12-11');
    expect(advanceRecurringDate('2026-01-31', 'monthly', 1)).toBe('2026-02-28');
    expect(advanceRecurringDate('2024-02-29', 'yearly', 1)).toBe('2025-02-28');
  });
});

describe('recurring transaction generation', () => {
  it('rejects foreign references and invalid updates before writing', async () => {
    const account = await createWallet(userId, {
      name: 'Cash',
      type: 'cash',
      currency: 'IDR',
      openingBalanceMinor: 0,
      color: '#4f46e5',
    });
    const category = await createCategory(userId, {
      name: 'Food',
      kind: 'expense',
      color: '#10b981',
    });
    const otherUserId = 'user-2';
    const otherAccount = await createWallet(otherUserId, {
      name: 'Other cash',
      type: 'cash',
      currency: 'IDR',
      openingBalanceMinor: 0,
      color: '#4f46e5',
    });
    const otherCategory = await createCategory(otherUserId, {
      name: 'Other food',
      kind: 'expense',
      color: '#10b981',
    });
    const input = {
      walletId: account.id,
      categoryId: category.id,
      type: 'expense' as const,
      amountMinor: 10_000,
      currency: 'IDR' as const,
      frequency: 'monthly' as const,
      interval: 1,
      startDate: '2026-11-01',
      autoPost: true,
    };

    await expect(
      createRecurring(userId, { ...input, walletId: otherAccount.id }),
    ).rejects.toMatchObject({ code: 'WALLET_ARCHIVED' });
    await expect(
      createRecurring(userId, { ...input, categoryId: otherCategory.id }),
    ).rejects.toMatchObject({ code: 'CATEGORY_NOT_FOUND' });

    const recurring = await createRecurring(userId, input);
    await expect(
      updateRecurring(userId, recurring.id, { ...input, amountMinor: 0 }),
    ).rejects.toMatchObject({ code: 'INVALID_AMOUNT' });
    await expect(
      updateRecurring(userId, recurring.id, { ...input, categoryId: otherCategory.id }),
    ).rejects.toMatchObject({ code: 'CATEGORY_NOT_FOUND' });
    expect(await db.recurringTransactions.get(recurring.id)).toMatchObject(input);
  });

  it('generates each due occurrence once and records the last processed date', async () => {
    const account = await createWallet(userId, {
      name: 'Cash',
      type: 'cash',
      currency: 'IDR',
      openingBalanceMinor: 0,
      color: '#4f46e5',
    });
    const expenseCategory = await createCategory(userId, {
      name: 'Food',
      kind: 'expense',
      color: '#10b981',
    });
    const recurring = await createRecurring(userId, {
      walletId: account.id,
      categoryId: expenseCategory.id,
      type: 'expense',
      amountMinor: 10_000,
      currency: 'IDR',
      frequency: 'daily',
      interval: 1,
      startDate: '2026-11-01',
      autoPost: true,
    });

    await expect(
      runDueRecurringTransactions(userId, { baseCurrency: 'IDR', rates: { IDR: 1 } }, '2026-11-03'),
    ).resolves.toBe(3);
    await expect(
      runDueRecurringTransactions(userId, { baseCurrency: 'IDR', rates: { IDR: 1 } }, '2026-11-03'),
    ).resolves.toBe(0);

    const transactions = await db.transactions.where('userId').equals(userId).toArray();
    expect(transactions).toHaveLength(3);
    expect(new Set(transactions.map((item) => item.recurringOccurrenceDate))).toEqual(
      new Set(['2026-11-01', '2026-11-02', '2026-11-03']),
    );
    expect(await db.recurringTransactions.get(recurring.id)).toMatchObject({
      nextRunDate: '2026-11-04',
      lastRunDate: '2026-11-03',
    });
  });

  it('does not recreate an occurrence that the user deleted', async () => {
    const account = await createWallet(userId, {
      name: 'Cash',
      type: 'cash',
      currency: 'IDR',
      openingBalanceMinor: 0,
      color: '#4f46e5',
    });
    const expenseCategory = await createCategory(userId, {
      name: 'Food',
      kind: 'expense',
      color: '#10b981',
    });
    const recurring = await createRecurring(userId, {
      walletId: account.id,
      categoryId: expenseCategory.id,
      type: 'expense',
      amountMinor: 10_000,
      currency: 'IDR',
      frequency: 'daily',
      interval: 1,
      startDate: '2026-11-01',
      autoPost: true,
    });
    const context = { baseCurrency: 'IDR', rates: { IDR: 1 } };
    await runDueRecurringTransactions(userId, context, '2026-11-03');
    const first = await db.transactions
      .where('[userId+recurringTransactionId+recurringOccurrenceDate]')
      .equals([userId, recurring.id, '2026-11-01'])
      .first();
    expect(first).toBeDefined();
    await deleteTransaction(userId, first!.id);
    await db.recurringTransactions.update(recurring.id, { nextRunDate: '2026-11-01' });

    await expect(runDueRecurringTransactions(userId, context, '2026-11-03')).resolves.toBe(0);
    const active = await db.transactions
      .where('userId')
      .equals(userId)
      .filter((item) => !item.deletedAt)
      .toArray();
    expect(active).toHaveLength(2);
    expect(active.some((item) => item.recurringOccurrenceDate === '2026-11-01')).toBe(false);
  });
});
