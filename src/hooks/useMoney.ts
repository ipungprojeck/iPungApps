import { createContext, useContext } from 'react';
import type { CurrencyCode, ExchangeRateRecord } from '@/types';
import type { ExchangeRateErrorCode } from '@/lib/exchange-rates';
import type { ExchangeRateMap, FormatMoneyOptions } from '@/lib/currency';
import type { FormatDateOptions } from '@/lib/date-time';

export interface MoneyConversionOptions {
  rates?: ExchangeRateMap;
  rateBaseCurrency?: CurrencyCode;
  historicalBaseCurrency?: CurrencyCode;
  exchangeRate?: number;
  convert?: boolean;
}

export interface MoneyContextValue {
  locale: string;
  intlLocale: string;
  baseCurrency: CurrencyCode;
  displayCurrency: CurrencyCode;
  rates: ExchangeRateMap;
  rateRecords: ExchangeRateRecord[];
  ratesLoading: boolean;
  rateError: ExchangeRateErrorCode | null;
  convert: (
    amountMinor: number,
    fromCurrency: CurrencyCode,
    options?: MoneyConversionOptions,
  ) => number | null;
  money: (
    amountMinor: number,
    fromCurrency?: CurrencyCode,
    options?: MoneyConversionOptions & FormatMoneyOptions,
  ) => string;
  format: (amountMinor: number, currency?: CurrencyCode, options?: FormatMoneyOptions) => string;
  formatNumber: (value: number, maximumFractionDigits?: number) => string;
  formatRate: (value: number) => string;
  formatDate: (value: string | number | Date, options?: FormatDateOptions) => string;
  formatRelativeTime: (value: string | number | Date, now?: number) => string;
  refreshRates: () => Promise<void>;
}

export const MoneyContext = createContext<MoneyContextValue | null>(null);

export function useMoney(): MoneyContextValue {
  const context = useContext(MoneyContext);
  if (!context) throw new Error('useMoney must be used within MoneyProvider');
  return context;
}
