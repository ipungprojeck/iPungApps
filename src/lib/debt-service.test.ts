import 'fake-indexeddb/auto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { calculateWalletBalanceMinor } from '@/lib/balances';
import {
  backfillDebtLedger,
  createDebt,
  createDebtPayment,
  deleteDebt,
  deleteDebtPayment,
  getDebtLedgerCandidates,
  updateDebt,
  updateDebtPayment,
  type DebtInput,
} from '@/lib/debt-service';
import { getDebtExpectedProfitMinor, getDebtRealizedProfitMinor } from '@/lib/debt-calculations';
import type { RateContext } from '@/lib/transaction-service';
import { createWallet } from '@/lib/wallet-service';
import type { BusinessSale, Transaction, Wallet } from '@/types';

const userId = 'user-1';
const context: RateContext = { baseCurrency: 'IDR', rates: { IDR: 1, USD: 0.0000625 } };

function debtInput(overrides: Partial<DebtInput> = {}): DebtInput {
  return {
    direction: 'receivable',
    counterpartyName: 'Sari',
    phone: '08123456789',
    productType: 'Pulsa 50k',
    description: 'Pulsa Telkomsel',
    costPriceMinor: 51_000,
    originalAmountMinor: 53_000,
    currency: 'IDR',
    openedAt: '2026-11-27',
    dueDate: '2026-12-04',
    ...overrides,
  };
}

async function wallet(openingBalanceMinor = 100_000): Promise<Wallet> {
  return createWallet(userId, {
    name: 'Cash',
    type: 'cash',
    currency: 'IDR',
    openingBalanceMinor,
    color: '#10b981',
  });
}

async function balance(account: Wallet): Promise<number> {
  const transactions = await db.transactions.where('userId').equals(userId).toArray();
  return calculateWalletBalanceMinor(account, transactions);
}

async function cashflowTotals(): Promise<{ income: number; expense: number }> {
  const transactions = await db.transactions.where('userId').equals(userId).toArray();
  return transactions.reduce(
    (totals, transaction) => {
      if (transaction.deletedAt || transaction.status !== 'cleared') return totals;
      if (transaction.type === 'income') totals.income += transaction.amountMinor;
      if (transaction.type === 'expense') totals.expense += transaction.amountMinor;
      return totals;
    },
    { income: 0, expense: 0 },
  );
}

async function ledgerLegs(): Promise<Transaction[]> {
  const transactions = await db.transactions.where('userId').equals(userId).toArray();
  return transactions.filter(
    (transaction) =>
      !transaction.deletedAt && (transaction.type === 'debt_in' || transaction.type === 'debt_out'),
  );
}

beforeEach(async () => {
  await db.open();
  await Promise.all(db.tables.map((table) => table.clear()));
});

afterAll(() => {
  db.close();
});

describe('receivable ledger accounting', () => {
  it('reproduces the worked example for the full payment', async () => {
    const account = await wallet(265_512);
    const debt = await createDebt(userId, debtInput({ walletId: account.id }), context);

    expect(await balance(account)).toBe(214_512);
    let stored = (await db.debts.get(debt.id))!;
    expect(stored).toMatchObject({ outstandingAmountMinor: 53_000, walletId: account.id });
    expect(getDebtExpectedProfitMinor(stored)).toBe(2_000);
    expect(getDebtRealizedProfitMinor(stored, [])).toBe(0);
    expect(await ledgerLegs()).toMatchObject([
      { type: 'debt_out', amountMinor: 51_000, walletId: account.id },
    ]);

    const payment = await createDebtPayment(
      userId,
      debt.id,
      { amountMinor: 53_000, paidAt: '2026-11-28', walletId: account.id },
      context,
    );
    stored = (await db.debts.get(debt.id))!;
    expect(await balance(account)).toBe(267_512);
    expect(stored).toMatchObject({ status: 'settled', outstandingAmountMinor: 0 });
    expect(payment).toMatchObject({ principalMinor: 51_000, profitMinor: 2_000 });
    expect(getDebtRealizedProfitMinor(stored, [payment])).toBe(2_000);
    expect(await cashflowTotals()).toEqual({ income: 2_000, expense: 0 });

    const profitTransaction = (await db.transactions.get(payment.profitTransactionId!))!;
    expect(profitTransaction).toMatchObject({
      type: 'income',
      amountMinor: 2_000,
      debtId: debt.id,
      debtPaymentId: payment.id,
    });
    const profitCategory = (await db.categories.get(profitTransaction.categoryId!))!;
    expect(profitCategory.kind).toBe('income');
  });

  it('splits a partial payment into principal and profit', async () => {
    const account = await wallet(265_512);
    const debt = await createDebt(userId, debtInput({ walletId: account.id }), context);

    const payment = await createDebtPayment(
      userId,
      debt.id,
      { amountMinor: 26_500, paidAt: '2026-11-28', walletId: account.id },
      context,
    );
    const stored = (await db.debts.get(debt.id))!;
    expect(await balance(account)).toBe(241_012);
    expect(payment).toMatchObject({ principalMinor: 25_500, profitMinor: 1_000 });
    expect(stored.outstandingAmountMinor).toBe(26_500);
    expect(getDebtRealizedProfitMinor(stored, [payment])).toBe(1_000);
    expect(await cashflowTotals()).toEqual({ income: 1_000, expense: 0 });
  });

  it('recognizes exactly the expected markup even with uneven payments', async () => {
    const account = await wallet(265_512);
    const debt = await createDebt(
      userId,
      debtInput({ walletId: account.id, costPriceMinor: 50_000, originalAmountMinor: 53_300 }),
      context,
    );
    const amounts = [10_000, 10_000, 10_000, 10_000, 10_000, 3_300];
    const payments = [];
    for (const amountMinor of amounts) {
      payments.push(
        await createDebtPayment(
          userId,
          debt.id,
          { amountMinor, paidAt: '2026-11-28', walletId: account.id },
          context,
        ),
      );
    }
    const totalProfit = payments.reduce((total, payment) => total + (payment.profitMinor ?? 0), 0);
    expect(totalProfit).toBe(3_300);
    expect(await balance(account)).toBe(265_512 + 3_300);
    const stored = (await db.debts.get(debt.id))!;
    expect(getDebtRealizedProfitMinor(stored, payments)).toBe(3_300);
  });

  it('reverses and reposts ledger entries when records are edited or deleted', async () => {
    const account = await wallet(265_512);
    const debt = await createDebt(userId, debtInput({ walletId: account.id }), context);
    const payment = await createDebtPayment(
      userId,
      debt.id,
      { amountMinor: 10_000, paidAt: '2026-11-28', walletId: account.id },
      context,
    );
    expect(await balance(account)).toBe(265_512 - 51_000 + 10_000);

    await updateDebtPayment(
      userId,
      payment.id,
      { amountMinor: 26_500, paidAt: '2026-11-29', walletId: account.id },
      context,
    );
    expect(await balance(account)).toBe(265_512 - 51_000 + 26_500);

    await updateDebt(
      userId,
      debt.id,
      debtInput({ walletId: account.id, costPriceMinor: 50_000 }),
      context,
    );
    let stored = (await db.debts.get(debt.id))!;
    expect(await balance(account)).toBe(265_512 - 50_000 + 26_500);
    const updatedPayment = (await db.debtPayments.get(payment.id))!;
    expect(updatedPayment.profitMinor).toBe(1_500);
    expect(getDebtRealizedProfitMinor(stored, [updatedPayment])).toBe(1_500);

    await deleteDebtPayment(userId, payment.id);
    stored = (await db.debts.get(debt.id))!;
    expect(await balance(account)).toBe(265_512 - 50_000);
    expect(stored).toMatchObject({ status: 'active', outstandingAmountMinor: 53_000 });

    await deleteDebt(userId, debt.id);
    expect(await balance(account)).toBe(265_512);
    expect((await db.debts.get(debt.id))?.deletedAt).toBeTruthy();
    expect(await ledgerLegs()).toEqual([]);
  });
});

