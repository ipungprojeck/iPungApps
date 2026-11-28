import type { CurrencyCode } from '@/types';

export const defaultCurrency: CurrencyCode = 'IDR';

export const currencyDefinitions = [
  { code: 'IDR', flag: '🇮🇩' },
  { code: 'USD', flag: '🇺🇸' },
  { code: 'EUR', flag: '🇪🇺' },
  { code: 'SGD', flag: '🇸🇬' },
  { code: 'MYR', flag: '🇲🇾' },
  { code: 'JPY', flag: '🇯🇵' },
  { code: 'SAR', flag: '🇸🇦' },
  { code: 'AUD', flag: '🇦🇺' },
  { code: 'GBP', flag: '🇬🇧' },
  { code: 'CNY', flag: '🇨🇳' },
  { code: 'HKD', flag: '🇭🇰' },
  { code: 'KRW', flag: '🇰🇷' },
  { code: 'THB', flag: '🇹🇭' },
  { code: 'VND', flag: '🇻🇳' },
  { code: 'PHP', flag: '🇵🇭' },
  { code: 'AED', flag: '🇦🇪' },
] as const;

export type SupportedCurrency = (typeof currencyDefinitions)[number]['code'];

export function isSupportedCurrency(value: string): value is SupportedCurrency {
  return currencyDefinitions.some((currency) => currency.code === value);
}

export function getCurrencyFractionDigits(currency: CurrencyCode): number {
  return currency.toUpperCase() === 'IDR' ? 0 : 2;
}

export function getCurrencySymbol(currency: CurrencyCode, locale = 'id-ID'): string {
  return (
    new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })
      .formatToParts(0)
      .find((part) => part.type === 'currency')?.value ?? currency
  );
}

export interface FormatMoneyOptions {
  currencyDisplay?: 'narrowSymbol' | 'symbol' | 'code' | 'name';
  showPositiveSign?: boolean;
}

export function formatMoney(
  amountMinor: number,
  currency: CurrencyCode,
  locale = 'id-ID',
  options: FormatMoneyOptions = {},
): string {
  const digits = getCurrencyFractionDigits(currency);
  const value = amountMinor / 10 ** digits;
  const signDisplay = options.showPositiveSign && value > 0 ? 'always' : 'auto';

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    currencyDisplay: options.currencyDisplay ?? 'narrowSymbol',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatNumber(value: number, locale = 'id-ID', maximumFractionDigits = 2): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits }).format(value);
}

export function formatRate(value: number, locale = 'id-ID'): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 8 }).format(value);
}

export interface RatePoint {
  baseCurrency: CurrencyCode;
  quoteCurrency: CurrencyCode;
  rate: number;
}

export type ExchangeRateMap = Partial<Record<CurrencyCode, number>>;

export function toRateMap(rates: RatePoint[], baseCurrency: CurrencyCode): ExchangeRateMap {
  return rates.reduce<ExchangeRateMap>((map, point) => {
    if (point.baseCurrency === baseCurrency && Number.isFinite(point.rate) && point.rate > 0) {
      map[point.quoteCurrency] = point.rate;
    }
    return map;
  }, {});
}

export interface ConvertMoneyOptions {
  rates: ExchangeRateMap;
  rateBaseCurrency: CurrencyCode;
  historicalBaseCurrency?: CurrencyCode;
  exchangeRate?: number;
}

function toMajor(amountMinor: number, currency: CurrencyCode): number {
  return amountMinor / 10 ** getCurrencyFractionDigits(currency);
}

function toMinor(amountMajor: number, currency: CurrencyCode): number {
  return Math.round(amountMajor * 10 ** getCurrencyFractionDigits(currency));
}

function convertMajor(
  amount: number,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  rates: ExchangeRateMap,
  baseCurrency: CurrencyCode,
): number | null {
  if (fromCurrency === toCurrency) return amount;
  const fromRate = fromCurrency === baseCurrency ? 1 : rates[fromCurrency];
  const toRate = toCurrency === baseCurrency ? 1 : rates[toCurrency];
  if (!fromRate || !toRate) return null;
  return (amount / fromRate) * toRate;
}

export function convertMoney(
  amountMinor: number,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  options: ConvertMoneyOptions,
): number | null {
  if (!Number.isFinite(amountMinor)) return null;
  if (fromCurrency === toCurrency) return Math.round(amountMinor);

  const amountMajor = toMajor(amountMinor, fromCurrency);
  const { rates, rateBaseCurrency } = options;

  if (options.exchangeRate != null && options.exchangeRate > 0) {
    const historicalBase = options.historicalBaseCurrency ?? rateBaseCurrency;
    const historicalBaseAmount = amountMajor * options.exchangeRate;
    if (historicalBase === toCurrency) return toMinor(historicalBaseAmount, toCurrency);
    const currentBaseAmount =
      historicalBase === rateBaseCurrency
        ? historicalBaseAmount
        : convertMajor(
            historicalBaseAmount,
            historicalBase,
            rateBaseCurrency,
            rates,
            rateBaseCurrency,
          );
    if (currentBaseAmount == null) return null;
    const converted = convertMajor(
      currentBaseAmount,
      rateBaseCurrency,
      toCurrency,
      rates,
      rateBaseCurrency,
    );
    return converted == null ? null : toMinor(converted, toCurrency);
  }

  const converted = convertMajor(amountMajor, fromCurrency, toCurrency, rates, rateBaseCurrency);
  return converted == null ? null : toMinor(converted, toCurrency);
}

const starterIdrRates: ExchangeRateMap = {
  IDR: 1,
  USD: 0.0000615,
  EUR: 0.0000528,
  SGD: 0.0000822,
  MYR: 0.000249,
  JPY: 0.00945,
  SAR: 0.0002306,
  AUD: 0.0000932,
  GBP: 0.0000479,
  CNY: 0.000437,
  HKD: 0.000479,
  KRW: 0.0892,
  THB: 0.00218,
  VND: 0.16,
  PHP: 0.00356,
  AED: 0.000226,
};

export function createStarterRates(baseCurrency: CurrencyCode): ExchangeRateMap {
  const baseIdrRate = starterIdrRates[baseCurrency];
  if (!baseIdrRate) return { [baseCurrency]: 1 };

  return currencyDefinitions.reduce<ExchangeRateMap>((rates, { code }) => {
    const quoteIdrRate = starterIdrRates[code];
    if (quoteIdrRate) rates[code] = quoteIdrRate / baseIdrRate;
    return rates;
  }, {});
}
