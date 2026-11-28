import { db } from '@/db';
import { FinanceError } from '@/lib/finance-errors';
import { convertMoney, type ExchangeRateMap } from '@/lib/currency';
import type { PreparedTransaction } from '@/lib/data-portability';
import type {
  Category,
  CurrencyCode,
  PaymentMethod,
  Transaction,
  TransactionStatus,
  TransactionType,
  Wallet,
} from '@/types';

export interface RateContext {
  baseCurrency: CurrencyCode;
  rates: ExchangeRateMap;
}

export interface IncomeExpenseInput {
  type: Exclude<TransactionType, 'transfer'>;
  amountMinor: number;
  currency: CurrencyCode;
  walletId: string;
  categoryId: string;
  occurredAt: string;
  note?: string | undefined;
  tags: string[];
  paymentMethod?: PaymentMethod | undefined;
  receiptId?: string | undefined;
  status?: TransactionStatus | undefined;
}

export interface TransferInput {
  amountMinor: number;
  currency: CurrencyCode;
  sourceWalletId: string;
  destinationWalletId: string;
  occurredAt: string;
  note?: string | undefined;
  tags: string[];
}

function now(): string {
  return new Date().toISOString();
}

function getRate(currency: CurrencyCode, context: RateContext): number {
  if (currency === context.baseCurrency) return 1;
  const rate = context.rates[currency];
  if (!rate || !Number.isFinite(rate) || rate <= 0) throw new FinanceError('MISSING_RATE');
  return rate;
}

function assertPositiveAmount(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0)
    throw new FinanceError('INVALID_AMOUNT');
}

function convertAtPosting(
  amountMinor: number,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  context: RateContext,
): number {
  const converted = convertMoney(amountMinor, fromCurrency, toCurrency, {
    rates: context.rates,
    rateBaseCurrency: context.baseCurrency,
  });
  if (converted == null) throw new FinanceError('MISSING_RATE');
  return converted;
}

async function getActiveWallet(userId: string, walletId: string): Promise<Wallet> {
  const wallet = await db.wallets.get(walletId);
  if (!wallet || wallet.userId !== userId || wallet.deletedAt)
    throw new FinanceError('WALLET_NOT_FOUND');
  if (wallet.isArchived) throw new FinanceError('WALLET_ARCHIVED');
  return wallet;
}

async function validateCategory(
  userId: string,
  categoryId: string,
  type: Exclude<TransactionType, 'transfer'>,
): Promise<Category> {
  const category = await db.categories.get(categoryId);
  if (!category || category.userId !== userId || category.deletedAt) {
    throw new FinanceError('CATEGORY_NOT_FOUND');
  }
  if (category.kind !== type) throw new FinanceError('CATEGORY_KIND_MISMATCH');
  return category;
}

async function validateReceipt(userId: string, receiptId: string | undefined): Promise<void> {
  if (!receiptId) return;
  const receipt = await db.receipts.get(receiptId);
  if (!receipt || receipt.userId !== userId) throw new FinanceError('RECEIPT_NOT_FOUND');
}

