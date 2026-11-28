import { db } from '@/db';
import { FinanceError } from '@/lib/finance-errors';
import type { CurrencyCode, Wallet, WalletType } from '@/types';

export interface WalletInput {
  name: string;
  type: WalletType;
  currency: CurrencyCode;
  openingBalanceMinor: number;
  color: string;
  icon?: string | undefined;
}

function now(): string {
  return new Date().toISOString();
}

export async function createWallet(userId: string, input: WalletInput): Promise<Wallet> {
  const timestamp = now();
  const sortOrder = await db.wallets.where('userId').equals(userId).count();
  const wallet: Wallet = {
    id: crypto.randomUUID(),
    userId,
    ...input,
    isArchived: false,
    sortOrder,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await db.wallets.add(wallet);
  return wallet;
}

export async function updateWallet(
  userId: string,
  walletId: string,
  input: WalletInput,
): Promise<Wallet> {
  return db.transaction('rw', db.wallets, db.transactions, async () => {
    const wallet = await db.wallets.get(walletId);
    if (!wallet || wallet.userId !== userId || wallet.deletedAt) {
      throw new FinanceError('WALLET_NOT_FOUND');
    }
    if (wallet.currency !== input.currency) {
      const transactionCount = await db.transactions.where('walletId').equals(walletId).count();
      if (transactionCount > 0) throw new FinanceError('WALLET_CURRENCY_LOCKED');
    }
    const updated: Wallet = { ...wallet, ...input, updatedAt: now() };
    await db.wallets.put(updated);
    return updated;
  });
}

export async function setWalletArchived(
  userId: string,
  walletId: string,
  isArchived: boolean,
): Promise<void> {
  const wallet = await db.wallets.get(walletId);
  if (!wallet || wallet.userId !== userId || wallet.deletedAt) {
    throw new FinanceError('WALLET_NOT_FOUND');
  }
  await db.wallets.update(walletId, { isArchived, updatedAt: now() });
}

export async function reorderWallet(
  userId: string,
  walletId: string,
  direction: -1 | 1,
): Promise<void> {
  const wallets = await db.wallets
    .where('userId')
    .equals(userId)
    .filter((wallet) => !wallet.deletedAt)
    .sortBy('sortOrder');
  const index = wallets.findIndex((wallet) => wallet.id === walletId);
  const current = wallets[index];
  const target = wallets[index + direction];
  if (!current || !target) return;
  const timestamp = now();
  await db.transaction('rw', db.wallets, async () => {
    await db.wallets.update(current.id, { sortOrder: target.sortOrder, updatedAt: timestamp });
    await db.wallets.update(target.id, { sortOrder: current.sortOrder, updatedAt: timestamp });
  });
}

/**
 * Merges `sourceId` into `targetId`: every record that references the source wallet is
 * repointed to the target, the source opening balance is added to the target, and the
 * source wallet is archived. Only same-currency wallets can be merged so wallet amounts
 * stay valid without re-pricing history.
 */
export async function mergeWallets(
  userId: string,
  sourceId: string,
  targetId: string,
): Promise<void> {
  if (sourceId === targetId) throw new FinanceError('SAME_WALLET');

  await db.transaction(
    'rw',
    [
      db.wallets,
      db.transactions,
      db.debts,
      db.debtPayments,
      db.budgets,
      db.recurringTransactions,
      db.savingsGoals,
      db.businessSales,
    ],
    async () => {
      const source = await db.wallets.get(sourceId);
      const target = await db.wallets.get(targetId);
      if (!source || source.userId !== userId || source.deletedAt) {
        throw new FinanceError('WALLET_NOT_FOUND');
      }
      if (!target || target.userId !== userId || target.deletedAt) {
        throw new FinanceError('WALLET_NOT_FOUND');
      }
      if (target.isArchived) throw new FinanceError('WALLET_ARCHIVED');
      if (source.currency !== target.currency) {
        throw new FinanceError('WALLET_MERGE_CURRENCY');
      }

      const timestamp = now();

      await db.transactions
        .where('walletId')
        .equals(sourceId)
        .modify((transaction) => {
          transaction.walletId = targetId;
          if (transaction.destinationWalletId === sourceId) {
            transaction.destinationWalletId = targetId;
          }
          transaction.updatedAt = timestamp;
        });
      await db.transactions
        .where('userId')
        .equals(userId)
        .filter((transaction) => transaction.destinationWalletId === sourceId)
        .modify((transaction) => {
          transaction.destinationWalletId = targetId;
          transaction.updatedAt = timestamp;
        });

      await db.debts
        .where('userId')
        .equals(userId)
        .filter((debt) => debt.walletId === sourceId)
        .modify((debt) => {
          debt.walletId = targetId;
          debt.updatedAt = timestamp;
        });
      await db.debtPayments
        .where('userId')
        .equals(userId)
        .filter((payment) => payment.walletId === sourceId)
        .modify((payment) => {
          payment.walletId = targetId;
          payment.updatedAt = timestamp;
        });
      await db.budgets
        .where('userId')
        .equals(userId)
        .filter((budget) => budget.walletId === sourceId)
        .modify((budget) => {
          budget.walletId = targetId;
          budget.updatedAt = timestamp;
        });
      await db.recurringTransactions
        .where('userId')
        .equals(userId)
        .filter((item) => item.walletId === sourceId)
        .modify((item) => {
          item.walletId = targetId;
          item.updatedAt = timestamp;
        });
      await db.recurringTransactions
        .where('userId')
        .equals(userId)
        .filter((item) => item.destinationWalletId === sourceId)
        .modify((item) => {
          item.destinationWalletId = targetId;
          item.updatedAt = timestamp;
        });
      await db.savingsGoals
        .where('userId')
        .equals(userId)
        .filter((goal) => goal.walletId === sourceId)
        .modify((goal) => {
          goal.walletId = targetId;
          goal.updatedAt = timestamp;
        });
      await db.businessSales
        .where('userId')
        .equals(userId)
        .filter((sale) => sale.walletId === sourceId)
        .modify((sale) => {
          sale.walletId = targetId;
          sale.updatedAt = timestamp;
        });

      await db.wallets.update(targetId, {
        openingBalanceMinor: target.openingBalanceMinor + source.openingBalanceMinor,
        updatedAt: timestamp,
      });
      await db.wallets.update(sourceId, {
        openingBalanceMinor: 0,
        isArchived: true,
        updatedAt: timestamp,
      });
    },
  );
}
