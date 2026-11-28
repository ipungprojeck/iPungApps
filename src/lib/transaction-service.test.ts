import 'fake-indexeddb/auto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { calculateWalletBalanceMinor } from '@/lib/balances';
import { createCategory } from '@/lib/category-service';
import type { PreparedTransaction } from '@/lib/data-portability';
import {
  createIncomeExpense,
  createTransfer,
  deleteTransaction,
  importPreparedTransactions,
  restoreTransactions,
  updateIncomeExpense,
  updateTransfer,
  type RateContext,
} from '@/lib/transaction-service';
import { createWallet } from '@/lib/wallet-service';
import type { Wallet } from '@/types';

const userId = 'user-1';
const context: RateContext = {
  baseCurrency: 'IDR',
  rates: { IDR: 1, USD: 0.0000625 },
};
const occurredAt = '2026-11-27T12:00:00.000Z';

async function wallet(name: string, openingBalanceMinor: number, currency = 'IDR') {
  return createWallet(userId, {
    name,
    type: 'cash',
    currency,
    openingBalanceMinor,
    color: '#4f46e5',
  });
}

async function category(name: string, kind: 'income' | 'expense') {
  return createCategory(userId, { name, kind, color: '#10b981' });
}

async function balance(account: Wallet): Promise<number> {
  const transactions = await db.transactions.where('userId').equals(userId).toArray();
  return calculateWalletBalanceMinor(account, transactions);
}

beforeEach(async () => {
  await db.open();
  await Promise.all(db.tables.map((table) => table.clear()));
});

afterAll(() => {
  db.close();
});

