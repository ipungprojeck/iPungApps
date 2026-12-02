import 'fake-indexeddb/auto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import {
  getBusinessLedgerMigrationCandidates,
  migrateBusinessLedger,
} from '@/lib/business-ledger-migration';
import { calculateWalletBalanceMinor } from '@/lib/balances';
import { runDataIntegrityCheck } from '@/lib/integrity-check';
import { createWallet } from '@/lib/wallet-service';
import type { BusinessItem, BusinessSale, Transaction } from '@/types';

const userId = 'user-business-migration';
const context = { baseCurrency: 'IDR', rates: { IDR: 1 } };

beforeEach(async () => {
  await db.open();
  await Promise.all(db.tables.map((table) => table.clear()));
});

afterEach(async () => {
  const report = await runDataIntegrityCheck(userId);
  expect(report.issues, report.issues.join('\n')).toEqual([]);
});

afterAll(() => {
  db.close();
});

describe('business ledger migration', () => {
  it('replaces legacy full-price income and adds missing purchase entries idempotently', async () => {
    const wallet = await createWallet(userId, {
      name: 'Cash',
      type: 'cash',
      currency: 'IDR',
      openingBalanceMinor: 1_000_000,
      color: '#10b981',
    });
    const createdAt = '2026-11-01T00:00:00.000Z';
    const item: BusinessItem = {
      id: 'legacy-item',
      userId,
      name: 'Legacy inventory',
      platform: 'Shop',
      buyPriceMinor: 100_000,
      plannedSellPriceMinor: 150_000,
      currency: 'IDR',
      buyDate: '2026-11-01',
      status: 'sold',
      createdAt,
      updatedAt: createdAt,
    };
    const income: Transaction = {
      id: 'legacy-income',
      userId,
      walletId: wallet.id,
      type: 'income',
      amountMinor: 150_000,
      currency: 'IDR',
      exchangeRate: 1,
      exchangeRateBase: 'IDR',
      walletAmountMinor: 150_000,
      walletCurrency: 'IDR',
      occurredAt: '2026-11-02T12:00:00.000Z',
      status: 'cleared',
      tags: [],
      businessSaleId: 'legacy-sale',
      createdAt,
      updatedAt: createdAt,
    };
    const sale: BusinessSale = {
      id: 'legacy-sale',
      userId,
      businessItemId: item.id,
      buyerName: 'Buyer',
      salePriceMinor: 150_000,
      costMinor: 100_000,
      currency: 'IDR',
      soldAt: '2026-11-02T12:00:00.000Z',
      paymentStatus: 'paid',
      paidAmountMinor: 150_000,
      walletId: wallet.id,
      transactionId: income.id,
      createdAt,
      updatedAt: createdAt,
    };
    await db.businessItems.add(item);
    await db.businessSales.add(sale);
    await db.transactions.add(income);

    expect(await getBusinessLedgerMigrationCandidates(userId)).toMatchObject({
      items: [{ id: item.id }],
      sales: [{ id: sale.id }],
    });
    await migrateBusinessLedger(userId, wallet.id, context);

    const updatedItem = (await db.businessItems.get(item.id))!;
    const updatedSale = (await db.businessSales.get(sale.id))!;
    const transactions = await db.transactions.where('userId').equals(userId).toArray();
    expect(updatedItem.purchaseTransactionId).toBeTruthy();
    expect(updatedSale.principalTransactionId).toBeTruthy();
    expect((await db.transactions.get(updatedSale.transactionId!))?.amountMinor).toBe(50_000);
    expect((await db.transactions.get(updatedSale.principalTransactionId!))?.amountMinor).toBe(
      100_000,
    );
    expect(calculateWalletBalanceMinor(wallet, transactions)).toBe(1_050_000);

    await migrateBusinessLedger(userId, wallet.id, context);
    expect(await db.transactions.where('userId').equals(userId).count()).toBe(3);
    expect(await getBusinessLedgerMigrationCandidates(userId)).toMatchObject({
      items: [],
      sales: [],
    });
  });
});
