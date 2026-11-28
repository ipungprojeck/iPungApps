import 'fake-indexeddb/auto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { calculateWalletBalanceMinor } from '@/lib/balances';
import { createCategory } from '@/lib/category-service';
import { createIncomeExpense, createTransfer, type RateContext } from '@/lib/transaction-service';
import { createWallet, mergeWallets } from '@/lib/wallet-service';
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

describe('mergeWallets', () => {
  it('moves history into the target wallet and preserves the combined balance', async () => {
    const target = await wallet('Cash', 100_000);
    const source = await wallet('Savings', 50_000);
    const income = await createCategory(userId, {
      name: 'Salary',
      kind: 'income',
      color: '#10b981',
    });
    const expense = await createCategory(userId, {
      name: 'Food',
      kind: 'expense',
      color: '#f43f5e',
    });

    await createIncomeExpense(
      userId,
      {
        type: 'income',
        amountMinor: 30_000,
        currency: 'IDR',
        walletId: target.id,
        categoryId: income.id,
        occurredAt,
        tags: [],
      },
      context,
    );
    await createIncomeExpense(
      userId,
      {
        type: 'expense',
        amountMinor: 10_000,
        currency: 'IDR',
        walletId: source.id,
        categoryId: expense.id,
        occurredAt,
        tags: [],
      },
      context,
    );
    await createTransfer(
      userId,
      {
        amountMinor: 20_000,
        currency: 'IDR',
        sourceWalletId: target.id,
        destinationWalletId: source.id,
        occurredAt,
        tags: [],
      },
      context,
    );
    await db.debts.add({
      id: crypto.randomUUID(),
      userId,
      direction: 'receivable',
      counterpartyName: 'Customer',
      originalAmountMinor: 5_000,
      outstandingAmountMinor: 5_000,
      currency: 'IDR',
      openedAt: occurredAt,
      status: 'active',
      walletId: source.id,
      createdAt: occurredAt,
      updatedAt: occurredAt,
    });

    expect(await balance(target)).toBe(110_000);
    expect(await balance(source)).toBe(60_000);
    const totalBefore = (await balance(target)) + (await balance(source));

    await mergeWallets(userId, source.id, target.id);

    const mergedTarget = await db.wallets.get(target.id);
    const mergedSource = await db.wallets.get(source.id);
    expect(mergedTarget).toBeDefined();
    expect(mergedSource?.isArchived).toBe(true);
    expect(mergedSource?.openingBalanceMinor).toBe(0);

    expect(await balance(mergedTarget as Wallet)).toBe(totalBefore);
    expect(await balance(mergedSource as Wallet)).toBe(0);

    const transactions = await db.transactions.where('userId').equals(userId).toArray();
    expect(transactions.every((transaction) => transaction.walletId === target.id)).toBe(true);
    expect(
      transactions.every(
        (transaction) =>
          transaction.destinationWalletId === undefined ||
          transaction.destinationWalletId === target.id,
      ),
    ).toBe(true);

    const debt = await db.debts.where('userId').equals(userId).first();
    expect(debt?.walletId).toBe(target.id);
  });

  it('rejects invalid merge requests without touching the wallets', async () => {
    const first = await wallet('Cash', 10_000);
    const second = await wallet('Bank', 20_000);
    const usd = await wallet('USD wallet', 5_000, 'USD');
    const archived = await wallet('Old wallet', 0);
    await db.wallets.update(archived.id, { isArchived: true });

    await expect(mergeWallets(userId, first.id, first.id)).rejects.toMatchObject({
      code: 'SAME_WALLET',
    });
    await expect(mergeWallets(userId, first.id, usd.id)).rejects.toMatchObject({
      code: 'WALLET_MERGE_CURRENCY',
    });
    await expect(mergeWallets(userId, first.id, archived.id)).rejects.toMatchObject({
      code: 'WALLET_ARCHIVED',
    });
    await expect(mergeWallets(userId, 'missing', second.id)).rejects.toMatchObject({
      code: 'WALLET_NOT_FOUND',
    });

    const wallets = await db.wallets.where('userId').equals(userId).toArray();
    expect(wallets.find((item) => item.id === first.id)?.isArchived).toBe(false);
    expect(wallets.find((item) => item.id === second.id)?.isArchived).toBe(false);
  });
});
