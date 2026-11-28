export type EntityId = string;
export type ISODateTime = string;
export type ISODate = string;
export type CurrencyCode = string;
export type MoneyMinor = number;

export interface RecordMetadata {
  id: EntityId;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface SoftDeletableRecord extends RecordMetadata {
  deletedAt?: ISODateTime;
}
