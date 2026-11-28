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