describe('payable ledger accounting', () => {
  it('adds borrowed money to the wallet and only reduces it on payment', async () => {
    const account = await wallet(100_000);
    const debt = await createDebt(
      userId,
      debtInput({
        direction: 'payable',
        costPriceMinor: undefined,
        originalAmountMinor: 20_000,
        walletId: account.id,
      }),
      context,
    );
    expect(await balance(account)).toBe(120_000);
    expect(await cashflowTotals()).toEqual({ income: 0, expense: 0 });

    const first = await createDebtPayment(
      userId,
      debt.id,
      { amountMinor: 5_000, paidAt: '2026-11-28', walletId: account.id },
      context,
    );
    expect(first).toMatchObject({ principalMinor: 5_000, profitMinor: 0 });
    expect(await balance(account)).toBe(115_000);

    await createDebtPayment(
      userId,
      debt.id,
      { amountMinor: 15_000, paidAt: '2026-11-29', walletId: account.id },
      context,
    );
    expect(await balance(account)).toBe(100_000);
    expect(await cashflowTotals()).toEqual({ income: 0, expense: 0 });
    const stored = (await db.debts.get(debt.id))!;
    expect(stored).toMatchObject({ status: 'settled', outstandingAmountMinor: 0 });
  });
});

describe('legacy debt migration', () => {
  it('detects debts without a ledger entry and backfills on confirmation', async () => {
    const account = await wallet(265_512);
    const debt = await createDebt(
      userId,
      debtInput({
        counterpartyName: 'Ibuk',
        costPriceMinor: 200_000,
        originalAmountMinor: 212_000,
      }),
      context,
    );
    expect(await balance(account)).toBe(265_512);
    let candidates = await getDebtLedgerCandidates(userId);
    expect(candidates.map((candidate) => candidate.debt.id)).toEqual([debt.id]);

    await backfillDebtLedger(
      userId,
      debt.id,
      { walletId: account.id, costPriceMinor: 200_000 },
      context,
    );
    expect(await balance(account)).toBe(65_512);
    candidates = await getDebtLedgerCandidates(userId);
    expect(candidates).toEqual([]);
    const stored = (await db.debts.get(debt.id))!;
    expect(stored.openingTransactionId).toBeTruthy();
  });

  it('never proposes business receivables for backfill', async () => {
    const debt = await createDebt(
      userId,
      debtInput({ counterpartyName: 'Business buyer' }),
      context,
    );
    const timestamp = new Date().toISOString();
    const sale: BusinessSale = {
      id: 'sale-1',
      userId,
      businessItemId: 'item-1',
      buyerName: 'Business buyer',
      salePriceMinor: 53_000,
      costMinor: 51_000,
      currency: 'IDR',
      soldAt: timestamp,
      paymentStatus: 'pending',
      paidAmountMinor: 0,
      debtId: debt.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await db.businessSales.add(sale);
    expect(await getDebtLedgerCandidates(userId)).toEqual([]);
  });
});
