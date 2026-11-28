import { addDays, addMonths, addWeeks, addYears, format, parseISO } from 'date-fns';
import { db } from '@/db';
import { FinanceError } from '@/lib/finance-errors';
import {
  buildIncomeExpenseRecord,
  buildTransferRecords,
  type RateContext,
} from '@/lib/transaction-service';
import type {
  CurrencyCode,
  PaymentMethod,
  RecurrenceFrequency,
  RecurringTransaction,
} from '@/types';

export interface RecurringInput {
  walletId: string;
  categoryId?: string | undefined;
  destinationWalletId?: string | undefined;
  type: 'income' | 'expense' | 'transfer';
  amountMinor: number;
  currency: CurrencyCode;
  frequency: RecurrenceFrequency;
  interval: number;
  startDate: string;
  endDate?: string | undefined;
  autoPost: boolean;
  note?: string | undefined;
  paymentMethod?: PaymentMethod | undefined;
  tags?: string[] | undefined;
}

const runningUsers = new Set<string>();

function now(): string {
  return new Date().toISOString();
}

export function advanceRecurringDate(
  date: string,
  frequency: RecurrenceFrequency,
  interval: number,
): string {
  const value = parseISO(date);
  if (frequency === 'daily') return format(addDays(value, interval), 'yyyy-MM-dd');
  if (frequency === 'weekly') return format(addWeeks(value, interval), 'yyyy-MM-dd');
  if (frequency === 'monthly') return format(addMonths(value, interval), 'yyyy-MM-dd');
  return format(addYears(value, interval), 'yyyy-MM-dd');
}

async function getWritableWallet(userId: string, walletId: string) {
  const wallet = await db.wallets.get(walletId);
  if (!wallet || wallet.userId !== userId || wallet.deletedAt || wallet.isArchived) {
    throw new FinanceError('WALLET_ARCHIVED');
  }
  return wallet;
}

async function validateInput(userId: string, input: RecurringInput): Promise<void> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new FinanceError('INVALID_AMOUNT');
  }
  await getWritableWallet(userId, input.walletId);
  if (input.type === 'transfer') {
    if (!input.destinationWalletId) throw new FinanceError('WALLET_NOT_FOUND');
    if (input.destinationWalletId === input.walletId) throw new FinanceError('SAME_WALLET');
    await getWritableWallet(userId, input.destinationWalletId);
    return;
  }
  if (!input.categoryId) throw new FinanceError('CATEGORY_NOT_FOUND');
  const category = await db.categories.get(input.categoryId);
  if (!category || category.userId !== userId || category.deletedAt) {
    throw new FinanceError('CATEGORY_NOT_FOUND');
  }
  if (category.kind !== input.type) throw new FinanceError('CATEGORY_KIND_MISMATCH');
}

