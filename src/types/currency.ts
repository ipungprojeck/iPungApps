import type { CurrencyCode, EntityId, ISODateTime, SoftDeletableRecord } from './common';

export type ExchangeRateSource = 'manual' | 'api' | 'starter';

export interface ExchangeRateRecord extends SoftDeletableRecord {
  userId: EntityId;
  baseCurrency: CurrencyCode;
  quoteCurrency: CurrencyCode;
  rate: number;
  source: ExchangeRateSource;
  fetchedAt?: ISODateTime;
}
