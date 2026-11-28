import { db } from '@/db';
import type { AppSettings, CurrencyCode, ExchangeRateRecord } from '@/types';
import {
  createStarterRates,
  currencyDefinitions,
  isSupportedCurrency,
  toRateMap,
  type SupportedCurrency,
} from './currency';

export type ExchangeRateErrorCode = 'offline' | 'fetch_failed' | 'invalid_rate' | 'missing_rate';

export class ExchangeRateError extends Error {
  constructor(public readonly code: ExchangeRateErrorCode) {
    super(code);
    this.name = 'ExchangeRateError';
  }
}

function createId(): string {
  return crypto.randomUUID();
}

function validateCurrency(currency: string): asserts currency is CurrencyCode {
  if (!isSupportedCurrency(currency)) throw new ExchangeRateError('invalid_rate');
}

function validateRate(rate: number): void {
  if (!Number.isFinite(rate) || rate <= 0) throw new ExchangeRateError('invalid_rate');
}

function activeRates(records: ExchangeRateRecord[]): ExchangeRateRecord[] {
  return records.filter((record) => !record.deletedAt);
}

export function createStarterRateRecords(
  userId: string,
  baseCurrency: CurrencyCode,
  now = new Date().toISOString(),
): ExchangeRateRecord[] {
  validateCurrency(baseCurrency);
  const rates = createStarterRates(baseCurrency);
  return currencyDefinitions
    .filter(({ code }) => code !== baseCurrency)
    .map(({ code }) => ({
      id: createId(),
      userId,
      baseCurrency,
      quoteCurrency: code,
      rate: rates[code] ?? 1,
      source: 'starter',
      createdAt: now,
      updatedAt: now,
    }));
}

export async function getExchangeRatesForUser(userId: string): Promise<ExchangeRateRecord[]> {
  return activeRates(await db.exchangeRates.where('userId').equals(userId).toArray());
}

export async function ensureExchangeRates(
  userId: string,
  baseCurrency: CurrencyCode,
): Promise<ExchangeRateRecord[]> {
  validateCurrency(baseCurrency);
  const existing = activeRates(await db.exchangeRates.where('userId').equals(userId).toArray());

  if (existing.length === 0) {
    const records = createStarterRateRecords(userId, baseCurrency);
    await db.exchangeRates.bulkAdd(records);
    return records;
  }

  const storedBase = existing[0]?.baseCurrency ?? baseCurrency;
  if (storedBase !== baseCurrency) {
    const rates = toRateMap(existing, storedBase);
    const newBaseRate = storedBase === baseCurrency ? 1 : rates[baseCurrency];
    if (!newBaseRate) throw new ExchangeRateError('missing_rate');

    const now = new Date().toISOString();
    const rebased = existing.map((record) => ({
      ...record,
      baseCurrency,
      rate: record.rate / newBaseRate,
      updatedAt: now,
    }));
    await db.exchangeRates.bulkPut(rebased);
    return rebased;
  }

  const knownQuotes = new Set(existing.map((record) => record.quoteCurrency));
  const missing = createStarterRateRecords(userId, baseCurrency).filter(
    (record) => !knownQuotes.has(record.quoteCurrency),
  );
  if (missing.length > 0) {
    await db.exchangeRates.bulkAdd(missing);
    return [...existing, ...missing];
  }

  return existing;
}

