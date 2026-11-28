import { db } from '@/db';
import { getDebtBalance, getDebtPaidMinor, getMaxPaymentMinor } from '@/lib/debt-calculations';
import { convertMoney } from '@/lib/currency';
import { FinanceError } from '@/lib/finance-errors';
import type { RateContext } from '@/lib/transaction-service';
import type {
  CurrencyCode,
  Debt,
  DebtContact,
  DebtDirection,
  DebtPayment,
  Transaction,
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
  originalAmountMinor: number;
  currency: CurrencyCode;
  openedAt: string;
  dueDate?: string | undefined;
}

export interface DebtPaymentInput {
  amountMinor: number;
  paidAt: string;
  walletId: string;
  note?: string | undefined;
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
  return payments
    .filter((payment) => !payment.deletedAt)
    .sort((left, right) => left.paidAt.localeCompare(right.paidAt));
}

function buildPaymentTransaction(
  userId: string,
  debt: Debt,
  paymentId: string,
  input: DebtPaymentInput,
  wallet: Wallet,
  context: RateContext,
  id: string = crypto.randomUUID(),
): Transaction {
  assertPositiveAmount(input.amountMinor);
  const timestamp = now();
  const occurredAt = toOccurredAt(input.paidAt);
  return {
    id,
    userId,
    walletId: wallet.id,
    type: debt.direction === 'receivable' ? 'income' : 'expense',
    amountMinor: input.amountMinor,
    currency: debt.currency,
    exchangeRate: getRate(debt.currency, context),
    exchangeRateBase: context.baseCurrency,
    walletAmountMinor: convertAtPosting(input.amountMinor, debt.currency, wallet.currency, context),
    walletCurrency: wallet.currency,
    occurredAt,
    status: 'cleared',
    tags: [],
    debtId: debt.id,
    debtPaymentId: paymentId,
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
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

export async function createDebt(userId: string, input: DebtInput): Promise<Debt> {
  assertPositiveAmount(input.originalAmountMinor);
  if (
    input.costPriceMinor != null &&
    (!Number.isSafeInteger(input.costPriceMinor) || input.costPriceMinor < 0)
  ) {
    throw new FinanceError('INVALID_AMOUNT');
  }
  return db.transaction('rw', db.debts, db.debtContacts, async () => {
    const contact = await upsertContact(userId, input);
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
      ...(input.dueDate ? { dueDate: input.dueDate } : {}),
    };
    await db.debts.add(debt);
    return debt;
  });
}

export async function updateDebt(userId: string, debtId: string, input: DebtInput): Promise<Debt> {
  assertPositiveAmount(input.originalAmountMinor);
  if (
    input.costPriceMinor != null &&
    (!Number.isSafeInteger(input.costPriceMinor) || input.costPriceMinor < 0)
  ) {
    throw new FinanceError('INVALID_AMOUNT');
  }
  return db.transaction(
    'rw',
    db.debts,
    db.debtContacts,
    db.debtPayments,
    db.transactions,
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
      const contact = await upsertContact(userId, input);
      const timestamp = now();
      const base: Debt = { ...existing };
      delete base.settledAt;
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
        ...(input.costPriceMinor != null ? { costPriceMinor: input.costPriceMinor } : {}),
        ...(input.dueDate ? { dueDate: input.dueDate } : {}),
      };
      if (updated.outstandingAmountMinor <= 0) {
        updated.status = 'settled';
        updated.settledAt = timestamp;
      } else {
        updated.status = 'active';
      }
      await db.debts.put(updated);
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
  return db.transaction('rw', db.debts, db.debtPayments, db.transactions, db.wallets, async () => {
    const debt = await getDebtRecord(userId, debtId);
    const wallet = await getActiveWallet(userId, input.walletId);
    const payments = await getPayments(debt.id);
    const maxPayment = getMaxPaymentMinor(debt, payments);
    if (input.amountMinor > maxPayment) throw new FinanceError('DEBT_PAYMENT_OVERPAY');
    const paymentId = crypto.randomUUID();
    const transaction = buildPaymentTransaction(userId, debt, paymentId, input, wallet, context);
    const timestamp = now();
    const payment: DebtPayment = {
      id: paymentId,
      debtId: debt.id,
      userId,
      amountMinor: input.amountMinor,
      paidAt: transaction.occurredAt,
      walletId: wallet.id,
      transactionId: transaction.id,
      createdAt: timestamp,
      updatedAt: timestamp,
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    };
    await db.transactions.add(transaction);
    await db.debtPayments.add(payment);
    await applyPaymentTotals(debt, [...payments, payment], wallet.id);
    return payment;
  });
}

export async function updateDebtPayment(
  userId: string,
  paymentId: string,
  input: DebtPaymentInput,
  context: RateContext,
): Promise<DebtPayment> {
  assertPositiveAmount(input.amountMinor);
  return db.transaction('rw', db.debts, db.debtPayments, db.transactions, db.wallets, async () => {
    const payment = await db.debtPayments.get(paymentId);
    if (!payment || payment.userId !== userId || payment.deletedAt) {
      throw new FinanceError('DEBT_PAYMENT_NOT_FOUND');
    }
    const debt = await getDebtRecord(userId, payment.debtId);
    const wallet = await getActiveWallet(userId, input.walletId);
    const payments = await getPayments(debt.id);
    const maxPayment = getMaxPaymentMinor(debt, payments, payment.id);
    if (input.amountMinor > maxPayment) throw new FinanceError('DEBT_PAYMENT_OVERPAY');

    const timestamp = now();
    const updatedPayment: DebtPayment = {
      ...payment,
      amountMinor: input.amountMinor,
      paidAt: toOccurredAt(input.paidAt),
      walletId: wallet.id,
      updatedAt: timestamp,
    };
    if (input.note?.trim()) updatedPayment.note = input.note.trim();
    else delete updatedPayment.note;

    const linkedTransaction = payment.transactionId
      ? await db.transactions.get(payment.transactionId)
      : undefined;
    const transactionId =
      linkedTransaction?.userId === userId ? linkedTransaction.id : crypto.randomUUID();
    const transaction = buildPaymentTransaction(
      userId,
      debt,
      payment.id,
      { ...input, paidAt: updatedPayment.paidAt },
      wallet,
      context,
      transactionId,
    );
    await db.transactions.put({
      ...transaction,
      ...(linkedTransaction?.userId === userId && linkedTransaction.createdAt
        ? { createdAt: linkedTransaction.createdAt }
        : {}),
    });
    updatedPayment.transactionId = transactionId;

    await db.debtPayments.put(updatedPayment);
    const remaining = payments.map((item) => (item.id === payment.id ? updatedPayment : item));
    await applyPaymentTotals(debt, remaining, wallet.id);
    return updatedPayment;
  });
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
    if (payment.transactionId) {
      const transaction = await db.transactions.get(payment.transactionId);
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
