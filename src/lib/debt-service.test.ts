import 'fake-indexeddb/auto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { calculateWalletBalanceMinor } from '@/lib/balances';
import {
  createDebt,
  createDebtPayment,
  deleteDebt,
  deleteDebtPayment,
  updateDebt,
  updateDebtPayment,
  type DebtInput,
} from '@/lib/debt-service';
import type { RateContext } from '@/lib/transaction-service';
import { createWallet } from '@/lib/wallet-service';
import type { Wallet } from '@/types';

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

beforeEach(async () => {
  await db.open();
  await Promise.all(db.tables.map((table) => table.clear()));
});

afterAll(() => {
  db.close();
});

describe('debt service payments', () => {
  it('creates a linked income transaction and keeps balances through payment edits', async () => {
    const account = await wallet();
    const debt = await createDebt(userId, debtInput());
    const contact = await db.debtContacts.get(debt.contactId!);
    expect(contact?.name).toBe('Sari');
    expect(contact?.phone).toBe('08123456789');

    const payment = await createDebtPayment(
      userId,
      debt.id,
      { amountMinor: 20_000, paidAt: '2026-11-28', walletId: account.id },
      context,
    );
    let stored = (await db.debts.get(debt.id))!;
    expect(stored.outstandingAmountMinor).toBe(33_000);
    expect(await balance(account)).toBe(120_000);
    const transaction = (await db.transactions.get(payment.transactionId!))!;
    expect(transaction).toMatchObject({
      type: 'income',
      amountMinor: 20_000,
      walletId: account.id,
      debtId: debt.id,
      debtPaymentId: payment.id,
    });

    await expect(
      createDebtPayment(
        userId,
        debt.id,
        { amountMinor: 33_001, paidAt: '2026-11-28', walletId: account.id },
        context,
      ),
    ).rejects.toMatchObject({ code: 'DEBT_PAYMENT_OVERPAY' });
    expect(await balance(account)).toBe(120_000);

    await updateDebtPayment(
      userId,
      payment.id,
      { amountMinor: 30_000, paidAt: '2026-11-29', walletId: account.id, note: 'Transfer' },
      context,
    );
    stored = (await db.debts.get(debt.id))!;
    expect(stored.outstandingAmountMinor).toBe(23_000);
    expect(await balance(account)).toBe(130_000);
    const updatedTransaction = (await db.transactions.get(payment.transactionId!))!;
    expect(updatedTransaction.amountMinor).toBe(30_000);
    expect(updatedTransaction.note).toBe('Transfer');

    await expect(
      updateDebtPayment(
        userId,
        payment.id,
        { amountMinor: 53_001, paidAt: '2026-11-29', walletId: account.id },
        context,
      ),
    ).rejects.toMatchObject({ code: 'DEBT_PAYMENT_OVERPAY' });

    await updateDebtPayment(
      userId,
      payment.id,
      { amountMinor: 10_000, paidAt: '2026-11-29', walletId: account.id },
      context,
    );
    stored = (await db.debts.get(debt.id))!;
    expect(stored.outstandingAmountMinor).toBe(43_000);
    expect(await balance(account)).toBe(110_000);

    await deleteDebtPayment(userId, payment.id);
    stored = (await db.debts.get(debt.id))!;
    expect(stored.outstandingAmountMinor).toBe(53_000);
    expect(stored.status).toBe('active');
    expect(await balance(account)).toBe(100_000);
    expect((await db.transactions.get(payment.transactionId!))?.deletedAt).toBeTruthy();
  });

  it('creates expenses for payable payments and settles the debt on full payment', async () => {
    const account = await wallet();
    const debt = await createDebt(
      userId,
      debtInput({
        direction: 'payable',
        productType: 'Pinjaman',
        costPriceMinor: undefined,
        originalAmountMinor: 20_000,
      }),
    );
    await createDebtPayment(
      userId,
      debt.id,
      { amountMinor: 5_000, paidAt: '2026-11-28', walletId: account.id },
      context,
    );
    expect(await balance(account)).toBe(95_000);
    const payment = await createDebtPayment(
      userId,
      debt.id,
      { amountMinor: 15_000, paidAt: '2026-11-29', walletId: account.id },
      context,
    );
    const transaction = (await db.transactions.get(payment.transactionId!))!;
    expect(transaction.type).toBe('expense');
    expect(await balance(account)).toBe(80_000);
    const stored = (await db.debts.get(debt.id))!;
    expect(stored).toMatchObject({ status: 'settled', outstandingAmountMinor: 0 });
    expect(stored.settledAt).toBeTruthy();
  });

  it('reuses contacts by name and blocks unsafe debt edits', async () => {
    const account = await wallet();
    const debt = await createDebt(userId, debtInput({ contactNotes: 'Pelanggan langganan' }));
    const withoutPhone = debtInput({ originalAmountMinor: 10_000, costPriceMinor: undefined });
    delete withoutPhone.phone;
    await createDebt(userId, withoutPhone);
    const contacts = await db.debtContacts.where('userId').equals(userId).toArray();
    expect(contacts).toHaveLength(1);
    expect(contacts[0]?.phone).toBe('08123456789');
    expect(contacts[0]?.notes).toBe('Pelanggan langganan');

    await createDebtPayment(
      userId,
      debt.id,
      { amountMinor: 20_000, paidAt: '2026-11-28', walletId: account.id },
      context,
    );
    await expect(
      updateDebt(userId, debt.id, debtInput({ originalAmountMinor: 19_999 })),
    ).rejects.toMatchObject({ code: 'DEBT_AMOUNT_BELOW_PAID' });
    await expect(updateDebt(userId, debt.id, debtInput({ currency: 'USD' }))).rejects.toMatchObject(
      { code: 'DEBT_CURRENCY_LOCKED' },
    );
    await expect(
      updateDebt(userId, debt.id, debtInput({ direction: 'payable' })),
    ).rejects.toMatchObject({ code: 'DEBT_DIRECTION_LOCKED' });
  });

  it('cascades debt deletion and restores the wallet balance', async () => {
    const account = await wallet();
    const debt = await createDebt(userId, debtInput());
    const payment = await createDebtPayment(
      userId,
      debt.id,
      { amountMinor: 10_000, paidAt: '2026-11-28', walletId: account.id },
      context,
    );
    expect(await balance(account)).toBe(110_000);
    await deleteDebt(userId, debt.id);
    expect(await balance(account)).toBe(100_000);
    expect((await db.debts.get(debt.id))?.deletedAt).toBeTruthy();
    expect((await db.debtPayments.get(payment.id))?.deletedAt).toBeTruthy();
    expect((await db.transactions.get(payment.transactionId!))?.deletedAt).toBeTruthy();
  });
});
