import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/store/authStore';
import type { CurrencyCode, ExchangeRateRecord } from '@/types';
import {
  convertMoney,
  createStarterRates,
  defaultCurrency,
  formatMoney,
  formatNumber,
  formatRate,
  toRateMap,
  type ExchangeRateMap,
  type FormatMoneyOptions,
} from '@/lib/currency';
import { formatDate, formatRelativeTime } from '@/lib/date-time';
import {
  ensureExchangeRates,
  ExchangeRateError,
  type ExchangeRateErrorCode,
} from '@/lib/exchange-rates';
import { getIntlLocale } from '@/i18n';
import {
  MoneyContext,
  type MoneyConversionOptions,
  type MoneyContextValue,
} from '@/hooks/useMoney';

interface RateState {
  key: string;
  records: ExchangeRateRecord[];
  loading: boolean;
  error: ExchangeRateErrorCode | null;
}

export function MoneyProvider({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const settings = useAuthStore((state) => state.settings);
  const baseCurrency = settings?.baseCurrency ?? user?.baseCurrency ?? defaultCurrency;
  const displayCurrency = settings?.displayCurrency ?? baseCurrency;
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const intlLocale = getIntlLocale(locale);
  const numberLocale =
    settings?.numberFormat === 'dotComma'
      ? 'en-US'
      : settings?.numberFormat === 'commaDot'
        ? 'id-ID'
        : intlLocale;
  const dateFormat = settings?.dateFormat ?? 'medium';
  const userId = user?.id;
  const rateKey = userId ? `${userId}:${baseCurrency}` : 'anonymous';
  const [rateState, setRateState] = useState<RateState>(() => ({
    key: rateKey,
    records: [],
    loading: Boolean(userId),
    error: null,
  }));
  const currentRateState =
    rateState.key === rateKey
      ? rateState
      : { key: rateKey, records: [], loading: Boolean(userId), error: null };
  const { records: rateRecords, loading: ratesLoading, error: rateError } = currentRateState;

  const refreshRates = useCallback(async () => {
    if (!userId) {
      setRateState({ key: 'anonymous', records: [], loading: false, error: null });
      return;
    }
    const key = `${userId}:${baseCurrency}`;
    setRateState((current) => ({
      key,
      records: current.key === key ? current.records : [],
      loading: true,
      error: null,
    }));
    try {
      const records = await ensureExchangeRates(userId, baseCurrency);
      setRateState({ key, records, loading: false, error: null });
    } catch (error) {
      setRateState((current) => ({
        key,
        records: current.key === key ? current.records : [],
        loading: false,
        error: error instanceof ExchangeRateError ? error.code : 'fetch_failed',
      }));
      throw error;
    }
  }, [baseCurrency, userId]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const key = `${userId}:${baseCurrency}`;
    void ensureExchangeRates(userId, baseCurrency)
      .then((records) => {
        if (active) setRateState({ key, records, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (active) {
          setRateState({
            key,
            records: [],
            loading: false,
            error: error instanceof ExchangeRateError ? error.code : 'fetch_failed',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [baseCurrency, userId]);

  const rates = useMemo<ExchangeRateMap>(() => {
    const starterRates = createStarterRates(baseCurrency);
    if (!user) return starterRates;
    return { ...starterRates, ...toRateMap(rateRecords, baseCurrency) };
  }, [baseCurrency, rateRecords, user]);

  const convert = useCallback(
    (
      amountMinor: number,
      fromCurrency: CurrencyCode,
      options: MoneyConversionOptions = {},
    ): number | null => {
      if (!Number.isFinite(amountMinor)) return null;
      if (options.convert === false || fromCurrency === displayCurrency) {
        return Math.round(amountMinor);
      }
      return convertMoney(amountMinor, fromCurrency, displayCurrency, {
        rates: options.rates ?? rates,
        rateBaseCurrency: options.rateBaseCurrency ?? baseCurrency,
        ...(options.historicalBaseCurrency
          ? { historicalBaseCurrency: options.historicalBaseCurrency }
          : {}),
        ...(options.exchangeRate != null ? { exchangeRate: options.exchangeRate } : {}),
      });
    },
    [baseCurrency, displayCurrency, rates],
  );

  const format = useCallback(
    (
      amountMinor: number,
      currency: CurrencyCode = displayCurrency,
      options: FormatMoneyOptions = {},
    ) => formatMoney(amountMinor, currency, numberLocale, options),
    [displayCurrency, numberLocale],
  );

  const money = useCallback(
    (
      amountMinor: number,
      fromCurrency: CurrencyCode = displayCurrency,
      options: MoneyConversionOptions & FormatMoneyOptions = {},
    ) => {
      const targetCurrency = options.convert === false ? fromCurrency : displayCurrency;
      const converted = convert(amountMinor, fromCurrency, options);
      return converted == null
        ? '—'
        : formatMoney(converted, targetCurrency, numberLocale, options);
    },
    [convert, displayCurrency, numberLocale],
  );

  const value = useMemo<MoneyContextValue>(
    () => ({
      locale,
      intlLocale,
      baseCurrency,
      displayCurrency,
      rates,
      rateRecords,
      ratesLoading,
      rateError,
      convert,
      money,
      format,
      formatNumber: (number, maximumFractionDigits) =>
        formatNumber(number, numberLocale, maximumFractionDigits),
      formatRate: (rate) => formatRate(rate, numberLocale),
      formatDate: (date, options) =>
        formatDate(date, intlLocale, options ?? { dateStyle: dateFormat }),
      formatRelativeTime: (date, now) => formatRelativeTime(date, intlLocale, now),
      refreshRates,
    }),
    [
      baseCurrency,
      convert,
      dateFormat,
      displayCurrency,
      format,
      intlLocale,
      locale,
      money,
      numberLocale,
      rateError,
      rateRecords,
      rates,
      ratesLoading,
      refreshRates,
    ],
  );

  return <MoneyContext.Provider value={value}>{children}</MoneyContext.Provider>;
}
