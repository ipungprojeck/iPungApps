import { describe, expect, it } from 'vitest';
import {
  daysUntil,
  getExpiryAlert,
  getProfitMarginPercent,
  getSaleDisplayPaymentStatus,
  getSaleOutstandingMinor,
  getSaleProfitMinor,
  getSaleRealizedProfitMinor,
  getWarrantyAlert,
  summarizeBusiness,
} from '@/lib/business-calculations';
import type { BusinessAdjustment, BusinessItem, BusinessSale } from '@/types';

function item(overrides: Partial<BusinessItem> = {}): BusinessItem {
  return {
    id: 'item-1',
    userId: 'user-1',
    name: 'Netflix 1 bulan',
    platform: 'Streaming',
    buyPriceMinor: 30_000,
    plannedSellPriceMinor: 45_000,
    currency: 'IDR',
    buyDate: '2026-11-01',
    status: 'in_stock',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

function sale(overrides: Partial<BusinessSale> = {}): BusinessSale {
  return {
    id: 'sale-1',
    userId: 'user-1',
    businessItemId: 'item-1',
    buyerName: 'Rina',
    salePriceMinor: 45_000,
    costMinor: 30_000,
    currency: 'IDR',
    soldAt: '2026-11-10T05:00:00.000Z',
    paymentStatus: 'paid',
    paidAmountMinor: 45_000,
    createdAt: '2026-11-10T05:00:00.000Z',
    updatedAt: '2026-11-10T05:00:00.000Z',
    ...overrides,
  };
}

function adjustment(
  kind: BusinessAdjustment['kind'],
  amountMinor: number,
  overrides: Partial<BusinessAdjustment> = {},
): BusinessAdjustment {
  return {
    id: `${kind}-${amountMinor}`,
    userId: 'user-1',
    saleId: 'sale-1',
    kind,
    amountMinor,
    occurredAt: '2026-11-12T05:00:00.000Z',
    createdAt: '2026-11-12T05:00:00.000Z',
    updatedAt: '2026-11-12T05:00:00.000Z',
    ...overrides,
  };
}

describe('sale profit calculations', () => {
  it('subtracts refunds and replacements from gross profit', () => {
    expect(getSaleProfitMinor(sale(), [])).toBe(15_000);
    expect(getSaleProfitMinor(sale(), [adjustment('refund', 5_000)])).toBe(10_000);
    expect(
      getSaleProfitMinor(sale(), [
        adjustment('refund', 5_000),
        adjustment('replacement', 30_000, { id: 'replacement-1' }),
      ]),
    ).toBe(-20_000);
  });

  it('recognizes profit only for the collected share of the sale', () => {
    const pending = sale({ paymentStatus: 'pending', paidAmountMinor: 0 });
    expect(getSaleRealizedProfitMinor(pending, [])).toBe(0);

    const partial = sale({ paymentStatus: 'partial', paidAmountMinor: 20_000 });
    expect(getSaleRealizedProfitMinor(partial, [])).toBe(6_667);

    expect(getSaleRealizedProfitMinor(pending, [], 22_500)).toBe(7_500);
  });

  it('tracks outstanding balance and display status with debt payments', () => {
    const partial = sale({ paymentStatus: 'partial', paidAmountMinor: 20_000 });
    expect(getSaleOutstandingMinor(partial)).toBe(25_000);
    expect(getSaleOutstandingMinor(partial, 5_000)).toBe(20_000);
    expect(getSaleDisplayPaymentStatus(partial)).toBe('partial');
    expect(getSaleDisplayPaymentStatus(partial, 25_000)).toBe('paid');
    expect(getSaleDisplayPaymentStatus(sale({ paidAmountMinor: 0 }), 0)).toBe('pending');
  });

  it('computes margin percentages and guards divide-by-zero', () => {
    expect(getProfitMarginPercent(15_000, 45_000)).toBeCloseTo(33.333, 2);
    expect(getProfitMarginPercent(0, 0)).toBeNull();
  });

  it('aggregates totals, including pending sales', () => {
    const sales = [
      sale(),
      sale({
        id: 'sale-2',
        businessItemId: 'item-2',
        paymentStatus: 'pending',
        paidAmountMinor: 0,
        salePriceMinor: 60_000,
        costMinor: 40_000,
      }),
    ];
    const adjustments = new Map([['sale-1', [adjustment('refund', 5_000)]]]);
    const totals = summarizeBusiness(
      [item(), item({ id: 'item-2', status: 'sold' })],
      sales,
      adjustments,
    );
    expect(totals.revenueMinor).toBe(105_000);
    expect(totals.buyTotalMinor).toBe(60_000);
    expect(totals.profitMinor).toBe(30_000);
    expect(totals.realizedProfitMinor).toBe(10_000);
    expect(totals.outstandingMinor).toBe(60_000);
    expect(totals.soldCount).toBe(2);
    expect(totals.inStockCount).toBe(1);
    expect(totals.pendingCount).toBe(1);
  });
});

describe('business alerts', () => {
  it('flags expiring accounts and skips sold items', () => {
    expect(daysUntil('2026-11-30', '2026-11-28')).toBe(2);
    expect(daysUntil('bad-date', '2026-11-28')).toBeNull();
    expect(getExpiryAlert(item({ expiryDate: '2026-11-30' }), '2026-11-28')).toBe('soon');
    expect(getExpiryAlert(item({ expiryDate: '2026-12-20' }), '2026-11-28')).toBeNull();
    expect(getExpiryAlert(item({ expiryDate: '2026-11-20' }), '2026-11-28')).toBe('expired');
    expect(
      getExpiryAlert(item({ expiryDate: '2026-11-20', status: 'sold' }), '2026-11-28'),
    ).toBeNull();
  });

  it('flags warranty windows and ignores stale warranties', () => {
    expect(getWarrantyAlert(sale({ warrantyEndDate: '2026-12-05' }), '2026-11-28')).toBe('soon');
    expect(getWarrantyAlert(sale({ warrantyEndDate: '2026-11-25' }), '2026-11-28')).toBe('expired');
    expect(getWarrantyAlert(sale({ warrantyEndDate: '2026-09-01' }), '2026-11-28')).toBeNull();
    expect(getWarrantyAlert(sale({ warrantyEndDate: '2027-03-01' }), '2026-11-28')).toBeNull();
  });
});
