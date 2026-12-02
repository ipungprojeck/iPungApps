import { db } from '@/db';
import { getDebtBalance } from '@/lib/debt-calculations';
import { getSaleRealizedProfitMinor } from '@/lib/business-calculations';
import { calculateWalletBalances } from '@/lib/balances';
import type { Transaction } from '@/types';

export interface IntegrityReport {
  checkedAt: string;
  issues: string[];
  walletBalances: Record<string, number>;
  debtBalances: Record<string, number>;
  receivableTotalsByCurrency: Record<string, number>;
  payableTotalsByCurrency: Record<string, number>;
  inventoryValueByCurrency: Record<string, number>;
  realizedProfitByCurrency: Record<string, number>;
}

export async function runDataIntegrityCheck(userId: string): Promise<IntegrityReport> {
  const [wallets, transactions, debts, payments, items, sales, adjustments] = await Promise.all([
    db.wallets
      .where('userId')
      .equals(userId)
      .filter((row) => !row.deletedAt)
      .toArray(),
    db.transactions.where('userId').equals(userId).toArray(),
    db.debts
      .where('userId')
      .equals(userId)
      .filter((row) => !row.deletedAt)
      .toArray(),
    db.debtPayments
      .where('userId')
      .equals(userId)
      .filter((row) => !row.deletedAt)
      .toArray(),
    db.businessItems
      .where('userId')
      .equals(userId)
      .filter((row) => !row.deletedAt)
      .toArray(),
    db.businessSales
      .where('userId')
      .equals(userId)
      .filter((row) => !row.deletedAt)
      .toArray(),
    db.businessAdjustments
      .where('userId')
      .equals(userId)
      .filter((row) => !row.deletedAt)
      .toArray(),
  ]);
  const issues: string[] = [];
  const walletIds = new Set(wallets.map((wallet) => wallet.id));
  const transactionById = new Map(transactions.map((transaction) => [transaction.id, transaction]));
  const itemById = new Map(items.map((item) => [item.id, item]));

  for (const transaction of transactions) {
    if (!transaction.deletedAt && !walletIds.has(transaction.walletId)) {
      issues.push(`Transaction ${transaction.id} references a missing wallet.`);
    }
    if (!Number.isSafeInteger(transaction.amountMinor) || transaction.amountMinor < 0) {
      issues.push(`Transaction ${transaction.id} has an invalid amount.`);
    }
  }

  const walletBalances = Object.fromEntries(
    calculateWalletBalances(wallets, transactions).entries(),
  );
  const debtBalances: Record<string, number> = {};
  const receivableTotalsByCurrency: Record<string, number> = {};
  const payableTotalsByCurrency: Record<string, number> = {};
  for (const debt of debts) {
    const debtPayments = payments.filter((payment) => payment.debtId === debt.id);
    const { outstandingMinor } = getDebtBalance(debt, debtPayments);
    debtBalances[debt.id] = outstandingMinor;
    const totalByCurrency =
      debt.direction === 'receivable' ? receivableTotalsByCurrency : payableTotalsByCurrency;
    totalByCurrency[debt.currency] = (totalByCurrency[debt.currency] ?? 0) + outstandingMinor;
    const paidMinor = debtPayments.reduce((total, payment) => total + payment.amountMinor, 0);
    if (paidMinor > debt.originalAmountMinor) issues.push(`Debt ${debt.id} is overpaid.`);
    if (outstandingMinor !== debt.outstandingAmountMinor) {
      issues.push(
        `Debt ${debt.id} stores ${debt.outstandingAmountMinor} outstanding; ledger computes ${outstandingMinor}.`,
      );
    }
    const expectedStatus = outstandingMinor <= 0 ? 'settled' : 'active';
    if (debt.status !== expectedStatus) issues.push(`Debt ${debt.id} has an inconsistent status.`);
  }

  const inventoryValueByCurrency: Record<string, number> = {};
  for (const item of items) {
    if (!item.purchaseTransactionId) {
      issues.push(`Business item ${item.id} has no linked purchase entry.`);
      continue;
    }
    const purchase = transactionById.get(item.purchaseTransactionId);
    if (
      !purchase ||
      purchase.deletedAt ||
      purchase.type !== 'inventory_purchase' ||
      purchase.businessItemId !== item.id ||
      purchase.amountMinor !== item.buyPriceMinor ||
      purchase.walletId !== item.buyWalletId
    ) {
      issues.push(`Business item ${item.id} does not match its purchase ledger entry.`);
    }
    if (item.status === 'in_stock' || item.status === 'reserved') {
      inventoryValueByCurrency[item.currency] =
        (inventoryValueByCurrency[item.currency] ?? 0) + item.buyPriceMinor;
    }
  }

  const adjustmentsBySale = new Map<string, typeof adjustments>();
  for (const adjustment of adjustments) {
    const list = adjustmentsBySale.get(adjustment.saleId) ?? [];
    list.push(adjustment);
    adjustmentsBySale.set(adjustment.saleId, list);
    const profitEntry = adjustment.transactionId
      ? transactionById.get(adjustment.transactionId)
      : undefined;
    const principalEntry = adjustment.principalTransactionId
      ? transactionById.get(adjustment.principalTransactionId)
      : undefined;
    if (adjustment.kind === 'replacement') {
      if (
        !profitEntry ||
        profitEntry.deletedAt ||
        profitEntry.amountMinor !== adjustment.amountMinor
      ) {
        issues.push(`Business adjustment ${adjustment.id} does not match its ledger entry.`);
      }
    } else {
      const signedProfit =
        profitEntry && !profitEntry.deletedAt
          ? profitEntry.type === 'income'
            ? profitEntry.amountMinor
            : -profitEntry.amountMinor
          : 0;
      const principal =
        principalEntry && !principalEntry.deletedAt ? principalEntry.amountMinor : 0;
      if (principal - signedProfit !== adjustment.amountMinor) {
        issues.push(`Business refund ${adjustment.id} does not reconcile to its ledger entries.`);
      }
    }
  }

  const realizedProfitByCurrency: Record<string, number> = {};
  for (const sale of sales) {
    if (!itemById.has(sale.businessItemId)) {
      issues.push(`Business sale ${sale.id} references a missing item.`);
    }
    const realizedProfit = getSaleRealizedProfitMinor(
      sale,
      adjustmentsBySale.get(sale.id) ?? [],
      payments
        .filter((payment) => payment.debtId === sale.debtId)
        .reduce((sum, payment) => sum + payment.amountMinor, 0),
    );
    realizedProfitByCurrency[sale.currency] =
      (realizedProfitByCurrency[sale.currency] ?? 0) + realizedProfit;

    const saleAdjustments = adjustmentsBySale.get(sale.id) ?? [];
    const linkedTransactions = [
      ...(sale.transactionId ? [transactionById.get(sale.transactionId)] : []),
      ...saleAdjustments.flatMap((adjustment) => [
        adjustment.transactionId ? transactionById.get(adjustment.transactionId) : undefined,
        adjustment.lossTransactionId
          ? transactionById.get(adjustment.lossTransactionId)
          : undefined,
      ]),
      ...payments
        .filter((payment) => payment.debtId === sale.debtId && payment.profitTransactionId)
        .map((payment) => transactionById.get(payment.profitTransactionId!)),
    ].filter((transaction): transaction is Transaction => !!transaction && !transaction.deletedAt);
    const ledgerProfit = linkedTransactions.reduce(
      (total, transaction) =>
        total +
        (transaction.type === 'income' ? transaction.amountMinor : -transaction.amountMinor),
      0,
    );
    if (ledgerProfit !== realizedProfit) {
      issues.push(
        `Business sale ${sale.id} profit ledger is ${ledgerProfit}; records compute ${realizedProfit}.`,
      );
    }

    const profit = sale.transactionId ? transactionById.get(sale.transactionId) : undefined;
    const expectedSaleProfit =
      sale.salePriceMinor > 0
        ? Math.round(
            ((sale.salePriceMinor - sale.costMinor) * sale.paidAmountMinor) / sale.salePriceMinor,
          )
        : 0;
    if (
      expectedSaleProfit !== 0 &&
      (!profit || profit.deletedAt || profit.amountMinor !== Math.abs(expectedSaleProfit))
    ) {
      issues.push(`Business sale ${sale.id} has an inconsistent realized-profit entry.`);
    }
    const principal = sale.principalTransactionId
      ? transactionById.get(sale.principalTransactionId)
      : undefined;
    const expectedPrincipal = sale.paidAmountMinor - expectedSaleProfit;
    if (
      expectedPrincipal > 0 &&
      (!principal || principal.deletedAt || principal.amountMinor !== expectedPrincipal)
    ) {
      issues.push(`Business sale ${sale.id} has an inconsistent principal-recovery entry.`);
    }
    if (sale.debtId) {
      const debt = debts.find((entry) => entry.id === sale.debtId);
      if (!debt || debt.direction !== 'receivable') {
        issues.push(`Business sale ${sale.id} has no linked receivable.`);
      }
    }
  }

  for (const payment of payments) {
    if (
      payment.amountMinor !==
      (payment.principalMinor ?? payment.amountMinor) + (payment.profitMinor ?? 0)
    ) {
      issues.push(`Debt payment ${payment.id} does not reconcile principal and profit.`);
    }
    for (const id of [payment.transactionId, payment.profitTransactionId]) {
      if (!id) continue;
      const transaction = transactionById.get(id);
      if (!transaction || transaction.deletedAt) {
        issues.push(`Debt payment ${payment.id} has a missing ledger entry.`);
      }
    }
  }

  return {
    checkedAt: new Date().toISOString(),
    issues,
    walletBalances,
    debtBalances,
    receivableTotalsByCurrency,
    payableTotalsByCurrency,
    inventoryValueByCurrency,
    realizedProfitByCurrency,
  };
}
