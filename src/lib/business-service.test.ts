import 'fake-indexeddb/auto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { calculateWalletBalanceMinor, isCashflowTransaction } from '@/lib/balances';
import { getSaleDisplayPaymentStatus, getSaleProfitMinor } from '@/lib/business-calculations';
import { sumIncomeExpense } from '@/lib/report-calculations';
import { runDataIntegrityCheck } from '@/lib/integrity-check';
import {
  addBusinessAdjustment,
  createBusinessItem as createBusinessItemRecord,
  createBusinessSale,
  deleteBusinessAdjustment,
  deleteBusinessItem,
  deleteBusinessSale,
  duplicateBusinessItem,
  updateBusinessItem as updateBusinessItemRecord,
  updateBusinessSale,
  type BusinessItemInput,
  type BusinessSaleInput,
} from '@/lib/business-service';
import { createDebtPayment } from '@/lib/debt-service';
import type { RateContext } from '@/lib/transaction-service';
import { createWallet } from '@/lib/wallet-service';
import type { BusinessItem, Wallet } from '@/types';

const userId = 'user-business';
const context: RateContext = { baseCurrency: 'IDR', rates: { IDR: 1, USD: 0.0000625 } };
let defaultWalletId = '';

function createBusinessItem(user: string, input: BusinessItemInput): Promise<BusinessItem> {
  return createBusinessItemRecord(user, input, context);
}

function updateBusinessItem(
  user: string,
  itemId: string,
  input: BusinessItemInput,
): Promise<BusinessItem> {
  return updateBusinessItemRecord(user, itemId, input, context);
}

function itemInput(overrides: Partial<BusinessItemInput> = {}): BusinessItemInput {
  return {
    name: 'Netflix 1 bulan',
    platform: 'Streaming',
    supplier: 'Supplier A',
    buyPriceMinor: 100_000,
    walletId: defaultWalletId,
    plannedSellPriceMinor: 150_000,
    currency: 'IDR',
    buyDate: '2026-11-01',
    status: 'in_stock',
    warrantyDays: 30,
    ...overrides,
  };
}

function saleInput(overrides: Partial<BusinessSaleInput> = {}): BusinessSaleInput {
  return {
    buyerName: 'Rina',
    buyerContact: '081298765432',
    salePriceMinor: 150_000,
    soldAt: '2026-11-28',
    paymentStatus: 'paid',
    ...overrides,
  };
}

async function wallet(openingBalanceMinor = 100_000, currency = 'IDR'): Promise<Wallet> {
  const account = await createWallet(userId, {
    name: `Cash ${currency}`,
    type: 'cash',
    currency,
    openingBalanceMinor,
    color: '#10b981',
  });
  defaultWalletId = account.id;
  return account;
}

async function balance(account: Wallet): Promise<number> {
  const transactions = await db.transactions.where('userId').equals(userId).toArray();
  return calculateWalletBalanceMinor(account, transactions);
}

beforeEach(async () => {
  await db.open();
  await Promise.all(db.tables.map((table) => table.clear()));
  await wallet();
});

afterEach(async () => {
  const report = await runDataIntegrityCheck(userId);
  expect(report.issues, report.issues.join('\n')).toEqual([]);
});

afterAll(() => {
  db.close();
});

