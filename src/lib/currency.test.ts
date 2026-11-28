import { describe, expect, it } from 'vitest';
import {
  convertMoney,
  createStarterRates,
  formatMoney,
  formatNumber,
  formatRate,
  getCurrencyFractionDigits,
  getCurrencySymbol,
} from './currency';

const rates = {
  IDR: 1,
  USD: 0.00006,
  EUR: 0.00005,
  SGD: 0.00008,
  JPY: 0.0095,
};

describe('currency formatting', () => {
  it('formats IDR without decimals in Indonesian', () => {
    expect(formatMoney(12_480_000, 'IDR', 'id-ID')).toBe('Rp 12.480.000');
    expect(getCurrencyFractionDigits('IDR')).toBe(0);
  });

  it('uses two decimals for every non-IDR currency, including JPY', () => {
    expect(formatMoney(123_450, 'USD', 'en-US')).toBe('$1,234.50');
    expect(formatMoney(123_450, 'USD', 'id-ID')).toContain('1.234,50');
    expect(formatMoney(123_450, 'JPY', 'en-US')).toBe('¥1,234.50');
    expect(getCurrencyFractionDigits('JPY')).toBe(2);
  });

  it('uses locale-specific symbols and number separators', () => {
    expect(getCurrencySymbol('IDR', 'id-ID')).toBe('Rp');
    expect(getCurrencySymbol('USD', 'en-US')).toBe('$');
    expect(formatNumber(12_345.67, 'id-ID')).toBe('12.345,67');
    expect(formatNumber(12_345.67, 'en-US')).toBe('12,345.67');
    expect(formatRate(0.0000615, 'id-ID')).toBe('0,0000615');
  });

  it('can show an explicit positive sign', () => {
    expect(formatMoney(1_000, 'USD', 'en-US', { showPositiveSign: true })).toBe('+$10.00');
  });
});

describe('currency conversion', () => {
  it('returns the same minor amount when currencies match, even without rates', () => {
    expect(convertMoney(12_345, 'USD', 'USD', { rates: {}, rateBaseCurrency: 'IDR' })).toBe(12_345);
  });

  it('converts from the rate base to a quote currency', () => {
    expect(convertMoney(1_000_000, 'IDR', 'USD', { rates, rateBaseCurrency: 'IDR' })).toBe(6_000);
  });

  it('converts through cross rates and rounds to target minor units', () => {
    expect(convertMoney(10_000, 'USD', 'EUR', { rates, rateBaseCurrency: 'IDR' })).toBe(8_333);
    expect(convertMoney(12_345, 'USD', 'IDR', { rates, rateBaseCurrency: 'IDR' })).toBe(2_057_500);
  });

  it('returns null when a required rate is missing or the amount is invalid', () => {
    expect(convertMoney(10_000, 'USD', 'GBP', { rates, rateBaseCurrency: 'IDR' })).toBeNull();
    expect(convertMoney(Number.NaN, 'USD', 'IDR', { rates, rateBaseCurrency: 'IDR' })).toBeNull();
  });

  it('uses the historical transaction rate before converting to the display currency', () => {
    expect(
      convertMoney(10_000, 'USD', 'EUR', {
        rates,
        rateBaseCurrency: 'IDR',
        historicalBaseCurrency: 'IDR',
        exchangeRate: 15_000,
      }),
    ).toBe(7_500);
  });

  it('supports a historical base that differs from the current rate base', () => {
    expect(
      convertMoney(10_000, 'USD', 'IDR', {
        rates,
        rateBaseCurrency: 'IDR',
        historicalBaseCurrency: 'JPY',
        exchangeRate: 14_000,
      }),
    ).toBe(147_368_421);
  });

  it('rebases starter rates without changing conversion results', () => {
    const fromIdr = createStarterRates('IDR');
    const fromUsd = createStarterRates('USD');
    const first = convertMoney(1_000_000, 'IDR', 'EUR', {
      rates: fromIdr,
      rateBaseCurrency: 'IDR',
    });
    const second = convertMoney(1_000_000, 'IDR', 'EUR', {
      rates: fromUsd,
      rateBaseCurrency: 'USD',
    });
    expect(second).toBe(first);
    expect(fromUsd.USD).toBe(1);
  });
});