describe('transaction service balance invariants', () => {
  it('keeps balances consistent through create, update, delete, and undo', async () => {
    const account = await wallet('Cash', 100_000);
    const incomeCategory = await category('Salary', 'income');
    const expenseCategory = await category('Food', 'expense');

    await createIncomeExpense(
      userId,
      {
        type: 'income',
        amountMinor: 50_000,
        currency: 'IDR',
        walletId: account.id,
        categoryId: incomeCategory.id,
        occurredAt,
        tags: [],
      },
      context,
    );
    expect(await balance(account)).toBe(150_000);

    const expense = await createIncomeExpense(
      userId,
      {
        type: 'expense',
        amountMinor: 25_000,
        currency: 'IDR',
        walletId: account.id,
        categoryId: expenseCategory.id,
        occurredAt,
        tags: [],
      },
      context,
    );
    expect(await balance(account)).toBe(125_000);

    await updateIncomeExpense(
      userId,
      expense.id,
      {
        type: 'expense',
        amountMinor: 30_000,
        currency: 'IDR',
        walletId: account.id,
        categoryId: expenseCategory.id,
        occurredAt,
        tags: [],
      },
      context,
    );
    expect(await balance(account)).toBe(120_000);

    const deletedIds = await deleteTransaction(userId, expense.id);
    expect(await balance(account)).toBe(150_000);

    await restoreTransactions(userId, deletedIds);
    expect(await balance(account)).toBe(120_000);
  });

  it('moves an updated expense impact between wallets', async () => {
    const source = await wallet('Cash', 100_000);
    const destination = await wallet('Bank', 20_000);
    const expenseCategory = await category('Food', 'expense');
    const expense = await createIncomeExpense(
      userId,
      {
        type: 'expense',
        amountMinor: 30_000,
        currency: 'IDR',
        walletId: source.id,
        categoryId: expenseCategory.id,
        occurredAt,
        tags: [],
      },
      context,
    );

    await updateIncomeExpense(
      userId,
      expense.id,
      {
        type: 'expense',
        amountMinor: 30_000,
        currency: 'IDR',
        walletId: destination.id,
        categoryId: expenseCategory.id,
        occurredAt,
        tags: [],
      },
      context,
    );

    expect(await balance(source)).toBe(100_000);
    expect(await balance(destination)).toBe(-10_000);
  });

  it('keeps both transfer legs consistent through update, delete, and undo', async () => {
    const source = await wallet('Cash', 100_000);
    const destination = await wallet('Savings', 50_000);
    const [sourceLeg] = await createTransfer(
      userId,
      {
        amountMinor: 30_000,
        currency: 'IDR',
        sourceWalletId: source.id,
        destinationWalletId: destination.id,
        occurredAt,
        tags: [],
      },
      context,
    );
    expect(sourceLeg?.transferGroupId).toBeTruthy();
    expect(await balance(source)).toBe(70_000);
    expect(await balance(destination)).toBe(80_000);

    const [updatedSource] = await updateTransfer(
      userId,
      sourceLeg!.transferGroupId!,
      {
        amountMinor: 40_000,
        currency: 'IDR',
        sourceWalletId: source.id,
        destinationWalletId: destination.id,
        occurredAt,
        tags: [],
      },
      context,
    );
    expect(await balance(source)).toBe(60_000);
    expect(await balance(destination)).toBe(90_000);

    const deletedIds = await deleteTransaction(userId, updatedSource!.id);
    expect(deletedIds).toHaveLength(2);
    expect(await balance(source)).toBe(100_000);
    expect(await balance(destination)).toBe(50_000);

    await restoreTransactions(userId, deletedIds);
    expect(await balance(source)).toBe(60_000);
    expect(await balance(destination)).toBe(90_000);
  });

  it('retains posting-time conversion after exchange rates change', async () => {
    const account = await wallet('Rupiah account', 1_000_000);
    const incomeCategory = await category('Salary', 'income');
    await createIncomeExpense(
      userId,
      {
        type: 'income',
        amountMinor: 1_000,
        currency: 'USD',
        walletId: account.id,
        categoryId: incomeCategory.id,
        occurredAt,
        tags: [],
      },
      context,
    );

    expect(await balance(account)).toBe(1_160_000);
    context.rates.USD = 0.00005;
    expect(await balance(account)).toBe(1_160_000);
    context.rates.USD = 0.0000625;
  });

  it('rejects another user wallet before writing a transaction', async () => {
    const otherWallet = await createWallet('user-2', {
      name: 'Private wallet',
      type: 'cash',
      currency: 'IDR',
      openingBalanceMinor: 0,
      color: '#4f46e5',
    });
    const expenseCategory = await category('Food', 'expense');

    await expect(
      createIncomeExpense(
        userId,
        {
          type: 'expense',
          amountMinor: 10_000,
          currency: 'IDR',
          walletId: otherWallet.id,
          categoryId: expenseCategory.id,
          occurredAt,
          tags: [],
        },
        context,
      ),
    ).rejects.toMatchObject({ code: 'WALLET_NOT_FOUND' });
    expect(await db.transactions.count()).toBe(0);
  });
});

describe('transaction import persistence', () => {
  it('rolls back every prepared row when a later row fails', async () => {
    const account = await wallet('Cash', 0);
    const expenseCategory = await category('Food', 'expense');
    const records: PreparedTransaction[] = [
      {
        kind: 'income-expense',
        fingerprint: 'valid-row',
        input: {
          type: 'expense',
          amountMinor: 10_000,
          currency: 'IDR',
          walletId: account.id,
          categoryId: expenseCategory.id,
          occurredAt,
          tags: [],
        },
      },
      {
        kind: 'income-expense',
        fingerprint: 'invalid-row',
        input: {
          type: 'expense',
          amountMinor: 20_000,
          currency: 'IDR',
          walletId: 'missing-wallet',
          categoryId: expenseCategory.id,
          occurredAt,
          tags: [],
        },
      },
    ];

    await expect(importPreparedTransactions(userId, records, context)).rejects.toMatchObject({
      code: 'WALLET_NOT_FOUND',
    });
    expect(await db.transactions.count()).toBe(0);
    expect(await balance(account)).toBe(0);
  });
});