describe('business sales', () => {
  it('matches the 1,000,000 purchase and paid-sale accounting example', async () => {
    const account = await wallet(1_000_000);
    const item = await createBusinessItem(userId, itemInput());
    expect(await balance(account)).toBe(900_000);
    expect(item.buyPriceMinor).toBe(100_000);

    const sale = await createBusinessSale(
      userId,
      item.id,
      saleInput({ walletId: account.id }),
      context,
    );
    expect(await balance(account)).toBe(1_050_000);
    const transactions = await db.transactions.where('userId').equals(userId).toArray();
    const cashflow = sumIncomeExpense(
      transactions.filter(isCashflowTransaction).map((transaction) => ({
        id: transaction.id,
        date: transaction.occurredAt.slice(0, 10),
        type: transaction.type,
        amountMinor: transaction.amountMinor,
        walletId: transaction.walletId,
        ...(transaction.categoryId ? { categoryId: transaction.categoryId } : {}),
      })),
    );
    expect(cashflow.incomeMinor).toBe(50_000);
    expect(cashflow.expenseMinor).toBe(0);
    expect((await db.transactions.get(item.purchaseTransactionId!))?.type).toBe(
      'inventory_purchase',
    );
    expect((await db.transactions.get(sale.transactionId!))?.amountMinor).toBe(50_000);
    expect((await runDataIntegrityCheck(userId)).issues).toEqual([]);
  });

  it('matches pending and proportional partial-payment accounting', async () => {
    const account = await wallet(1_000_000);
    const item = await createBusinessItem(userId, itemInput());
    const sale = await createBusinessSale(
      userId,
      item.id,
      saleInput({ paymentStatus: 'pending' }),
      context,
    );
    expect(await balance(account)).toBe(900_000);
    const debt = (await db.debts.get(sale.debtId!))!;
    expect(debt.costPriceMinor).toBe(100_000);

    const first = await createDebtPayment(
      userId,
      debt.id,
      { amountMinor: 75_000, paidAt: '2026-11-29', walletId: account.id },
      context,
    );
    expect(await balance(account)).toBe(975_000);
    expect(first.profitMinor).toBe(25_000);
    expect((await db.debts.get(debt.id))?.outstandingAmountMinor).toBe(75_000);

    const second = await createDebtPayment(
      userId,
      debt.id,
      { amountMinor: 75_000, paidAt: '2026-11-30', walletId: account.id },
      context,
    );
    expect(await balance(account)).toBe(1_050_000);
    expect(second.profitMinor).toBe(25_000);
    expect((await db.debts.get(debt.id))?.outstandingAmountMinor).toBe(0);
    expect((await runDataIntegrityCheck(userId)).issues).toEqual([]);
  });

  it('reverses purchase and sale entries on delete', async () => {
    const account = await wallet(1_000_000);
    const item = await createBusinessItem(userId, itemInput());
    const sale = await createBusinessSale(
      userId,
      item.id,
      saleInput({ walletId: account.id }),
      context,
    );
    await deleteBusinessSale(userId, sale.id);
    expect(await balance(account)).toBe(900_000);
    expect((await db.businessItems.get(item.id))?.status).toBe('in_stock');

    await deleteBusinessItem(userId, item.id);
    expect(await balance(account)).toBe(1_000_000);
  });

  it('returns a fully refunded item to stock when selected and allows a later sale', async () => {
    const account = await wallet(1_000_000);
    const item = await createBusinessItem(userId, itemInput());
    const firstSale = await createBusinessSale(
      userId,
      item.id,
      saleInput({ walletId: account.id }),
      context,
    );
    await addBusinessAdjustment(
      userId,
      firstSale.id,
      {
        kind: 'refund',
        amountMinor: 150_000,
        occurredAt: '2026-11-29',
        refundDisposition: 'return_to_stock',
        walletId: account.id,
      },
      context,
    );
    expect((await db.businessItems.get(item.id))?.status).toBe('in_stock');
    expect(await balance(account)).toBe(900_000);

    const nextSale = await createBusinessSale(
      userId,
      item.id,
      saleInput({ walletId: account.id, soldAt: '2026-12-01' }),
      context,
    );
    expect(nextSale.id).not.toBe(firstSale.id);
    expect((await db.businessItems.get(item.id))?.status).toBe('sold');
  });

  it('updates purchase and sale ledger entries when amounts and wallets change', async () => {
    const purchaseWallet = await wallet(1_000_000);
    const saleWallet = await wallet(500_000);
    const item = await createBusinessItem(userId, itemInput({ walletId: purchaseWallet.id }));
    expect(await balance(purchaseWallet)).toBe(900_000);
    const updatedItem = await updateBusinessItem(
      userId,
      item.id,
      itemInput({ buyPriceMinor: 120_000, walletId: saleWallet.id }),
    );
    expect(await balance(purchaseWallet)).toBe(1_000_000);
    expect(await balance(saleWallet)).toBe(380_000);

    const sale = await createBusinessSale(
      userId,
      item.id,
      saleInput({ walletId: purchaseWallet.id }),
      context,
    );
    expect(sale.costMinor).toBe(updatedItem.buyPriceMinor);
    expect(await balance(purchaseWallet)).toBe(1_150_000);
    const updatedSale = await updateBusinessSale(
      userId,
      sale.id,
      saleInput({
        salePriceMinor: 180_000,
        soldAt: '2026-11-30',
        walletId: saleWallet.id,
      }),
      context,
    );
    expect(updatedSale.soldAt).toContain('2026-11-30');
    expect(await balance(purchaseWallet)).toBe(1_000_000);
    expect(await balance(saleWallet)).toBe(560_000);
    expect((await runDataIntegrityCheck(userId)).issues).toEqual([]);
  });

  it('records a paid sale as linked income with profit', async () => {
    const account = await wallet();
    const item = await createBusinessItem(userId, itemInput());
    const sale = await createBusinessSale(
      userId,
      item.id,
      saleInput({ walletId: account.id, warrantyEndDate: '2026-12-28' }),
      context,
    );

    expect(sale.paymentStatus).toBe('paid');
    expect(sale.paidAmountMinor).toBe(150_000);
    expect(sale.costMinor).toBe(100_000);
    expect(sale.debtId).toBeUndefined();
    expect(sale.transactionId).toBeTruthy();
    expect(getSaleProfitMinor(sale, [])).toBe(50_000);

    const transaction = (await db.transactions.get(sale.transactionId!))!;
    expect(transaction).toMatchObject({
      type: 'income',
      amountMinor: 50_000,
      currency: 'IDR',
      businessSaleId: sale.id,
      walletId: account.id,
    });
    expect((await db.transactions.get(sale.principalTransactionId!))?.type).toBe('debt_in');
    expect(await balance(account)).toBe(150_000);
    expect((await db.businessItems.get(item.id))?.status).toBe('sold');
  });

  it('converts the deposited amount into the wallet currency', async () => {
    const account = await wallet(0, 'IDR');
    const item = await createBusinessItem(
      userId,
      itemInput({ currency: 'USD', buyPriceMinor: 500, plannedSellPriceMinor: 1_000 }),
    );
    const sale = await createBusinessSale(
      userId,
      item.id,
      saleInput({ salePriceMinor: 1_000, walletId: account.id }),
      context,
    );
    const transaction = (await db.transactions.get(sale.transactionId!))!;
    expect(transaction.walletAmountMinor).toBe(80_000);
    expect(transaction.walletCurrency).toBe('IDR');
    expect(await balance(account)).toBe(80_000);
  });

  it('creates a linked receivable for pending payments and cleans it up when paid', async () => {
    const account = await wallet();
    const item = await createBusinessItem(userId, itemInput());
    const sale = await createBusinessSale(
      userId,
      item.id,
      saleInput({ paymentStatus: 'pending' }),
      context,
    );
    expect(sale.transactionId).toBeUndefined();
    expect(sale.debtId).toBeTruthy();
    const debt = (await db.debts.get(sale.debtId!))!;
    expect(debt).toMatchObject({
      direction: 'receivable',
      counterpartyName: 'Rina',
      originalAmountMinor: 150_000,
      outstandingAmountMinor: 150_000,
      costPriceMinor: 100_000,
      currency: 'IDR',
    });
    expect(getSaleDisplayPaymentStatus(sale)).toBe('pending');

    const paid = await updateBusinessSale(
      userId,
      sale.id,
      saleInput({ paymentStatus: 'paid', walletId: account.id }),
      context,
    );
    expect(paid.debtId).toBeUndefined();
    expect(paid.transactionId).toBeTruthy();
    expect((await db.debts.get(debt.id))?.deletedAt).toBeTruthy();
    expect(await balance(account)).toBe(150_000);

    const reverted = await updateBusinessSale(
      userId,
      sale.id,
      saleInput({ paymentStatus: 'pending' }),
      context,
    );
    expect(reverted.transactionId).toBeUndefined();
    expect((await db.transactions.get(paid.transactionId!))?.deletedAt).toBeTruthy();
    expect(reverted.debtId).toBeTruthy();
    expect(await balance(account)).toBe(0);
  });

  it('supports partial payments and blocks overpayment', async () => {
    const account = await wallet();
    const item = await createBusinessItem(userId, itemInput());
    const sale = await createBusinessSale(
      userId,
      item.id,
      saleInput({ paymentStatus: 'partial', paidAmountMinor: 50_000, walletId: account.id }),
      context,
    );
    expect(sale.paymentStatus).toBe('partial');
    expect(await balance(account)).toBe(50_000);
    const createdDebt = (await db.debts.get(sale.debtId!))!;
    // Only the unpaid share of the price is receivable, so the cost basis must be
    // prorated too: 100_000 × 100_000 / 150_000 = 66_667.
    expect(createdDebt.costPriceMinor).toBe(66_667);
    expect(createdDebt.originalAmountMinor).toBe(100_000);

    await expect(
      updateBusinessSale(
        userId,
        sale.id,
        saleInput({ paymentStatus: 'partial', paidAmountMinor: 200_000, walletId: account.id }),
        context,
      ),
    ).rejects.toMatchObject({ code: 'BUSINESS_SALE_PAID_OVERPAY' });
    await expect(
      updateBusinessSale(
        userId,
        sale.id,
        saleInput({ paymentStatus: 'partial', paidAmountMinor: 0, walletId: account.id }),
        context,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_AMOUNT' });

    const updated = await updateBusinessSale(
      userId,
      sale.id,
      saleInput({ paymentStatus: 'partial', paidAmountMinor: 120_000, walletId: account.id }),
      context,
    );
    expect((await db.debts.get(updated.debtId!))?.originalAmountMinor).toBe(30_000);

    const payment = await createDebtPayment(
      userId,
      updated.debtId!,
      { amountMinor: 10_000, paidAt: '2026-11-29', walletId: account.id },
      context,
    );
    const debt = (await db.debts.get(updated.debtId!))!;
    expect(debt.outstandingAmountMinor).toBe(20_000);
    expect(debt.costPriceMinor).toBe(20_000);
    expect(payment).toMatchObject({ principalMinor: 6_667, profitMinor: 3_333 });
    expect(await balance(account)).toBe(130_000);

    await expect(
      updateBusinessSale(
        userId,
        sale.id,
        saleInput({ paymentStatus: 'partial', paidAmountMinor: 145_000, walletId: account.id }),
        context,
      ),
    ).rejects.toMatchObject({ code: 'BUSINESS_SALE_DEBT_PAID_CONFLICT' });

    await deleteBusinessSale(userId, sale.id);
    expect((await db.transactions.get(payment.transactionId!))?.deletedAt).toBeTruthy();
    expect((await db.debts.get(debt.id))?.deletedAt).toBeTruthy();
    expect((await db.businessItems.get(item.id))?.status).toBe('in_stock');
    expect(await balance(account)).toBe(0);
  });

  it('refuses to sell an item that is already sold or not sellable', async () => {
    const item = await createBusinessItem(userId, itemInput());
    await createBusinessSale(userId, item.id, saleInput({ paymentStatus: 'pending' }), context);
    await expect(
      createBusinessSale(userId, item.id, saleInput({ paymentStatus: 'pending' }), context),
    ).rejects.toMatchObject({ code: 'BUSINESS_ITEM_ALREADY_SOLD' });

    const expired = await createBusinessItem(userId, itemInput({ status: 'expired' }));
    await expect(
      createBusinessSale(userId, expired.id, saleInput({ paymentStatus: 'pending' }), context),
    ).rejects.toMatchObject({ code: 'BUSINESS_ITEM_NOT_SELLABLE' });
  });
});

describe('business adjustments', () => {
  it('adjusts profit and item status for refunds and replacements', async () => {
    const account = await wallet();
    const item = await createBusinessItem(userId, itemInput());
    const sale = await createBusinessSale(
      userId,
      item.id,
      saleInput({ walletId: account.id }),
      context,
    );

    const refund = await addBusinessAdjustment(
      userId,
      sale.id,
      {
        kind: 'refund',
        amountMinor: 20_000,
        occurredAt: '2026-11-29',
        note: 'Komplain pembeli',
      },
      context,
    );
    let adjustments = await db.businessAdjustments.where('saleId').equals(sale.id).toArray();
    expect(getSaleProfitMinor(sale, adjustments)).toBe(43_333);
    expect(await balance(account)).toBe(130_000);
    expect((await db.businessItems.get(item.id))?.status).toBe('sold');

    const fullRefund = await addBusinessAdjustment(
      userId,
      sale.id,
      {
        kind: 'refund',
        amountMinor: 130_000,
        occurredAt: '2026-11-30',
      },
      context,
    );
    adjustments = await db.businessAdjustments.where('saleId').equals(sale.id).toArray();
    expect(getSaleProfitMinor(sale, adjustments)).toBe(-100_000);
    expect((await db.businessItems.get(item.id))?.status).toBe('refunded');

    await expect(
      addBusinessAdjustment(
        userId,
        sale.id,
        {
          kind: 'refund',
          amountMinor: 1,
          occurredAt: '2026-11-30',
        },
        context,
      ),
    ).rejects.toMatchObject({ code: 'BUSINESS_REFUND_OVERPAY' });

    await deleteBusinessAdjustment(userId, fullRefund.id);
    expect((await db.businessItems.get(item.id))?.status).toBe('sold');
    expect(await balance(account)).toBe(130_000);

    await addBusinessAdjustment(
      userId,
      sale.id,
      {
        kind: 'replacement',
        amountMinor: 30_000,
        occurredAt: '2026-12-01',
      },
      context,
    );
    adjustments = await db.businessAdjustments
      .where('saleId')
      .equals(sale.id)
      .filter((row) => !row.deletedAt)
      .toArray();
    expect(getSaleProfitMinor(sale, adjustments)).toBe(13_333);
    expect(await balance(account)).toBe(100_000);

    await expect(deleteBusinessAdjustment('someone-else', refund.id)).rejects.toMatchObject({
      code: 'BUSINESS_ADJUSTMENT_NOT_FOUND',
    });
  });
});

describe('business item lifecycle', () => {
  it('locks currency and status while a sale exists and blocks deletion', async () => {
    const item = await createBusinessItem(userId, itemInput());
    const sale = await createBusinessSale(
      userId,
      item.id,
      saleInput({ paymentStatus: 'pending' }),
      context,
    );

    await expect(
      updateBusinessItem(userId, item.id, itemInput({ currency: 'USD' })),
    ).rejects.toMatchObject({ code: 'BUSINESS_CURRENCY_LOCKED' });
    await expect(
      updateBusinessItem(userId, item.id, itemInput({ status: 'in_stock' })),
    ).rejects.toMatchObject({ code: 'BUSINESS_STATUS_LOCKED' });
    await expect(deleteBusinessItem(userId, item.id)).rejects.toMatchObject({
      code: 'BUSINESS_ITEM_HAS_SALE',
    });

    const renamed = await updateBusinessItem(
      userId,
      item.id,
      itemInput({ status: 'sold', name: 'Netflix 1 bulan (Rina)' }),
    );
    expect(renamed.name).toBe('Netflix 1 bulan (Rina)');

    await deleteBusinessSale(userId, sale.id);
    await deleteBusinessItem(userId, item.id);
    expect((await db.businessItems.get(item.id))?.deletedAt).toBeTruthy();
  });

  it('refuses to mark an item sold without a sale and duplicates inventory', async () => {
    const item = await createBusinessItem(userId, itemInput());
    await expect(
      updateBusinessItem(userId, item.id, itemInput({ status: 'sold' })),
    ).rejects.toMatchObject({ code: 'BUSINESS_STATUS_LOCKED' });

    const copy = await duplicateBusinessItem(userId, item.id);
    expect(copy.id).not.toBe(item.id);
    expect(copy.status).toBe('in_stock');
    expect(copy.buyPriceMinor).toBe(item.buyPriceMinor);
    expect(await db.businessItems.where('userId').equals(userId).count()).toBe(2);
  });

  it('validates inputs before persisting', async () => {
    await expect(createBusinessItem(userId, itemInput({ name: '   ' }))).rejects.toMatchObject({
      code: 'BUSINESS_NAME_REQUIRED',
    });
    await expect(
      createBusinessItem(userId, itemInput({ buyDate: '2026-13-01' })),
    ).rejects.toMatchObject({ code: 'BUSINESS_INVALID_DATE' });
    await expect(createBusinessItem(userId, itemInput({ warrantyDays: -1 }))).rejects.toMatchObject(
      { code: 'BUSINESS_INVALID_WARRANTY' },
    );

    const item = await createBusinessItem(userId, itemInput());
    await expect(
      createBusinessSale(userId, item.id, saleInput({ buyerName: ' ' }), context),
    ).rejects.toMatchObject({ code: 'BUSINESS_BUYER_REQUIRED' });
  });
});
