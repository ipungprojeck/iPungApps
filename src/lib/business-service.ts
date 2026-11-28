import { db } from '@/db';
import {
  dateKeyToDayIndex,
  getAdjustmentsTotalMinor,
  isSellableStatus,
} from '@/lib/business-calculations';
import { convertMoney } from '@/lib/currency';
import { createDebt, deleteDebt, updateDebt, type DebtInput } from '@/lib/debt-service';
import { FinanceError } from '@/lib/finance-errors';
import type { RateContext } from '@/lib/transaction-service';
import { deleteCredential } from '@/lib/vault-service';
import type {
  BusinessAdjustment,
  BusinessAdjustmentKind,
  BusinessItem,
  BusinessItemStatus,
  BusinessSale,
  CurrencyCode,
  DebtPayment,
  SalePaymentStatus,
  Transaction,
  Wallet,
} from '@/types';

export interface BusinessItemInput {
  name: string;
  platform?: string | undefined;
  supplier?: string | undefined;
  buyPriceMinor: number;
  plannedSellPriceMinor: number;
  currency: CurrencyCode;
  buyDate: string;
  status: BusinessItemStatus;
  notes?: string | undefined;
  expiryDate?: string | undefined;
  warrantyDays?: number | undefined;
}

export interface BusinessSaleInput {
  buyerName: string;
  buyerContact?: string | undefined;
  salePriceMinor: number;
  soldAt: string;
  paymentStatus: SalePaymentStatus;
  paidAmountMinor?: number | undefined;
  walletId?: string | undefined;
  warrantyEndDate?: string | undefined;
  note?: string | undefined;
}

export interface BusinessAdjustmentInput {
  kind: BusinessAdjustmentKind;
  amountMinor: number;
  occurredAt: string;
  note?: string | undefined;
}

function now(): string {
  return new Date().toISOString();
}

