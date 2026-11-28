import { endOfMonth, format, parseISO } from 'date-fns';
import { db } from '@/db';
import { isPostedTransaction } from '@/lib/balances';
import { convertMoney } from '@/lib/currency';
import { getLocalDateKey } from '@/lib/date-time';
import { FinanceError } from '@/lib/finance-errors';
import type { RateContext } from '@/lib/transaction-service';
import type { Budget, BudgetPeriod, CurrencyCode, Transaction, Wallet } from '@/types';

export interface BudgetInput {
  name: string;
  categoryId?: string | undefined;
  walletId?: string | undefined;
  periodType: BudgetPeriod;
  amountMinor: number;
  currency: CurrencyCode;
  startDate: string;
  endDate?: string | undefined;
  rolloverEnabled: boolean;
}

function now(): string {
  return new Date().toISOString();
}

async function validateReferences(userId: string, input: BudgetInput): Promise<void> {
  if (input.categoryId) {
    const category = await db.categories.get(input.categoryId);
    if (!category || category.userId !== userId || category.deletedAt) {
      throw new FinanceError('CATEGORY_NOT_FOUND');
    }
    if (category.kind !== 'expense') throw new FinanceError('CATEGORY_KIND_MISMATCH');
  }
  if (input.walletId) {
    const wallet = await db.wallets.get(input.walletId);
    if (!wallet || wallet.userId !== userId || wallet.deletedAt) {
      throw new FinanceError('WALLET_NOT_FOUND');
    }
  }
}

export async function createBudget(userId: string, input: BudgetInput): Promise<Budget> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new FinanceError('INVALID_AMOUNT');
  }
  await validateReferences(userId, input);
  const timestamp = now();
  const budget: Budget = {
    id: crypto.randomUUID(),
    userId,
    ...input,
    isArchived: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await db.budgets.add(budget);
  return budget;
}

export async function updateBudget(
  userId: string,
  budgetId: string,
  input: BudgetInput,
): Promise<Budget> {
  const budget = await db.budgets.get(budgetId);
  if (!budget || budget.userId !== userId || budget.deletedAt) {
    throw new FinanceError('BUDGET_NOT_FOUND');
  }
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new FinanceError('INVALID_AMOUNT');
  }
  await validateReferences(userId, input);
  const updated: Budget = { ...budget, ...input, updatedAt: now() };
  await db.budgets.put(updated);
  return updated;
}

export async function setBudgetArchived(
  userId: string,
  budgetId: string,
  isArchived: boolean,
): Promise<void> {
  const budget = await db.budgets.get(budgetId);
  if (!budget || budget.userId !== userId || budget.deletedAt) {
    throw new FinanceError('BUDGET_NOT_FOUND');
  }
  await db.budgets.update(budgetId, { isArchived, updatedAt: now() });
}

export function getBudgetDateRange(budget: Budget): { start: string; end: string } {
  if (budget.periodType === 'monthly') {
    return {
      start: format(parseISO(budget.startDate), 'yyyy-MM-01'),
      end: format(endOfMonth(parseISO(budget.startDate)), 'yyyy-MM-dd'),
    };
  }
  return {
    start: budget.startDate,
    end: budget.endDate ?? format(endOfMonth(parseISO(budget.startDate)), 'yyyy-MM-dd'),
  };
}

export function calculateBudgetSpentMinor(
  budget: Budget,
  transactions: readonly Transaction[],
  wallets: readonly Wallet[],
  context: RateContext,
): number {
  const range = getBudgetDateRange(budget);
  const walletCurrencies = new Map(wallets.map((wallet) => [wallet.id, wallet.currency]));
  return transactions.reduce((total, transaction) => {
    const date = getLocalDateKey(transaction.occurredAt);
    if (
      !isPostedTransaction(transaction) ||
      transaction.type !== 'expense' ||
      date < range.start ||
      date > range.end ||
      (budget.categoryId && transaction.categoryId !== budget.categoryId) ||
      (budget.walletId && transaction.walletId !== budget.walletId)
    ) {
      return total;
    }
    const currency =
      transaction.walletCurrency ??
      walletCurrencies.get(transaction.walletId) ??
      transaction.currency;
    const amount = transaction.walletAmountMinor ?? transaction.amountMinor;
    return (
      total +
      (convertMoney(amount, currency, budget.currency, {
        rates: context.rates,
        rateBaseCurrency: context.baseCurrency,
      }) ?? 0)
    );
  }, 0);
}