export function buildIncomeExpenseRecord(
  userId: string,
  input: IncomeExpenseInput,
  wallet: Wallet,
  context: RateContext,
  id: string = crypto.randomUUID(),
): Transaction {
  assertPositiveAmount(input.amountMinor);
  const timestamp = now();
  return {
    id,
    userId,
    walletId: wallet.id,
    categoryId: input.categoryId,
    type: input.type,
    amountMinor: input.amountMinor,
    currency: input.currency,
    exchangeRate: getRate(input.currency, context),
    exchangeRateBase: context.baseCurrency,
    walletAmountMinor: convertAtPosting(
      input.amountMinor,
      input.currency,
      wallet.currency,
      context,
    ),
    walletCurrency: wallet.currency,
    occurredAt: input.occurredAt,
    status: input.status ?? 'cleared',
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    ...(input.paymentMethod ? { paymentMethod: input.paymentMethod } : {}),
    ...(input.receiptId ? { receiptId: input.receiptId } : {}),
    tags: input.tags,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export async function createIncomeExpense(
  userId: string,
  input: IncomeExpenseInput,
  context: RateContext,
): Promise<Transaction> {
  return db.transaction('rw', db.transactions, db.wallets, db.categories, db.receipts, async () => {
    const wallet = await getActiveWallet(userId, input.walletId);
    await validateCategory(userId, input.categoryId, input.type);
    await validateReceipt(userId, input.receiptId);
    const transaction = buildIncomeExpenseRecord(userId, input, wallet, context);
    await db.transactions.add(transaction);
    return transaction;
  });
}

export async function updateIncomeExpense(
  userId: string,
  transactionId: string,
  input: IncomeExpenseInput,
  context: RateContext,
): Promise<Transaction> {
  return db.transaction('rw', db.transactions, db.wallets, db.categories, db.receipts, async () => {
    const existing = await db.transactions.get(transactionId);
    if (
      !existing ||
      existing.userId !== userId ||
      existing.deletedAt ||
      existing.type === 'transfer'
    ) {
      throw new FinanceError('TRANSACTION_NOT_FOUND');
    }
    const wallet = await getActiveWallet(userId, input.walletId);
    await validateCategory(userId, input.categoryId, input.type);
    await validateReceipt(userId, input.receiptId);
    const updated = buildIncomeExpenseRecord(userId, input, wallet, context, existing.id);
    await db.transactions.put({ ...updated, createdAt: existing.createdAt });
    return { ...updated, createdAt: existing.createdAt };
  });
}

export function buildTransferRecords(
  userId: string,
  input: TransferInput,
  sourceWallet: Wallet,
  destinationWallet: Wallet,
  context: RateContext,
  groupId = crypto.randomUUID(),
): [Transaction, Transaction] {
  assertPositiveAmount(input.amountMinor);
  if (sourceWallet.id === destinationWallet.id) throw new FinanceError('SAME_WALLET');
  const timestamp = now();
  const sourceWalletAmount = convertAtPosting(
    input.amountMinor,
    input.currency,
    sourceWallet.currency,
    context,
  );
  const destinationAmount = convertAtPosting(
    sourceWalletAmount,
    sourceWallet.currency,
    destinationWallet.currency,
    context,
  );
  const common = {
    userId,
    type: 'transfer' as const,
    occurredAt: input.occurredAt,
    status: 'cleared' as const,
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    tags: input.tags,
    transferGroupId: groupId,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const source: Transaction = {
    ...common,
    id: crypto.randomUUID(),
    walletId: sourceWallet.id,
    destinationWalletId: destinationWallet.id,
    transferLeg: 'source',
    amountMinor: input.amountMinor,
    currency: input.currency,
    exchangeRate: getRate(input.currency, context),
    exchangeRateBase: context.baseCurrency,
    walletAmountMinor: sourceWalletAmount,
    walletCurrency: sourceWallet.currency,
  };
  const destination: Transaction = {
    ...common,
    id: crypto.randomUUID(),
    walletId: destinationWallet.id,
    destinationWalletId: sourceWallet.id,
    transferLeg: 'destination',
    amountMinor: destinationAmount,
    currency: destinationWallet.currency,
    exchangeRate: getRate(destinationWallet.currency, context),
    exchangeRateBase: context.baseCurrency,
    walletAmountMinor: destinationAmount,
    walletCurrency: destinationWallet.currency,
  };
  return [source, destination];
}

export async function createTransfer(
  userId: string,
  input: TransferInput,
  context: RateContext,
): Promise<[Transaction, Transaction]> {
  return db.transaction('rw', db.transactions, db.wallets, async () => {
    const [sourceWallet, destinationWallet] = await Promise.all([
      getActiveWallet(userId, input.sourceWalletId),
      getActiveWallet(userId, input.destinationWalletId),
    ]);
    const records = buildTransferRecords(userId, input, sourceWallet, destinationWallet, context);
    await db.transactions.bulkAdd(records);
    return records;
  });
}

export async function updateTransfer(
  userId: string,
  transferGroupId: string,
  input: TransferInput,
  context: RateContext,
): Promise<[Transaction, Transaction]> {
  return db.transaction('rw', db.transactions, db.wallets, async () => {
    const existing = await db.transactions
      .where('transferGroupId')
      .equals(transferGroupId)
      .filter((transaction) => transaction.userId === userId && !transaction.deletedAt)
      .toArray();
    if (existing.length === 0) throw new FinanceError('TRANSFER_NOT_FOUND');
    const [sourceWallet, destinationWallet] = await Promise.all([
      getActiveWallet(userId, input.sourceWalletId),
      getActiveWallet(userId, input.destinationWalletId),
    ]);
    const timestamp = now();
    await Promise.all(
      existing.map((transaction) =>
        db.transactions.update(transaction.id, { deletedAt: timestamp, updatedAt: timestamp }),
      ),
    );
    const records = buildTransferRecords(userId, input, sourceWallet, destinationWallet, context);
    await db.transactions.bulkAdd(records);
    return records;
  });
}

export async function deleteTransaction(userId: string, transactionId: string): Promise<string[]> {
  return db.transaction('rw', db.transactions, async () => {
    const transaction = await db.transactions.get(transactionId);
    if (!transaction || transaction.userId !== userId || transaction.deletedAt) {
      throw new FinanceError('TRANSACTION_NOT_FOUND');
    }
    const related =
      transaction.type === 'transfer' && transaction.transferGroupId
        ? await db.transactions
            .where('transferGroupId')
            .equals(transaction.transferGroupId)
            .filter((item) => item.userId === userId && !item.deletedAt)
            .toArray()
        : [transaction];
    const timestamp = now();
    await Promise.all(
      related.map((item) =>
        db.transactions.update(item.id, { deletedAt: timestamp, updatedAt: timestamp }),
      ),
    );
    return related.map((item) => item.id);
  });
}

export async function restoreTransactions(userId: string, transactionIds: string[]): Promise<void> {
  const transactions = await db.transactions.bulkGet(transactionIds);
  const timestamp = now();
  await db.transaction('rw', db.transactions, async () => {
    await Promise.all(
      transactions
        .filter((transaction): transaction is Transaction => transaction?.userId === userId)
        .map((transaction) => {
          const restored = { ...transaction };
          delete restored.deletedAt;
          return db.transactions.put({ ...restored, updatedAt: timestamp });
        }),
    );
  });
}

export async function importPreparedTransactions(
  userId: string,
  records: readonly PreparedTransaction[],
  context: RateContext,
): Promise<number> {
  return db.transaction('rw', db.transactions, db.wallets, db.categories, db.receipts, async () => {
    for (const record of records) {
      if (record.kind === 'transfer') {
        await createTransfer(userId, record.input, context);
      } else {
        await createIncomeExpense(userId, record.input, context);
      }
    }
    return records.length;
  });
}