function toOccurredAt(value: string): string {
  const parsed = value.includes('T') ? new Date(value) : new Date(`${value}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? now() : parsed.toISOString();
}

function assertDateKey(value: string): void {
  if (dateKeyToDayIndex(value) == null) throw new FinanceError('BUSINESS_INVALID_DATE');
}

function assertNonNegativeMinor(amount: number): void {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new FinanceError('INVALID_AMOUNT');
}

function assertPositiveMinor(amount: number): void {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new FinanceError('INVALID_AMOUNT');
}

function getRate(currency: CurrencyCode, context: RateContext): number {
  if (currency === context.baseCurrency) return 1;
  const rate = context.rates[currency];
  if (!rate || !Number.isFinite(rate) || rate <= 0) throw new FinanceError('MISSING_RATE');
  return rate;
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
  if (!wallet || wallet.userId !== userId || wallet.deletedAt) {
    throw new FinanceError('WALLET_NOT_FOUND');
  }
  if (wallet.isArchived) throw new FinanceError('WALLET_ARCHIVED');
  return wallet;
}

async function getItemRecord(userId: string, itemId: string): Promise<BusinessItem> {
  const item = await db.businessItems.get(itemId);
  if (!item || item.userId !== userId || item.deletedAt) {
    throw new FinanceError('BUSINESS_ITEM_NOT_FOUND');
  }
  return item;
}

async function getSaleRecord(userId: string, saleId: string): Promise<BusinessSale> {
  const sale = await db.businessSales.get(saleId);
  if (!sale || sale.userId !== userId || sale.deletedAt) {
    throw new FinanceError('BUSINESS_SALE_NOT_FOUND');
  }
  return sale;
}

async function getActiveSaleForItem(
  userId: string,
  itemId: string,
): Promise<BusinessSale | undefined> {
  const sales = await db.businessSales
    .where('userId')
    .equals(userId)
    .filter((sale) => !sale.deletedAt && sale.businessItemId === itemId)
    .toArray();
  return sales[0];
}

async function getDebtPayments(debtId: string): Promise<DebtPayment[]> {
  const payments = await db.debtPayments.where('debtId').equals(debtId).toArray();
  return payments.filter((payment) => !payment.deletedAt);
}

function assertItemInput(input: BusinessItemInput): void {
  if (input.name.trim() === '') throw new FinanceError('BUSINESS_NAME_REQUIRED');
  assertNonNegativeMinor(input.buyPriceMinor);
  assertNonNegativeMinor(input.plannedSellPriceMinor);
  assertDateKey(input.buyDate);
  if (input.expiryDate) assertDateKey(input.expiryDate);
  if (
    input.warrantyDays != null &&
    (!Number.isSafeInteger(input.warrantyDays) ||
      input.warrantyDays < 0 ||
      input.warrantyDays > 3650)
  ) {
    throw new FinanceError('BUSINESS_INVALID_WARRANTY');
  }
}

function resolvePaidMinor(salePriceMinor: number, input: BusinessSaleInput): number {
  const paid =
    input.paymentStatus === 'paid'
      ? salePriceMinor
      : input.paymentStatus === 'pending'
        ? 0
        : (input.paidAmountMinor ?? 0);
  if (paid > salePriceMinor) throw new FinanceError('BUSINESS_SALE_PAID_OVERPAY');
  if (input.paymentStatus === 'partial' && paid <= 0) throw new FinanceError('INVALID_AMOUNT');
  return paid;
}

function resolvePaymentStatus(salePriceMinor: number, paidMinor: number): SalePaymentStatus {
  if (paidMinor >= salePriceMinor && salePriceMinor > 0) return 'paid';
  if (paidMinor <= 0) return 'pending';
  return 'partial';
}

function receivableInput(
  item: BusinessItem,
  input: Pick<BusinessSaleInput, 'buyerName' | 'buyerContact' | 'soldAt'>,
  amountMinor: number,
  costMinor: number,
): DebtInput {
  const description = item.platform ? `${item.name} · ${item.platform}` : item.name;
  return {
    direction: 'receivable',
    counterpartyName: input.buyerName.trim(),
    phone: input.buyerContact?.trim(),
    productType: item.name,
    description,
    costPriceMinor: costMinor,
    originalAmountMinor: amountMinor,
    currency: item.currency,
    openedAt: toOccurredAt(input.soldAt),
  };
}

// Only the unpaid part of the price belongs to the receivable, so its cost basis
// must be the matching share of the item cost; otherwise a partially paid sale
// yields a negative expected markup.
function proratedCostMinor(
  itemCostMinor: number,
  remainingMinor: number,
  salePriceMinor: number,
): number {
  if (remainingMinor >= salePriceMinor) return itemCostMinor;
  return Math.round((itemCostMinor * remainingMinor) / salePriceMinor);
}

function buildSaleTransaction(
  userId: string,
  item: BusinessItem,
  saleId: string,
  amountMinor: number,
  soldAt: string,
  wallet: Wallet,
  context: RateContext,
  note: string | undefined,
  id: string = crypto.randomUUID(),
  createdAt: string = now(),
): Transaction {
  const timestamp = now();
  return {
    id,
    userId,
    walletId: wallet.id,
    type: 'income',
    amountMinor,
    currency: item.currency,
    exchangeRate: getRate(item.currency, context),
    exchangeRateBase: context.baseCurrency,
    walletAmountMinor: convertAtPosting(amountMinor, item.currency, wallet.currency, context),
    walletCurrency: wallet.currency,
    occurredAt: toOccurredAt(soldAt),
    status: 'cleared',
    tags: [],
    businessSaleId: saleId,
    ...(note?.trim() ? { note: note.trim() } : {}),
    createdAt,
    updatedAt: timestamp,
  };
}

export async function createBusinessItem(
  userId: string,
  input: BusinessItemInput,
): Promise<BusinessItem> {
  assertItemInput(input);
  const timestamp = now();
  const item: BusinessItem = {
    id: crypto.randomUUID(),
    userId,
    name: input.name.trim(),
    platform: input.platform?.trim() ?? '',
    buyPriceMinor: input.buyPriceMinor,
    plannedSellPriceMinor: input.plannedSellPriceMinor,
    currency: input.currency,
    buyDate: input.buyDate,
    status: input.status,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...(input.supplier?.trim() ? { supplier: input.supplier.trim() } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    ...(input.expiryDate ? { expiryDate: input.expiryDate } : {}),
    ...(input.warrantyDays != null ? { warrantyDays: input.warrantyDays } : {}),
  };
  await db.businessItems.add(item);
  return item;
}

export async function updateBusinessItem(
  userId: string,
  itemId: string,
  input: BusinessItemInput,
): Promise<BusinessItem> {
  assertItemInput(input);
  return db.transaction('rw', db.businessItems, db.businessSales, async () => {
    const existing = await getItemRecord(userId, itemId);
    const sale = await getActiveSaleForItem(userId, itemId);
    if (sale && input.currency !== existing.currency) {
      throw new FinanceError('BUSINESS_CURRENCY_LOCKED');
    }
    if (sale && input.status !== 'sold' && input.status !== 'refunded') {
      throw new FinanceError('BUSINESS_STATUS_LOCKED');
    }
    if (!sale && input.status === 'sold') {
      throw new FinanceError('BUSINESS_STATUS_LOCKED');
    }
    const timestamp = now();
    const updated: BusinessItem = {
      ...existing,
      name: input.name.trim(),
      platform: input.platform?.trim() ?? '',
      buyPriceMinor: input.buyPriceMinor,
      plannedSellPriceMinor: input.plannedSellPriceMinor,
      currency: input.currency,
      buyDate: input.buyDate,
      status: input.status,
      updatedAt: timestamp,
    };
    if (input.supplier?.trim()) updated.supplier = input.supplier.trim();
    else delete updated.supplier;
    if (input.notes?.trim()) updated.notes = input.notes.trim();
    else delete updated.notes;
    if (input.expiryDate) updated.expiryDate = input.expiryDate;
    else delete updated.expiryDate;
    if (input.warrantyDays != null) updated.warrantyDays = input.warrantyDays;
    else delete updated.warrantyDays;
    await db.businessItems.put(updated);
    return updated;
  });
}

export async function duplicateBusinessItem(userId: string, itemId: string): Promise<BusinessItem> {
  const source = await getItemRecord(userId, itemId);
  const timestamp = now();
  const copy: BusinessItem = {
    ...source,
    id: crypto.randomUUID(),
    status: 'in_stock',
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  delete copy.deletedAt;
  await db.businessItems.add(copy);
  return copy;
}

export async function deleteBusinessItem(userId: string, itemId: string): Promise<void> {
  await db.transaction('rw', db.businessItems, db.businessSales, async () => {
    await getItemRecord(userId, itemId);
    const sale = await getActiveSaleForItem(userId, itemId);
    if (sale) throw new FinanceError('BUSINESS_ITEM_HAS_SALE');
    const timestamp = now();
    await db.businessItems.update(itemId, { deletedAt: timestamp, updatedAt: timestamp });
  });
  await deleteCredential(userId, itemId);
}

export async function createBusinessSale(
  userId: string,
  itemId: string,
  input: BusinessSaleInput,
  context: RateContext,
): Promise<BusinessSale> {
  if (input.buyerName.trim() === '') throw new FinanceError('BUSINESS_BUYER_REQUIRED');
  assertPositiveMinor(input.salePriceMinor);
  if (input.warrantyEndDate) assertDateKey(input.warrantyEndDate);
  if (!input.soldAt) throw new FinanceError('BUSINESS_INVALID_DATE');
  return db.transaction(
    'rw',
    [
      db.businessItems,
      db.businessSales,
      db.transactions,
      db.wallets,
      db.debts,
      db.debtContacts,
      db.debtPayments,
      db.categories,
    ],
    async () => {
      const item = await getItemRecord(userId, itemId);
      if (item.status === 'sold') throw new FinanceError('BUSINESS_ITEM_ALREADY_SOLD');
      if (!isSellableStatus(item.status)) throw new FinanceError('BUSINESS_ITEM_NOT_SELLABLE');
      const paidMinor = resolvePaidMinor(input.salePriceMinor, input);
      const paymentStatus = resolvePaymentStatus(input.salePriceMinor, paidMinor);
      const saleId = crypto.randomUUID();
      const timestamp = now();
      let transactionId: string | undefined;
      let debtId: string | undefined;

      if (paidMinor > 0) {
        if (!input.walletId) throw new FinanceError('WALLET_NOT_FOUND');
        const wallet = await getActiveWallet(userId, input.walletId);
        const transaction = buildSaleTransaction(
          userId,
          item,
          saleId,
          paidMinor,
          input.soldAt,
          wallet,
          context,
          input.note,
        );
        await db.transactions.add(transaction);
        transactionId = transaction.id;
      }

      const remainingMinor = input.salePriceMinor - paidMinor;
      if (remainingMinor > 0) {
        const debt = await createDebt(
          userId,
          receivableInput(
            item,
            input,
            remainingMinor,
            proratedCostMinor(item.buyPriceMinor, remainingMinor, input.salePriceMinor),
          ),
          context,
        );
        debtId = debt.id;
      }

      const sale: BusinessSale = {
        id: saleId,
        userId,
        businessItemId: item.id,
        buyerName: input.buyerName.trim(),
        salePriceMinor: input.salePriceMinor,
        costMinor: item.buyPriceMinor,
        currency: item.currency,
        soldAt: toOccurredAt(input.soldAt),
        paymentStatus,
        paidAmountMinor: paidMinor,
        createdAt: timestamp,
        updatedAt: timestamp,
        ...(input.buyerContact?.trim() ? { buyerContact: input.buyerContact.trim() } : {}),
        ...(input.walletId && paidMinor > 0 ? { walletId: input.walletId } : {}),
        ...(transactionId ? { transactionId } : {}),
        ...(debtId ? { debtId } : {}),
        ...(input.warrantyEndDate ? { warrantyEndDate: input.warrantyEndDate } : {}),
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      };
      await db.businessSales.add(sale);
      await db.businessItems.update(item.id, { status: 'sold', updatedAt: timestamp });
      return sale;
    },
  );
}

export async function updateBusinessSale(
  userId: string,
  saleId: string,
  input: BusinessSaleInput,
  context: RateContext,
): Promise<BusinessSale> {
  if (input.buyerName.trim() === '') throw new FinanceError('BUSINESS_BUYER_REQUIRED');
  assertPositiveMinor(input.salePriceMinor);
  if (input.warrantyEndDate) assertDateKey(input.warrantyEndDate);
  if (!input.soldAt) throw new FinanceError('BUSINESS_INVALID_DATE');
  return db.transaction(
    'rw',
    [
      db.businessItems,
      db.businessSales,
      db.transactions,
      db.wallets,
      db.debts,
      db.debtContacts,
      db.debtPayments,
      db.categories,
    ],
    async () => {
      const sale = await getSaleRecord(userId, saleId);
      const item = await getItemRecord(userId, sale.businessItemId);
      const paidMinor = resolvePaidMinor(input.salePriceMinor, input);
      const paymentStatus = resolvePaymentStatus(input.salePriceMinor, paidMinor);
      const timestamp = now();

      const linkedDebt = sale.debtId != null ? await db.debts.get(sale.debtId) : undefined;
      const debt = linkedDebt?.userId === userId && !linkedDebt.deletedAt ? linkedDebt : undefined;
      const debtPayments = debt ? await getDebtPayments(debt.id) : [];
      const debtPaidMinor = debtPayments.reduce((total, payment) => total + payment.amountMinor, 0);
      const targetRemainingMinor = input.salePriceMinor - paidMinor;
      if (debtPaidMinor > 0 && targetRemainingMinor < debtPaidMinor) {
        throw new FinanceError('BUSINESS_SALE_DEBT_PAID_CONFLICT');
      }

      let transactionId = sale.transactionId;
      if (paidMinor > 0) {
        if (!input.walletId) throw new FinanceError('WALLET_NOT_FOUND');
        const wallet = await getActiveWallet(userId, input.walletId);
        const existingTransaction = transactionId
          ? await db.transactions.get(transactionId)
          : undefined;
        const reusable =
          existingTransaction?.userId === userId && !existingTransaction.deletedAt
            ? existingTransaction
            : undefined;
        const transaction = buildSaleTransaction(
          userId,
          item,
          sale.id,
          paidMinor,
          input.soldAt,
          wallet,
          context,
          input.note,
          reusable?.id,
          reusable?.createdAt,
        );
        await db.transactions.put(transaction);
        transactionId = transaction.id;
      } else if (transactionId) {
        const existingTransaction = await db.transactions.get(transactionId);
        if (existingTransaction?.userId === userId && !existingTransaction.deletedAt) {
          await db.transactions.update(existingTransaction.id, {
            deletedAt: timestamp,
            updatedAt: timestamp,
          });
        }
        transactionId = undefined;
      }

      let debtId = debt?.id;
      if (targetRemainingMinor > 0) {
        const debtInput = receivableInput(
          { ...item, currency: sale.currency },
          input,
          targetRemainingMinor,
          proratedCostMinor(item.buyPriceMinor, targetRemainingMinor, input.salePriceMinor),
        );
        if (debt) await updateDebt(userId, debt.id, debtInput, context);
        else {
          const created = await createDebt(userId, debtInput, context);
          debtId = created.id;
        }
      } else if (debt) {
        await deleteDebt(userId, debt.id);
        debtId = undefined;
      }

      const updated: BusinessSale = {
        ...sale,
        buyerName: input.buyerName.trim(),
        salePriceMinor: input.salePriceMinor,
        soldAt: toOccurredAt(input.soldAt),
        paymentStatus,
        paidAmountMinor: paidMinor,
        updatedAt: timestamp,
      };
      if (input.buyerContact?.trim()) updated.buyerContact = input.buyerContact.trim();
      else delete updated.buyerContact;
      if (input.walletId && paidMinor > 0) updated.walletId = input.walletId;
      else delete updated.walletId;
      if (transactionId) updated.transactionId = transactionId;
      else delete updated.transactionId;
      if (debtId) updated.debtId = debtId;
      else delete updated.debtId;
      if (input.warrantyEndDate) updated.warrantyEndDate = input.warrantyEndDate;
      else delete updated.warrantyEndDate;
      if (input.note?.trim()) updated.note = input.note.trim();
      else delete updated.note;
      await db.businessSales.put(updated);
      return updated;
    },
  );
}

export async function deleteBusinessSale(userId: string, saleId: string): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.businessItems,
      db.businessSales,
      db.businessAdjustments,
      db.transactions,
      db.debts,
      db.debtContacts,
      db.debtPayments,
    ],
    async () => {
      const sale = await getSaleRecord(userId, saleId);
      const item = await db.businessItems.get(sale.businessItemId);
      const timestamp = now();

      const adjustments = await db.businessAdjustments.where('saleId').equals(sale.id).toArray();
      for (const adjustment of adjustments) {
        if (adjustment.deletedAt) continue;
        await db.businessAdjustments.update(adjustment.id, {
          deletedAt: timestamp,
          updatedAt: timestamp,
        });
      }

      if (sale.debtId) {
        const debt = await db.debts.get(sale.debtId);
        if (debt?.userId === userId && !debt.deletedAt) await deleteDebt(userId, debt.id);
      }
      if (sale.transactionId) {
        const transaction = await db.transactions.get(sale.transactionId);
        if (transaction?.userId === userId && !transaction.deletedAt) {
          await db.transactions.update(transaction.id, {
            deletedAt: timestamp,
            updatedAt: timestamp,
          });
        }
      }
      await db.businessSales.update(sale.id, { deletedAt: timestamp, updatedAt: timestamp });
      if (
        item?.userId === userId &&
        !item.deletedAt &&
        (item.status === 'sold' || item.status === 'refunded')
      ) {
        await db.businessItems.update(item.id, {
          status: 'in_stock',
          updatedAt: timestamp,
        });
      }
    },
  );
}

export async function addBusinessAdjustment(
  userId: string,
  saleId: string,
  input: BusinessAdjustmentInput,
): Promise<BusinessAdjustment> {
  assertPositiveMinor(input.amountMinor);
  if (!input.occurredAt) throw new FinanceError('BUSINESS_INVALID_DATE');
  return db.transaction(
    'rw',
    db.businessItems,
    db.businessSales,
    db.businessAdjustments,
    async () => {
      const sale = await getSaleRecord(userId, saleId);
      const existing = await db.businessAdjustments
        .where('saleId')
        .equals(sale.id)
        .filter((adjustment) => !adjustment.deletedAt)
        .toArray();
      if (input.kind === 'refund') {
        const refunded = getAdjustmentsTotalMinor(existing, 'refund') + input.amountMinor;
        if (refunded > sale.salePriceMinor) throw new FinanceError('BUSINESS_REFUND_OVERPAY');
      }
      const timestamp = now();
      const adjustment: BusinessAdjustment = {
        id: crypto.randomUUID(),
        userId,
        saleId: sale.id,
        kind: input.kind,
        amountMinor: input.amountMinor,
        occurredAt: toOccurredAt(input.occurredAt),
        createdAt: timestamp,
        updatedAt: timestamp,
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      };
      await db.businessAdjustments.add(adjustment);
      if (input.kind === 'refund') {
        const refunds = getAdjustmentsTotalMinor([...existing, adjustment], 'refund');
        const item = await db.businessItems.get(sale.businessItemId);
        if (item?.userId === userId && !item.deletedAt) {
          await db.businessItems.update(item.id, {
            status: refunds >= sale.salePriceMinor ? 'refunded' : 'sold',
            updatedAt: timestamp,
          });
        }
      }
      return adjustment;
    },
  );
}

export async function deleteBusinessAdjustment(
  userId: string,
  adjustmentId: string,
): Promise<void> {
  await db.transaction(
    'rw',
    db.businessItems,
    db.businessSales,
    db.businessAdjustments,
    async () => {
      const adjustment = await db.businessAdjustments.get(adjustmentId);
      if (!adjustment || adjustment.userId !== userId || adjustment.deletedAt) {
        throw new FinanceError('BUSINESS_ADJUSTMENT_NOT_FOUND');
      }
      const sale = await db.businessSales.get(adjustment.saleId);
      const timestamp = now();
      await db.businessAdjustments.update(adjustment.id, {
        deletedAt: timestamp,
        updatedAt: timestamp,
      });
      if (adjustment.kind === 'refund' && sale && sale.userId === userId && !sale.deletedAt) {
        const remaining = await db.businessAdjustments
          .where('saleId')
          .equals(sale.id)
          .filter((row) => !row.deletedAt)
          .toArray();
        const refunds = getAdjustmentsTotalMinor(remaining, 'refund');
        const item = await db.businessItems.get(sale.businessItemId);
        if (item?.userId === userId && !item.deletedAt) {
          await db.businessItems.update(item.id, {
            status: refunds >= sale.salePriceMinor ? 'refunded' : 'sold',
            updatedAt: timestamp,
          });
        }
      }
    },
  );
}
