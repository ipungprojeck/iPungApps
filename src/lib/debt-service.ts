import { db } from '@/db';
import { getDebtBalance, getDebtPaidMinor, getMaxPaymentMinor } from '@/lib/debt-calculations';
import { convertMoney } from '@/lib/currency';
import { ensureDebtProfitCategory } from '@/lib/defaults';
import { FinanceError } from '@/lib/finance-errors';
import type { RateContext } from '@/lib/transaction-service';
import type {
  CurrencyCode,
  Debt,
  DebtContact,
  DebtDirection,
  DebtPayment,
  Transaction,
  TransactionType,
  Wallet,
} from '@/types';

export interface DebtInput {
  direction: DebtDirection;
  counterpartyName: string;
  phone?: string | undefined;
  contactNotes?: string | undefined;
  productType?: string | undefined;
  description?: string | undefined;
  notes?: string | undefined;
  costPriceMinor?: number | undefined;
  profitCategoryId?: string | undefined;
  originalAmountMinor: number;
  currency: CurrencyCode;
  openedAt: string;
  dueDate?: string | undefined;
  /** Wallet the money left (receivable) or arrived in (payable). Required by the debt form. */
  walletId?: string | undefined;
}

export interface DebtPaymentInput {
  amountMinor: number;
  paidAt: string;
  walletId: string;
  note?: string | undefined;
}

export interface DebtLedgerCandidate {
  debt: Debt;
  payments: DebtPayment[];
}

export interface DebtLedgerBackfillInput {
  walletId: string;
  costPriceMinor?: number | undefined;
}

function now(): string {
  return new Date().toISOString();
}