export async function updateManualRate(input: {
  userId: string;
  baseCurrency: CurrencyCode;
  quoteCurrency: CurrencyCode;
  rate: number;
}): Promise<ExchangeRateRecord> {
  validateCurrency(input.baseCurrency);
  validateCurrency(input.quoteCurrency);
  validateRate(input.rate);
  if (input.baseCurrency === input.quoteCurrency) throw new ExchangeRateError('invalid_rate');

  const existing = await db.exchangeRates
    .where('[userId+quoteCurrency]')
    .equals([input.userId, input.quoteCurrency])
    .first();
  const now = new Date().toISOString();
  const record: ExchangeRateRecord = {
    id: existing?.id ?? createId(),
    userId: input.userId,
    baseCurrency: input.baseCurrency,
    quoteCurrency: input.quoteCurrency,
    rate: input.rate,
    source: 'manual',
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await db.exchangeRates.put(record);
  return record;
}

interface LatestRatesResponse {
  result?: unknown;
  base_code?: unknown;
  rates?: unknown;
}

function parseLatestRates(payload: LatestRatesResponse, baseCurrency: CurrencyCode) {
  if (payload.result !== 'success' || payload.base_code !== baseCurrency || !payload.rates) {
    throw new ExchangeRateError('fetch_failed');
  }
  if (typeof payload.rates !== 'object' || Array.isArray(payload.rates)) {
    throw new ExchangeRateError('fetch_failed');
  }

  const rates = payload.rates as Record<string, unknown>;
  const supported = currencyDefinitions
    .filter(({ code }) => code !== baseCurrency)
    .map(({ code }) => ({ code, rate: rates[code] }))
    .filter((point): point is { code: SupportedCurrency; rate: number } => {
      return typeof point.rate === 'number' && Number.isFinite(point.rate) && point.rate > 0;
    });
  if (supported.length === 0) throw new ExchangeRateError('fetch_failed');
  return supported;
}

export async function fetchLatestExchangeRates(input: {
  userId: string;
  baseCurrency: CurrencyCode;
  fetchImpl?: typeof fetch;
}): Promise<ExchangeRateRecord[]> {
  validateCurrency(input.baseCurrency);
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new ExchangeRateError('offline');
  }

  const fetchImpl = input.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12_000);
  let payload: LatestRatesResponse;
  try {
    const response = await fetchImpl(`https://open.er-api.com/v6/latest/${input.baseCurrency}`, {
      signal: controller.signal,
    });
    if (!response.ok) throw new ExchangeRateError('fetch_failed');
    payload = (await response.json()) as LatestRatesResponse;
  } catch (error) {
    if (error instanceof ExchangeRateError) throw error;
    throw new ExchangeRateError('fetch_failed');
  } finally {
    window.clearTimeout(timeout);
  }

  const latest = parseLatestRates(payload, input.baseCurrency);
  const now = new Date().toISOString();
  await db.transaction('rw', db.exchangeRates, async () => {
    for (const point of latest) {
      const existing = await db.exchangeRates
        .where('[userId+quoteCurrency]')
        .equals([input.userId, point.code])
        .first();
      await db.exchangeRates.put({
        id: existing?.id ?? createId(),
        userId: input.userId,
        baseCurrency: input.baseCurrency,
        quoteCurrency: point.code,
        rate: point.rate,
        source: 'api',
        fetchedAt: now,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      } satisfies ExchangeRateRecord);
    }
  });

  return ensureExchangeRates(input.userId, input.baseCurrency);
}

async function getSettings(userId: string): Promise<AppSettings> {
  const settings = await db.settings.where('userId').equals(userId).first();
  if (!settings) throw new Error('User settings not found');
  return settings;
}

export async function updateDisplayCurrency(
  userId: string,
  displayCurrency: CurrencyCode,
): Promise<AppSettings> {
  validateCurrency(displayCurrency);
  const settings = await getSettings(userId);
  const now = new Date().toISOString();
  await db.settings.update(settings.id, { displayCurrency, updatedAt: now });
  return { ...settings, displayCurrency, updatedAt: now };
}

export async function updateBaseCurrency(
  userId: string,
  baseCurrency: CurrencyCode,
): Promise<AppSettings> {
  validateCurrency(baseCurrency);
  const settings = await getSettings(userId);
  if (settings.baseCurrency === baseCurrency) return settings;

  const now = new Date().toISOString();
  const updatedSettings = await db.transaction(
    'rw',
    db.users,
    db.settings,
    db.exchangeRates,
    async () => {
      const records = activeRates(await db.exchangeRates.where('userId').equals(userId).toArray());
      let nextRecords: ExchangeRateRecord[];

      if (records.length === 0) {
        nextRecords = createStarterRateRecords(userId, baseCurrency, now);
        await db.exchangeRates.bulkAdd(nextRecords);
      } else {
        const currentBase = records[0]?.baseCurrency ?? settings.baseCurrency;
        const rates = toRateMap(records, currentBase);
        const newBaseRate = currentBase === baseCurrency ? 1 : rates[baseCurrency];
        if (!newBaseRate) throw new ExchangeRateError('missing_rate');

        nextRecords = records.map((record) => ({
          ...record,
          baseCurrency,
          rate: record.rate / newBaseRate,
          updatedAt: now,
        }));
        await db.exchangeRates.bulkPut(nextRecords);
        await db.exchangeRates
          .where('[userId+quoteCurrency]')
          .equals([userId, baseCurrency])
          .delete();
      }

      await db.users.update(userId, { baseCurrency, updatedAt: now });
      await db.settings.update(settings.id, { baseCurrency, updatedAt: now });
      return { ...settings, baseCurrency, updatedAt: now };
    },
  );

  return updatedSettings;
}
