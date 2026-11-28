import 'fake-indexeddb/auto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { createBudget, updateBudget } from '@/lib/budget-service';
import { createCategory } from '@/lib/category-service';
import { createSavingsGoal, updateSavingsGoal } from '@/lib/savings-service';
import { createWallet } from '@/lib/wallet-service';

const userId = 'user-1';
const otherUserId = 'user-2';

beforeEach(async () => {
  await db.open();
  await Promise.all(db.tables.map((table) => table.clear()));
});

afterAll(() => {
  db.close();
});

describe('planning service ownership', () => {
  it('rejects foreign budget references on create and update', async () => {
    const category = await createCategory(userId, {
      name: 'Food',
      kind: 'expense',
      color: '#10b981',
    });
    const otherCategory = await createCategory(otherUserId, {
      name: 'Other food',
      kind: 'expense',
      color: '#10b981',
    });
    const otherWallet = await createWallet(otherUserId, {
      name: 'Other cash',
      type: 'cash',
      currency: 'IDR',
      openingBalanceMinor: 0,
      color: '#4f46e5',
    });
    const input = {
      name: 'Food budget',
      categoryId: category.id,
      periodType: 'monthly' as const,
      amountMinor: 1_000_000,
      currency: 'IDR' as const,
      startDate: '2026-11-01',
      rolloverEnabled: false,
    };

    await expect(
      createBudget(userId, { ...input, categoryId: otherCategory.id }),
    ).rejects.toMatchObject({ code: 'CATEGORY_NOT_FOUND' });
    await expect(
      createBudget(userId, { ...input, walletId: otherWallet.id }),
    ).rejects.toMatchObject({ code: 'WALLET_NOT_FOUND' });
    expect(await db.budgets.count()).toBe(0);

    const budget = await createBudget(userId, input);
    await expect(
      updateBudget(userId, budget.id, { ...input, walletId: otherWallet.id }),
    ).rejects.toMatchObject({ code: 'WALLET_NOT_FOUND' });
    expect(await db.budgets.get(budget.id)).toMatchObject(input);
  });

  it('rejects foreign savings wallet references on create and update', async () => {
    const wallet = await createWallet(userId, {
      name: 'Cash',
      type: 'cash',
      currency: 'IDR',
      openingBalanceMinor: 0,
      color: '#4f46e5',
    });
    const otherWallet = await createWallet(otherUserId, {
      name: 'Other cash',
      type: 'cash',
      currency: 'IDR',
      openingBalanceMinor: 0,
      color: '#4f46e5',
    });
    const input = {
      walletId: wallet.id,
      name: 'Emergency fund',
      targetAmountMinor: 5_000_000,
      currency: 'IDR' as const,
      color: '#4f46e5',
    };

    await expect(
      createSavingsGoal(userId, { ...input, walletId: otherWallet.id }),
    ).rejects.toMatchObject({ code: 'WALLET_NOT_FOUND' });
    expect(await db.savingsGoals.count()).toBe(0);

    const goal = await createSavingsGoal(userId, input);
    await expect(
      updateSavingsGoal(userId, goal.id, { ...input, walletId: otherWallet.id }),
    ).rejects.toMatchObject({ code: 'WALLET_NOT_FOUND' });
    expect(await db.savingsGoals.get(goal.id)).toMatchObject(input);
  });
});