export async function createRecurring(
  userId: string,
  input: RecurringInput,
): Promise<RecurringTransaction> {
  await validateInput(userId, input);
  const timestamp = now();
  const recurring: RecurringTransaction = {
    id: crypto.randomUUID(),
    userId,
    walletId: input.walletId,
    ...(input.categoryId ? { categoryId: input.categoryId } : {}),
    ...(input.destinationWalletId ? { destinationWalletId: input.destinationWalletId } : {}),
    type: input.type,
    amountMinor: input.amountMinor,
    currency: input.currency,
    frequency: input.frequency,
    interval: input.interval,
    startDate: input.startDate,
    nextRunDate: input.startDate,
    ...(input.endDate ? { endDate: input.endDate } : {}),
    status: 'active',
    autoPost: input.autoPost,
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await db.recurringTransactions.add(recurring);
  return recurring;
}

export async function updateRecurring(
  userId: string,
  recurringId: string,
  input: RecurringInput,
): Promise<RecurringTransaction> {
  const existing = await db.recurringTransactions.get(recurringId);
  if (!existing || existing.userId !== userId || existing.deletedAt) {
    throw new FinanceError('RECURRING_NOT_FOUND');
  }
  await validateInput(userId, input);
  const timestamp = now();
  const updated: RecurringTransaction = {
    id: existing.id,
    userId: existing.userId,
    walletId: input.walletId,
    ...(input.categoryId ? { categoryId: input.categoryId } : {}),
    ...(input.destinationWalletId ? { destinationWalletId: input.destinationWalletId } : {}),
    type: input.type,
    amountMinor: input.amountMinor,
    currency: input.currency,
    frequency: input.frequency,
    interval: input.interval,
    startDate: input.startDate,
    nextRunDate: input.startDate === existing.startDate ? existing.nextRunDate : input.startDate,
    ...(input.endDate ? { endDate: input.endDate } : {}),
    ...(existing.lastRunDate ? { lastRunDate: existing.lastRunDate } : {}),
    status: existing.status,
    autoPost: input.autoPost,
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    createdAt: existing.createdAt,
    updatedAt: timestamp,
  };
  await db.recurringTransactions.put(updated);
  return updated;
}

export async function setRecurringStatus(
  userId: string,
  recurringId: string,
  status: 'active' | 'paused',
): Promise<void> {
  const recurring = await db.recurringTransactions.get(recurringId);
  if (!recurring || recurring.userId !== userId || recurring.deletedAt) {
    throw new FinanceError('RECURRING_NOT_FOUND');
  }
  await db.recurringTransactions.update(recurringId, { status, updatedAt: now() });
}

export async function deleteRecurring(userId: string, recurringId: string): Promise<void> {
  const recurring = await db.recurringTransactions.get(recurringId);
  if (!recurring || recurring.userId !== userId || recurring.deletedAt) {
    throw new FinanceError('RECURRING_NOT_FOUND');
  }
  await db.recurringTransactions.update(recurringId, { deletedAt: now(), updatedAt: now() });
}

export async function runDueRecurringTransactions(
  userId: string,
  context: RateContext,
  today = format(new Date(), 'yyyy-MM-dd'),
): Promise<number> {
  if (runningUsers.has(userId)) return 0;
  runningUsers.add(userId);
  try {
    return await db.transaction(
      'rw',
      db.recurringTransactions,
      db.transactions,
      db.wallets,
      db.categories,
      async () => {
        const recurring = await db.recurringTransactions
          .where('[userId+status]')
          .equals([userId, 'active'])
          .filter((item) => !item.deletedAt && item.autoPost && item.nextRunDate <= today)
          .sortBy('nextRunDate');
        let generated = 0;
        for (const item of recurring) {
          let nextRunDate = item.nextRunDate;
          let lastProcessedDate = item.lastRunDate;
          while (nextRunDate <= today && (!item.endDate || nextRunDate <= item.endDate)) {
            lastProcessedDate = nextRunDate;
            const existing = await db.transactions
              .where('[userId+recurringTransactionId+recurringOccurrenceDate]')
              .equals([userId, item.id, nextRunDate])
              .first();
            if (!existing) {
              try {
                const occurredAt = new Date(`${nextRunDate}T12:00:00`).toISOString();
                if (item.type === 'transfer' && item.destinationWalletId) {
                  const [sourceWallet, destinationWallet] = await Promise.all([
                    getWritableWallet(userId, item.walletId),
                    getWritableWallet(userId, item.destinationWalletId),
                  ]);
                  const records = buildTransferRecords(
                    userId,
                    {
                      amountMinor: item.amountMinor,
                      currency: item.currency,
                      sourceWalletId: item.walletId,
                      destinationWalletId: item.destinationWalletId,
                      occurredAt,
                      note: item.note,
                      tags: [],
                    },
                    sourceWallet,
                    destinationWallet,
                    context,
                  ).map((record) => ({
                    ...record,
                    recurringTransactionId: item.id,
                    recurringOccurrenceDate: nextRunDate,
                  }));
                  await db.transactions.bulkAdd(records);
                } else if ((item.type === 'income' || item.type === 'expense') && item.categoryId) {
                  const wallet = await getWritableWallet(userId, item.walletId);
                  const category = await db.categories.get(item.categoryId);
                  if (!category || category.userId !== userId || category.deletedAt) {
                    throw new FinanceError('CATEGORY_NOT_FOUND');
                  }
                  const record = buildIncomeExpenseRecord(
                    userId,
                    {
                      type: item.type,
                      amountMinor: item.amountMinor,
                      currency: item.currency,
                      walletId: item.walletId,
                      categoryId: item.categoryId,
                      occurredAt,
                      note: item.note,
                      tags: [],
                    },
                    wallet,
                    context,
                  );
                  await db.transactions.add({
                    ...record,
                    recurringTransactionId: item.id,
                    recurringOccurrenceDate: nextRunDate,
                  });
                }
                generated += 1;
              } catch {
                // A paused source or missing category must not block later occurrences.
              }
            }
            nextRunDate = advanceRecurringDate(nextRunDate, item.frequency, item.interval);
          }
          await db.recurringTransactions.update(item.id, {
            nextRunDate,
            ...(lastProcessedDate ? { lastRunDate: lastProcessedDate } : {}),
            updatedAt: now(),
          });
        }
        return generated;
      },
    );
  } finally {
    runningUsers.delete(userId);
  }
}
