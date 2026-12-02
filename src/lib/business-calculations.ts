import type {
  BusinessAdjustment,
  BusinessAdjustmentKind,
  BusinessItem,
  BusinessItemStatus,
  BusinessSale,
  ISODate,
  SalePaymentStatus,
} from '@/types';

export const EXPIRY_ALERT_DAYS = 7;
export const WARRANTY_ALERT_DAYS = 14;
export const WARRANTY_EXPIRED_WINDOW_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export type BusinessAlertLevel = 'expired' | 'soon';

export function getAdjustmentsTotalMinor(
  adjustments: readonly BusinessAdjustment[],
  kind: BusinessAdjustmentKind,
): number {
  return adjustments.reduce(
    (total, adjustment) => (adjustment.kind === kind ? total + adjustment.amountMinor : total),
    0,
  );
}

/** Gross profit: sale price minus cost minus refund/replacement losses. */
export function getSaleProfitMinor(
  sale: BusinessSale,
  adjustments: readonly BusinessAdjustment[],
): number {
  const refunds = getAdjustmentsTotalMinor(adjustments, 'refund');
  const refundProfit =
    sale.salePriceMinor > 0
      ? Math.round(((sale.salePriceMinor - sale.costMinor) * refunds) / sale.salePriceMinor)
      : 0;
  const lastRefund = [...adjustments]
    .filter((adjustment) => adjustment.kind === 'refund')
    .sort((left, right) => left.occurredAt.localeCompare(right.occurredAt))
    .at(-1);
  const writeoff =
    refunds >= sale.salePriceMinor && lastRefund?.refundDisposition !== 'return_to_stock'
      ? sale.costMinor
      : 0;
  return (
    sale.salePriceMinor -
    sale.costMinor -
    refundProfit -
    getAdjustmentsTotalMinor(adjustments, 'replacement') -
    writeoff
  );
}

/** Money collected so far: paid at the sale plus payments recorded on the linked receivable. */
export function getSaleCollectedMinor(sale: BusinessSale, debtPaidMinor = 0): number {
  return Math.max(0, sale.paidAmountMinor + debtPaidMinor);
}

export function getSaleOutstandingMinor(sale: BusinessSale, debtPaidMinor = 0): number {
  return Math.max(0, sale.salePriceMinor - getSaleCollectedMinor(sale, debtPaidMinor));
}

/**
 * Profit recognized proportionally to how much of the sale price has been collected,
 * so a pending sale only books profit once money actually arrives.
 */
export function getSaleRealizedProfitMinor(
  sale: BusinessSale,
  adjustments: readonly BusinessAdjustment[],
  debtPaidMinor = 0,
): number {
  if (sale.salePriceMinor <= 0) return 0;
  const profit = getSaleProfitMinor(sale, adjustments);
  const collected = Math.min(getSaleCollectedMinor(sale, debtPaidMinor), sale.salePriceMinor);
  const collectedBaseProfit = Math.round(
    ((sale.salePriceMinor - sale.costMinor) * collected) / sale.salePriceMinor,
  );
  const refunds = getAdjustmentsTotalMinor(adjustments, 'refund');
  const refundProfit =
    sale.salePriceMinor > 0
      ? Math.round(((sale.salePriceMinor - sale.costMinor) * refunds) / sale.salePriceMinor)
      : 0;
  const writeoff = Math.max(
    0,
    sale.salePriceMinor -
      sale.costMinor -
      profit -
      getAdjustmentsTotalMinor(adjustments, 'replacement') -
      refundProfit,
  );
  return (
    collectedBaseProfit -
    refundProfit -
    getAdjustmentsTotalMinor(adjustments, 'replacement') -
    writeoff
  );
}

export function getProfitMarginPercent(profitMinor: number, revenueMinor: number): number | null {
  if (revenueMinor <= 0) return null;
  return (profitMinor / revenueMinor) * 100;
}

export function getSaleDisplayPaymentStatus(
  sale: BusinessSale,
  debtPaidMinor = 0,
): SalePaymentStatus {
  const collected = getSaleCollectedMinor(sale, debtPaidMinor);
  if (collected >= sale.salePriceMinor && sale.salePriceMinor > 0) return 'paid';
  if (collected <= 0) return 'pending';
  return 'partial';
}

export interface BusinessTotals {
  buyTotalMinor: number;
  revenueMinor: number;
  profitMinor: number;
  realizedProfitMinor: number;
  outstandingMinor: number;
  itemCount: number;
  inStockCount: number;
  soldCount: number;
  pendingCount: number;
}

/** Raw same-currency totals; multi-currency views convert each record before summing. */
export function summarizeBusiness(
  items: readonly BusinessItem[],
  sales: readonly BusinessSale[],
  adjustmentsBySale: ReadonlyMap<string, readonly BusinessAdjustment[]>,
  debtPaidBySale: ReadonlyMap<string, number> = new Map(),
): BusinessTotals {
  const totals: BusinessTotals = {
    buyTotalMinor: 0,
    revenueMinor: 0,
    profitMinor: 0,
    realizedProfitMinor: 0,
    outstandingMinor: 0,
    itemCount: items.length,
    inStockCount: 0,
    soldCount: sales.length,
    pendingCount: 0,
  };
  for (const item of items) {
    totals.buyTotalMinor += item.buyPriceMinor;
    if (item.status === 'in_stock' || item.status === 'reserved') totals.inStockCount += 1;
  }
  for (const sale of sales) {
    const adjustments = adjustmentsBySale.get(sale.id) ?? [];
    const debtPaidMinor = debtPaidBySale.get(sale.id) ?? 0;
    const outstanding = getSaleOutstandingMinor(sale, debtPaidMinor);
    totals.revenueMinor += sale.salePriceMinor;
    totals.profitMinor += getSaleProfitMinor(sale, adjustments);
    totals.realizedProfitMinor += getSaleRealizedProfitMinor(sale, adjustments, debtPaidMinor);
    totals.outstandingMinor += outstanding;
    if (outstanding > 0) totals.pendingCount += 1;
  }
  return totals;
}

export function dateKeyToDayIndex(dateKey: ISODate): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const time = Date.UTC(year, month - 1, day);
  if (Number.isNaN(time)) return null;
  const parsed = new Date(time);
  if (parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null;
  return Math.round(time / DAY_MS);
}

export function daysUntil(dateKey: ISODate, today: ISODate): number | null {
  const target = dateKeyToDayIndex(dateKey);
  const base = dateKeyToDayIndex(today);
  if (target == null || base == null) return null;
  return target - base;
}

export function getExpiryAlert(item: BusinessItem, today: ISODate): BusinessAlertLevel | null {
  if (!item.expiryDate) return null;
  if (item.status === 'sold' || item.status === 'refunded') return null;
  const days = daysUntil(item.expiryDate, today);
  if (days == null) return null;
  if (days < 0) return 'expired';
  return days <= EXPIRY_ALERT_DAYS ? 'soon' : null;
}

export function getWarrantyAlert(sale: BusinessSale, today: ISODate): BusinessAlertLevel | null {
  if (!sale.warrantyEndDate) return null;
  const days = daysUntil(sale.warrantyEndDate, today);
  if (days == null) return null;
  if (days < 0) return -days <= WARRANTY_EXPIRED_WINDOW_DAYS ? 'expired' : null;
  return days <= WARRANTY_ALERT_DAYS ? 'soon' : null;
}

export function isSellableStatus(status: BusinessItemStatus): boolean {
  return status === 'in_stock' || status === 'reserved';
}