function toOccurredAt(value: string): string {
  const parsed = value.includes('T') ? new Date(value) : new Date(`${value}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? now() : parsed.toISOString();
}

function assertPositiveAmount(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new FinanceError('INVALID_AMOUNT');
  }
}

function assertValidCost(costPriceMinor: number | undefined): void {
  if (costPriceMinor != null && (!Number.isSafeInteger(costPriceMinor) || costPriceMinor < 0)) {
    throw new FinanceError('INVALID_AMOUNT');
  }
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

async function getWallet(userId: string, walletId: string): Promise<Wallet> {
  const wallet = await db.wallets.get(walletId);
  if (!wallet || wallet.userId !== userId || wallet.deletedAt) {
    throw new FinanceError('WALLET_NOT_FOUND');
  }
  return wallet;
}

async function getActiveWallet(userId: string, walletId: string): Promise<Wallet> {
  const wallet = await getWallet(userId, walletId);
  if (wallet.isArchived) throw new FinanceError('WALLET_ARCHIVED');
  return wallet;
}

async function getDebtRecord(userId: string, debtId: string): Promise<Debt> {
  const debt = await db.debts.get(debtId);
  if (!debt || debt.userId !== userId || debt.deletedAt) {
    throw new FinanceError('DEBT_NOT_FOUND');
  }
  return debt;
}

async function upsertContact(
  userId: string,
  input: Pick<DebtInput, 'counterpartyName' | 'phone' | 'contactNotes'>,
): Promise<DebtContact> {
  const name = input.counterpartyName.trim();
  if (!name) throw new FinanceError('DEBT_NAME_REQUIRED');
  const phone = input.phone?.trim() ?? '';
  const notes = input.contactNotes?.trim() ?? '';
  const timestamp = now();
  const contacts = await db.debtContacts
    .where('userId')
    .equals(userId)
    .filter((contact) => !contact.deletedAt)
    .toArray();
  const existing = contacts.find(
    (contact) => contact.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase(),
  );
  if (existing) {
    // Blank inputs keep the stored details so reuse never erases a saved phone/note.
    const mergedPhone = phone || existing.phone;
    const mergedNotes = notes || existing.notes;
    const updated: DebtContact = {
      ...existing,
      name,
      ...(mergedPhone ? { phone: mergedPhone } : {}),
      ...(mergedNotes ? { notes: mergedNotes } : {}),
      updatedAt: timestamp,
    };
    await db.debtContacts.put(updated);
    return updated;
  }
  const contact: DebtContact = {
    id: crypto.randomUUID(),
    userId,
    name,
    phone,
    notes,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await db.debtContacts.add(contact);
  return contact;
}

async function getPayments(debtId: string): Promise<DebtPayment[]> {
  const payments = await db.debtPayments.where('debtId').equals(debtId).toArray();
  return payments.filter((payment) => !payment.deletedAt);
}

function sortPayments(payments: readonly DebtPayment[]): DebtPayment[] {
  return [...payments].sort(
    (left, right) =>
      left.paidAt.localeCompare(right.paidAt) || left.createdAt.localeCompare(right.createdAt),
  );
}

/** Amount that leaves (receivable) or enters (payable) the wallet when the debt opens. */
export function getDebtOpeningAmountMinor(
  debt: Pick<Debt, 'direction' | 'costPriceMinor' | 'originalAmountMinor'>,
): number {
  if (debt.direction === 'payable') return debt.originalAmountMinor;
  return debt.costPriceMinor ?? debt.originalAmountMinor;
}

function openingType(direction: DebtDirection): TransactionType {
  return direction === 'receivable' ? 'debt_out' : 'debt_in';
}

interface LedgerTransactionInput {
  userId: string;
  debt: Pick<Debt, 'id' | 'currency'>;
  wallet: Wallet;
  type: TransactionType;
  amountMinor: number;
  occurredAt: string;
  context: RateContext;
  paymentId?: string | undefined;
  categoryId?: string | undefined;
  note?: string | undefined;
  id?: string | undefined;
  createdAt?: string | undefined;
}

function buildLedgerTransaction(input: LedgerTransactionInput): Transaction {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 0) {
    throw new FinanceError('INVALID_AMOUNT');
  }
  const timestamp = now();
  return {
    id: input.id ?? crypto.randomUUID(),
    userId: input.userId,
    walletId: input.wallet.id,
    type: input.type,
    amountMinor: input.amountMinor,
    currency: input.debt.currency,
    exchangeRate: getRate(input.debt.currency, input.context),
    exchangeRateBase: input.context.baseCurrency,
    walletAmountMinor: convertAtPosting(
      input.amountMinor,
      input.debt.currency,
      input.wallet.currency,
      input.context,
    ),
    walletCurrency: input.wallet.currency,
    occurredAt: toOccurredAt(input.occurredAt),
    status: 'cleared',
    tags: [],
    debtId: input.debt.id,
    ...(input.paymentId ? { debtPaymentId: input.paymentId } : {}),
    ...(input.categoryId ? { categoryId: input.categoryId } : {}),
    ...(input.note ? { note: input.note } : {}),
    createdAt: input.createdAt ?? timestamp,
    updatedAt: timestamp,
  };
}

async function softDeleteTransaction(
  userId: string,
  transactionId: string | undefined,
): Promise<void> {
  if (!transactionId) return;
  const transaction = await db.transactions.get(transactionId);
  if (!transaction || transaction.userId !== userId || transaction.deletedAt) return;
  const timestamp = now();
  await db.transactions.update(transaction.id, { deletedAt: timestamp, updatedAt: timestamp });
}

async function upsertLeg(
  userId: string,
  existingId: string | undefined,
  factory: (id: string, createdAt: string | undefined) => Transaction,
): Promise<string> {
  const existing = existingId ? await db.transactions.get(existingId) : undefined;
  const reusable = existing?.userId === userId ? existing : undefined;
  const transaction = factory(reusable?.id ?? crypto.randomUUID(), reusable?.createdAt);
  await db.transactions.put(transaction);
  return transaction.id;
}

/**
 * Splits a payment between principal recovery and profit. The final (settling)
 * payment absorbs any rounding remainder so recognized profit always matches the
 * full expected markup.
 */
function getPaymentProfitMinor(
  debt: Debt,
  amountMinor: number,
  priorProfitMinor: number,
  settled: boolean,
): number {
  if (debt.direction !== 'receivable') return 0;
  const expected = getDebtExpectedProfitMinorSafe(debt);
  if (expected === 0 || debt.originalAmountMinor <= 0) return 0;
  const share = settled
    ? expected - priorProfitMinor
    : Math.round((expected * amountMinor) / debt.originalAmountMinor);
  return Math.max(-amountMinor, Math.min(share, amountMinor));
}

function getDebtExpectedProfitMinorSafe(debt: Debt): number {
  return debt.costPriceMinor == null ? 0 : debt.originalAmountMinor - debt.costPriceMinor;
}

function getStoredProfitMinor(debt: Debt, payment: DebtPayment): number {
  if (payment.profitMinor != null) return payment.profitMinor;
  if (debt.direction !== 'receivable' || debt.originalAmountMinor <= 0) return 0;
  return Math.round(
    (getDebtExpectedProfitMinorSafe(debt) * payment.amountMinor) / debt.originalAmountMinor,
  );
}

function getPaidBefore(payments: readonly DebtPayment[]): number {
  return payments.reduce((total, payment) => total + payment.amountMinor, 0);
}

function getProfitBefore(debt: Debt, payments: readonly DebtPayment[]): number {
  return payments.reduce((total, payment) => total + getStoredProfitMinor(debt, payment), 0);
}

interface PaymentLedgerResult {
  transactionId?: string;
  profitTransactionId?: string;
  principalMinor: number;
  profitMinor: number;
}

interface WritePaymentLedgerInput {
  userId: string;
  debt: Debt;
  paymentId: string;
  amountMinor: number;
  profitMinor: number;
  wallet: Wallet;
  occurredAt: string;
  context: RateContext;
  note?: string | undefined;
  transactionId?: string | undefined;
  profitTransactionId?: string | undefined;
  profitCategoryId?: string | undefined;
}

async function writePaymentLedger(input: WritePaymentLedgerInput): Promise<PaymentLedgerResult> {
  const { userId, debt, paymentId, amountMinor, profitMinor, wallet, context } = input;
  const principalMinor = amountMinor - profitMinor;
  const principalType: TransactionType = debt.direction === 'receivable' ? 'debt_in' : 'debt_out';

  let transactionId: string | undefined;
  if (principalMinor > 0) {
    transactionId = await upsertLeg(userId, input.transactionId, (id, createdAt) =>
      buildLedgerTransaction({
        userId,
        debt,
        wallet,
        type: principalType,
        amountMinor: principalMinor,
        occurredAt: input.occurredAt,
        context,
        paymentId,
        ...(input.note ? { note: input.note } : {}),
        id,
        createdAt,
      }),
    );
  } else {
    await softDeleteTransaction(userId, input.transactionId);
  }

  let profitTransactionId: string | undefined;
  const shouldPostProfit = debt.direction === 'receivable' && profitMinor !== 0;
  if (shouldPostProfit) {
    const category =
      profitMinor > 0
        ? input.profitCategoryId
          ? { id: input.profitCategoryId }
          : input.debt.profitCategoryId
            ? { id: input.debt.profitCategoryId }
            : await ensureDebtProfitCategory(userId)
        : undefined;
    profitTransactionId = await upsertLeg(userId, input.profitTransactionId, (id, createdAt) =>
      buildLedgerTransaction({
        userId,
        debt,
        wallet,
        type: profitMinor > 0 ? 'income' : 'expense',
        amountMinor: Math.abs(profitMinor),
        occurredAt: input.occurredAt,
        context,
        paymentId,
        ...(category ? { categoryId: category.id } : {}),
        ...(input.note ? { note: input.note } : {}),
        id,
        createdAt,
      }),
    );
  } else {
    await softDeleteTransaction(userId, input.profitTransactionId);
  }

  return {
    ...(transactionId ? { transactionId } : {}),
    ...(profitTransactionId ? { profitTransactionId } : {}),
    principalMinor,
    profitMinor,
  };
}

function withPaymentLedger(payment: DebtPayment, result: PaymentLedgerResult): DebtPayment {
  const next: DebtPayment = {
    ...payment,
    principalMinor: result.principalMinor,
    profitMinor: result.profitMinor,
    updatedAt: now(),
  };
  if (result.transactionId) next.transactionId = result.transactionId;
  else delete next.transactionId;
  if (result.profitTransactionId) next.profitTransactionId = result.profitTransactionId;
  else delete next.profitTransactionId;
  return next;
}

async function resolvePaymentWallet(
  userId: string,
  debt: Debt,
  payment: Pick<DebtPayment, 'walletId'>,
): Promise<Wallet | undefined> {
  const walletId = payment.walletId ?? debt.walletId;
  if (!walletId) return undefined;
  const wallet = await db.wallets.get(walletId);
  return wallet && wallet.userId === userId && !wallet.deletedAt ? wallet : undefined;
}

/**
 * Recomputes every payment's principal/profit split for a debt and rewrites the
 * linked ledger entries. Used after debt edits and during the one-time backfill.
 */
async function syncPaymentLedger(
  userId: string,
  debt: Debt,
  payments: readonly DebtPayment[],
  context: RateContext,
  profitCategoryId?: string,
): Promise<void> {
  let paidSoFar = 0;
  let profitSoFar = 0;
  for (const payment of sortPayments(payments)) {
    const settled = paidSoFar + payment.amountMinor >= debt.originalAmountMinor;
    const profitMinor = getPaymentProfitMinor(debt, payment.amountMinor, profitSoFar, settled);
    paidSoFar += payment.amountMinor;
    profitSoFar += profitMinor;
    const wallet = await resolvePaymentWallet(userId, debt, payment);
    if (!wallet) continue;
    const result = await writePaymentLedger({
      userId,
      debt,
      paymentId: payment.id,
      amountMinor: payment.amountMinor,
      profitMinor,
      wallet,
      occurredAt: payment.paidAt,
      context,
      ...(payment.note ? { note: payment.note } : {}),
      ...(payment.transactionId ? { transactionId: payment.transactionId } : {}),
      ...(payment.profitTransactionId ? { profitTransactionId: payment.profitTransactionId } : {}),
      ...(profitCategoryId ? { profitCategoryId } : {}),
    });
    await db.debtPayments.put(withPaymentLedger(payment, result));
  }
}

async function applyPaymentTotals(
  debt: Debt,
  payments: readonly DebtPayment[],
  walletId?: string,
): Promise<Debt> {
  const { outstandingMinor } = getDebtBalance(debt, payments);
  const timestamp = now();
  const status = outstandingMinor <= 0 ? 'settled' : 'active';
  const updated: Debt = {
    ...debt,
    outstandingAmountMinor: outstandingMinor,
    status,
    updatedAt: timestamp,
    ...(walletId ? { walletId } : {}),
  };
  if (status === 'settled') updated.settledAt = timestamp;
  else delete updated.settledAt;
  await db.debts.put(updated);
  return updated;
}

export async function createDebt(
  userId: string,
  input: DebtInput,
  context: RateContext,
): Promise<Debt> {
  assertPositiveAmount(input.originalAmountMinor);
  assertValidCost(input.costPriceMinor);
  return db.transaction('rw', db.debts, db.debtContacts, db.transactions, db.wallets, async () => {
    const contact = await upsertContact(userId, input);
    const wallet = input.walletId ? await getActiveWallet(userId, input.walletId) : undefined;
    const timestamp = now();
    const debt: Debt = {
      id: crypto.randomUUID(),
      userId,
      contactId: contact.id,
      direction: input.direction,
      counterpartyName: contact.name,
      originalAmountMinor: input.originalAmountMinor,
      outstandingAmountMinor: input.originalAmountMinor,
      currency: input.currency,
      openedAt: toOccurredAt(input.openedAt),
      status: 'active',
      createdAt: timestamp,
      updatedAt: timestamp,
      ...(contact.phone ? { phone: contact.phone } : {}),
      ...(input.productType?.trim() ? { productType: input.productType.trim() } : {}),
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
      ...(input.costPriceMinor != null ? { costPriceMinor: input.costPriceMinor } : {}),
      ...(input.profitCategoryId ? { profitCategoryId: input.profitCategoryId } : {}),
      ...(input.dueDate ? { dueDate: input.dueDate } : {}),
    };
    if (wallet) {
      const opening = buildLedgerTransaction({
        userId,
        debt,
        wallet,
        type: openingType(debt.direction),
        amountMinor: getDebtOpeningAmountMinor(debt),
        occurredAt: debt.openedAt,
        context,
      });
      await db.transactions.add(opening);
      debt.openingTransactionId = opening.id;
      debt.walletId = wallet.id;
    }
    await db.debts.add(debt);
    return debt;
  });
}

export async function updateDebt(
  userId: string,
  debtId: string,
  input: DebtInput,
  context: RateContext,
): Promise<Debt> {
  assertPositiveAmount(input.originalAmountMinor);
  assertValidCost(input.costPriceMinor);
  // Resolve the profit category before opening the transaction so the ledger
  // rewrite does not need write access to the categories table.
  const profitCategory = await ensureDebtProfitCategory(userId);
  return db.transaction(
    'rw',
    db.debts,
    db.debtContacts,
    db.debtPayments,
    db.transactions,
    db.wallets,
    async () => {
      const existing = await getDebtRecord(userId, debtId);
      const payments = await getPayments(debtId);
      const paidMinor = getDebtPaidMinor(payments);
      if (paidMinor > 0 && input.currency !== existing.currency) {
        throw new FinanceError('DEBT_CURRENCY_LOCKED');
      }
      if (paidMinor > 0 && input.direction !== existing.direction) {
        throw new FinanceError('DEBT_DIRECTION_LOCKED');
      }
      if (input.originalAmountMinor < paidMinor) {
        throw new FinanceError('DEBT_AMOUNT_BELOW_PAID');
      }
      const walletId = input.walletId ?? existing.walletId;
      const wallet = walletId ? await getWallet(userId, walletId) : undefined;
      const contact = await upsertContact(userId, input);
      const timestamp = now();
      const base: Debt = { ...existing };
      delete base.settledAt;
      delete base.costPriceMinor;
      const updated: Debt = {
        ...base,
        contactId: contact.id,
        direction: input.direction,
        counterpartyName: contact.name,
        originalAmountMinor: input.originalAmountMinor,
        outstandingAmountMinor: input.originalAmountMinor - paidMinor,
        currency: input.currency,
        openedAt: toOccurredAt(input.openedAt),
        updatedAt: timestamp,
        ...(contact.phone ? { phone: contact.phone } : {}),
        ...(input.productType?.trim() ? { productType: input.productType.trim() } : {}),
        ...(input.description?.trim() ? { description: input.description.trim() } : {}),
        ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
        ...(input.direction === 'receivable' && input.costPriceMinor != null
          ? { costPriceMinor: input.costPriceMinor }
          : {}),
        ...((input.profitCategoryId ?? existing.profitCategoryId)
          ? { profitCategoryId: input.profitCategoryId ?? existing.profitCategoryId }
          : {}),
        ...(input.dueDate ? { dueDate: input.dueDate } : {}),
        ...(wallet ? { walletId: wallet.id } : {}),
      };
      if (updated.outstandingAmountMinor <= 0) {
        updated.status = 'settled';
        updated.settledAt = timestamp;
      } else {
        updated.status = 'active';
      }

      if (wallet) {
        const opening = buildLedgerTransaction({
          userId,
          debt: updated,
          wallet,
          type: openingType(updated.direction),
          amountMinor: getDebtOpeningAmountMinor(updated),
          occurredAt: updated.openedAt,
          context,
          ...(existing.openingTransactionId ? { id: existing.openingTransactionId } : {}),
        });
        const previous = existing.openingTransactionId
          ? await db.transactions.get(existing.openingTransactionId)
          : undefined;
        const reusable = previous?.userId === userId ? previous : undefined;
        const transaction = reusable ? { ...opening, createdAt: reusable.createdAt } : opening;
        await db.transactions.put(transaction);
        updated.openingTransactionId = transaction.id;
      }

      await db.debts.put(updated);
      await syncPaymentLedger(userId, updated, payments, context, profitCategory.id);
      return updated;
    },
  );
}

export async function deleteDebt(userId: string, debtId: string): Promise<void> {
  await db.transaction('rw', db.debts, db.debtPayments, db.transactions, async () => {
    const debt = await getDebtRecord(userId, debtId);
    const timestamp = now();
    const payments = await getPayments(debt.id);
    for (const payment of payments) {
      await db.debtPayments.update(payment.id, { deletedAt: timestamp, updatedAt: timestamp });
      if (payment.transactionId) {
        const transaction = await db.transactions.get(payment.transactionId);
        if (transaction?.userId === userId && !transaction.deletedAt) {
          await db.transactions.update(transaction.id, {
            deletedAt: timestamp,
            updatedAt: timestamp,
          });
        }
      }
      if (payment.profitTransactionId) {
        const transaction = await db.transactions.get(payment.profitTransactionId);
        if (transaction?.userId === userId && !transaction.deletedAt) {
          await db.transactions.update(transaction.id, {
            deletedAt: timestamp,
            updatedAt: timestamp,
          });
        }
      }
    }
    if (debt.openingTransactionId) {
      const opening = await db.transactions.get(debt.openingTransactionId);
      if (opening?.userId === userId && !opening.deletedAt) {
        await db.transactions.update(opening.id, { deletedAt: timestamp, updatedAt: timestamp });
      }
    }
    await db.debts.update(debt.id, { deletedAt: timestamp, updatedAt: timestamp });
  });
}

export async function createDebtPayment(
  userId: string,
  debtId: string,
  input: DebtPaymentInput,
  context: RateContext,
): Promise<DebtPayment> {
  assertPositiveAmount(input.amountMinor);
  return db.transaction(
    'rw',
    db.debts,
    db.debtPayments,
    db.transactions,
    db.wallets,
    db.categories,
    async () => {
      const debt = await getDebtRecord(userId, debtId);
      const wallet = await getActiveWallet(userId, input.walletId);
      const payments = await getPayments(debt.id);
      const maxPayment = getMaxPaymentMinor(debt, payments);
      if (input.amountMinor > maxPayment) throw new FinanceError('DEBT_PAYMENT_OVERPAY');

      const paidBefore = getPaidBefore(payments);
      const profitBefore = getProfitBefore(debt, payments);
      const settled = paidBefore + input.amountMinor >= debt.originalAmountMinor;
      const profitMinor = getPaymentProfitMinor(debt, input.amountMinor, profitBefore, settled);
      const paymentId = crypto.randomUUID();
      const occurredAt = toOccurredAt(input.paidAt);
      const result = await writePaymentLedger({
        userId,
        debt,
        paymentId,
        amountMinor: input.amountMinor,
        profitMinor,
        wallet,
        occurredAt,
        context,
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      });

      const timestamp = now();
      const payment: DebtPayment = {
        id: paymentId,
        debtId: debt.id,
        userId,
        amountMinor: input.amountMinor,
        paidAt: occurredAt,
        walletId: wallet.id,
        principalMinor: result.principalMinor,
        profitMinor: result.profitMinor,
        ...(result.transactionId ? { transactionId: result.transactionId } : {}),
        ...(result.profitTransactionId ? { profitTransactionId: result.profitTransactionId } : {}),
        createdAt: timestamp,
        updatedAt: timestamp,
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      };
      await db.debtPayments.add(payment);
      await applyPaymentTotals(debt, [...payments, payment], wallet.id);
      return payment;
    },
  );
}

export async function updateDebtPayment(
  userId: string,
  paymentId: string,
  input: DebtPaymentInput,
  context: RateContext,
): Promise<DebtPayment> {
  assertPositiveAmount(input.amountMinor);
  return db.transaction(
    'rw',
    db.debts,
    db.debtPayments,
    db.transactions,
    db.wallets,
    db.categories,
    async () => {
      const payment = await db.debtPayments.get(paymentId);
      if (!payment || payment.userId !== userId || payment.deletedAt) {
        throw new FinanceError('DEBT_PAYMENT_NOT_FOUND');
      }
      const debt = await getDebtRecord(userId, payment.debtId);
      const wallet = await getActiveWallet(userId, input.walletId);
      const payments = await getPayments(debt.id);
      const maxPayment = getMaxPaymentMinor(debt, payments, payment.id);
      if (input.amountMinor > maxPayment) throw new FinanceError('DEBT_PAYMENT_OVERPAY');

      const others = payments.filter((item) => item.id !== payment.id);
      const paidBefore = getPaidBefore(others);
      const profitBefore = getProfitBefore(debt, others);
      const settled = paidBefore + input.amountMinor >= debt.originalAmountMinor;
      const profitMinor = getPaymentProfitMinor(debt, input.amountMinor, profitBefore, settled);
      const occurredAt = toOccurredAt(input.paidAt);
      const result = await writePaymentLedger({
        userId,
        debt,
        paymentId: payment.id,
        amountMinor: input.amountMinor,
        profitMinor,
        wallet,
        occurredAt,
        context,
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
        ...(payment.transactionId ? { transactionId: payment.transactionId } : {}),
        ...(payment.profitTransactionId
          ? { profitTransactionId: payment.profitTransactionId }
          : {}),
      });

      const timestamp = now();
      const updatedPayment: DebtPayment = {
        ...payment,
        amountMinor: input.amountMinor,
        paidAt: occurredAt,
        walletId: wallet.id,
        principalMinor: result.principalMinor,
        profitMinor: result.profitMinor,
        updatedAt: timestamp,
        ...(result.transactionId ? { transactionId: result.transactionId } : {}),
        ...(result.profitTransactionId ? { profitTransactionId: result.profitTransactionId } : {}),
      };
      if (!result.transactionId) delete updatedPayment.transactionId;
      if (!result.profitTransactionId) delete updatedPayment.profitTransactionId;
      if (input.note?.trim()) updatedPayment.note = input.note.trim();
      else delete updatedPayment.note;

      await db.debtPayments.put(updatedPayment);
      const remaining = payments.map((item) => (item.id === payment.id ? updatedPayment : item));
      await applyPaymentTotals(debt, remaining, wallet.id);
      return updatedPayment;
    },
  );
}

export async function deleteDebtPayment(userId: string, paymentId: string): Promise<void> {
  await db.transaction('rw', db.debts, db.debtPayments, db.transactions, async () => {
    const payment = await db.debtPayments.get(paymentId);
    if (!payment || payment.userId !== userId || payment.deletedAt) {
      throw new FinanceError('DEBT_PAYMENT_NOT_FOUND');
    }
    const debt = await getDebtRecord(userId, payment.debtId);
    const timestamp = now();
    await db.debtPayments.update(payment.id, { deletedAt: timestamp, updatedAt: timestamp });
    for (const transactionId of [payment.transactionId, payment.profitTransactionId]) {
      if (!transactionId) continue;
      const transaction = await db.transactions.get(transactionId);
      if (transaction?.userId === userId && !transaction.deletedAt) {
        await db.transactions.update(transaction.id, {
          deletedAt: timestamp,
          updatedAt: timestamp,
        });
      }
    }
    const remaining = (await getPayments(debt.id)).filter((item) => item.id !== payment.id);
    await applyPaymentTotals(debt, remaining);
  });
}

/** Debts created before the ledger upgrade that still need a user-confirmed opening entry. */
export async function getDebtLedgerCandidates(userId: string): Promise<DebtLedgerCandidate[]> {
  const [debts, payments, sales] = await Promise.all([
    db.debts
      .where('userId')
      .equals(userId)
      .filter((debt) => !debt.deletedAt && !debt.openingTransactionId)
      .toArray(),
    db.debtPayments
      .where('userId')
      .equals(userId)
      .filter((payment) => !payment.deletedAt)
      .toArray(),
    db.businessSales.where('userId').equals(userId).toArray(),
  ]);
  // Business receivables never post an opening wallet entry: the inventory cost is
  // not a tracked wallet outflow, so asking for a wallet there would corrupt balances.
  const businessDebtIds = new Set(
    sales.filter((sale) => !sale.deletedAt && sale.debtId).map((sale) => sale.debtId as string),
  );
  return debts
    .filter((debt) => !businessDebtIds.has(debt.id))
    .map((debt) => ({
      debt,
      payments: payments.filter((payment) => payment.debtId === debt.id),
    }));
}

/**
 * Creates the missing wallet ledger for a legacy debt using the wallet and cost
 * price confirmed by the user, and re-splits its existing payments.
 */
export async function backfillDebtLedger(
  userId: string,
  debtId: string,
  input: DebtLedgerBackfillInput,
  context: RateContext,
): Promise<Debt> {
  assertValidCost(input.costPriceMinor);
  return db.transaction(
    'rw',
    db.debts,
    db.debtPayments,
    db.transactions,
    db.wallets,
    db.categories,
    async () => {
      const debt = await getDebtRecord(userId, debtId);
      const wallet = await getActiveWallet(userId, input.walletId);
      if (debt.openingTransactionId) return debt;
      const timestamp = now();
      const updated: Debt = { ...debt, walletId: wallet.id, updatedAt: timestamp };
      delete updated.costPriceMinor;
      if (updated.direction === 'receivable' && input.costPriceMinor != null) {
        updated.costPriceMinor = input.costPriceMinor;
      }
      const opening = buildLedgerTransaction({
        userId,
        debt: updated,
        wallet,
        type: openingType(updated.direction),
        amountMinor: getDebtOpeningAmountMinor(updated),
        occurredAt: updated.openedAt,
        context,
      });
      await db.transactions.add(opening);
      updated.openingTransactionId = opening.id;
      await db.debts.put(updated);
      const payments = await getPayments(updated.id);
      await syncPaymentLedger(userId, updated, payments, context);
      return updated;
    },
  );
}
