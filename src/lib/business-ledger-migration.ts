import { db } from '@/db';
import { convertMoney } from '@/lib/currency';
import { ensureBusinessProfitCategory } from '@/lib/defaults';
import { FinanceError } from '@/lib/finance-errors';
import type { RateContext } from '@/lib/transaction-service';
import type { BusinessItem, BusinessSale, Transaction, Wallet } from '@/types';

export interface BusinessLedgerMigrationCandidates {
  items: BusinessItem[];
  sales: BusinessSale[];
}

function now(): string {
  return new Date().toISOString();
}

function toOccurredAt(value: string): string {
  const parsed = value.includes('T') ? new Date(value) : new Date(`${value}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) throw new FinanceError('BUSINESS_INVALID_DATE');
  return parsed.toISOString();
}

function exchangeRate(currency: string, context: RateContext): number {
  if (currency === context.baseCurrency) return 1;
  const rate = context.rates[currency];
  if (!rate || !Number.isFinite(rate) || rate <= 0) throw new FinanceError('MISSING_RATE');
  return rate;
}

function walletAmount(
  amountMinor: number,
  currency: string,
  wallet: Wallet,
  context: RateContext,
): number {
  const converted = convertMoney(amountMinor, currency, wallet.currency, {
    rates: context.rates,
    rateBaseCurrency: context.baseCurrency,
  });
  if (converted == null) throw new FinanceError('MISSING_RATE');
  return converted;
}

export async function getBusinessLedgerMigrationCandidates(
  userId: string,
): Promise<BusinessLedgerMigrationCandidates> {
  const [items, sales] = await Promise.all([
    db.businessItems
      .where('userId')
      .equals(userId)
      .filter((item) => !item.deletedAt && !item.purchaseTransactionId)
      .toArray(),
    db.businessSales
      .where('userId')
      .equals(userId)
      .filter(
        (sale) =>
          !sale.deletedAt && sale.accountingMigrationComplete !== true && !!sale.transactionId,
      )
      .toArray(),
  ]);
  return { items, sales };
}

export async function migrateBusinessLedger(
  userId: string,
  walletId: string,
  context: RateContext,
): Promise<void> {
  await db.transaction(
    'rw',
    [db.businessItems, db.businessSales, db.transactions, db.wallets, db.categories],
    async () => {
      const wallet = await db.wallets.get(walletId);
      if (!wallet || wallet.userId !== userId || wallet.deletedAt || wallet.isArchived) {
        throw new FinanceError('WALLET_NOT_FOUND');
      }
      const candidates = await getBusinessLedgerMigrationCandidates(userId);
      const timestamp = now();

      for (const item of candidates.items) {
        const purchase: Transaction = {
          id: crypto.randomUUID(),
          userId,
          walletId: wallet.id,
          type: 'inventory_purchase',
          amountMinor: item.buyPriceMinor,
          currency: item.currency,
          exchangeRate: exchangeRate(item.currency, context),
          exchangeRateBase: context.baseCurrency,
          walletAmountMinor: walletAmount(item.buyPriceMinor, item.currency, wallet, context),
          walletCurrency: wallet.currency,
          occurredAt: toOccurredAt(item.buyDate),
          status: 'cleared',
          tags: [],
          businessItemId: item.id,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        await db.transactions.add(purchase);
        const updated = { ...item, buyWalletId: wallet.id, purchaseTransactionId: purchase.id };
        delete updated.accountingMigrationRequired;
        updated.updatedAt = timestamp;
        await db.businessItems.put(updated);
      }

      for (const sale of candidates.sales) {
        const oldProfit = await db.transactions.get(sale.transactionId!);
        const item = await db.businessItems.get(sale.businessItemId);
        if (
          !oldProfit ||
          oldProfit.userId !== userId ||
          oldProfit.deletedAt ||
          !item ||
          item.userId !== userId ||
          item.deletedAt ||
          oldProfit.type !== 'income'
        ) {
          continue;
        }
        const saleWallet = await db.wallets.get(oldProfit.walletId);
        if (!saleWallet || saleWallet.userId !== userId || saleWallet.deletedAt) continue;

        const profitMinor =
          sale.salePriceMinor > 0
            ? Math.round(
                ((sale.salePriceMinor - sale.costMinor) * sale.paidAmountMinor) /
                  sale.salePriceMinor,
              )
            : 0;
        const principalMinor = sale.paidAmountMinor - profitMinor;
        let profitTransactionId: string | undefined;
        if (profitMinor !== 0) {
          const category = await ensureBusinessProfitCategory(
            userId,
            profitMinor > 0 ? 'income' : 'expense',
          );
          await db.transactions.put({
            ...oldProfit,
            type: profitMinor > 0 ? 'income' : 'expense',
            amountMinor: Math.abs(profitMinor),
            walletAmountMinor: walletAmount(
              Math.abs(profitMinor),
              sale.currency,
              saleWallet,
              context,
            ),
            categoryId: category.id,
            businessItemId: item.id,
            updatedAt: timestamp,
          });
          profitTransactionId = oldProfit.id;
        } else {
          await db.transactions.update(oldProfit.id, {
            deletedAt: timestamp,
            updatedAt: timestamp,
          });
        }

        let principalTransactionId: string | undefined;
        if (principalMinor > 0) {
          const principal: Transaction = {
            id: crypto.randomUUID(),
            userId,
            walletId: saleWallet.id,
            type: 'debt_in',
            amountMinor: principalMinor,
            currency: sale.currency,
            exchangeRate: exchangeRate(sale.currency, context),
            exchangeRateBase: context.baseCurrency,
            walletAmountMinor: walletAmount(principalMinor, sale.currency, saleWallet, context),
            walletCurrency: saleWallet.currency,
            occurredAt: toOccurredAt(sale.soldAt),
            status: 'cleared',
            tags: [],
            businessSaleId: sale.id,
            businessItemId: item.id,
            createdAt: timestamp,
            updatedAt: timestamp,
          };
          await db.transactions.add(principal);
          principalTransactionId = principal.id;
        }

        const updatedSale = { ...sale, updatedAt: timestamp };
        updatedSale.accountingMigrationComplete = true;
        if (profitTransactionId) updatedSale.transactionId = profitTransactionId;
        else delete updatedSale.transactionId;
        if (principalTransactionId) updatedSale.principalTransactionId = principalTransactionId;
        await db.businessSales.put(updatedSale);
      }
    },
  );
}
