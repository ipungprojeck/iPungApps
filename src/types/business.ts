import type {
  CurrencyCode,
  EntityId,
  ISODate,
  ISODateTime,
  MoneyMinor,
  RecordMetadata,
  SoftDeletableRecord,
} from './common';

export type BusinessItemStatus = 'in_stock' | 'reserved' | 'sold' | 'expired' | 'refunded';
export type SalePaymentStatus = 'paid' | 'pending' | 'partial';
export type BusinessAdjustmentKind = 'refund' | 'replacement';
export type RefundDisposition = 'return_to_stock' | 'loss';
export type PaymentMethod = 'cash' | 'bank_transfer' | 'card' | 'e_wallet' | 'other';

export interface BusinessItem extends SoftDeletableRecord {
  userId: EntityId;
  name: string;
  platform: string;
  supplier?: string;
  buyPriceMinor: MoneyMinor;
  buyWalletId?: EntityId;
  purchaseTransactionId?: EntityId;
  accountingMigrationRequired?: boolean;
  plannedSellPriceMinor: MoneyMinor;
  currency: CurrencyCode;
  buyDate: ISODate;
  status: BusinessItemStatus;
  notes?: string;
  expiryDate?: ISODate;
  warrantyDays?: number;
}

export interface BusinessSale extends SoftDeletableRecord {
  userId: EntityId;
  businessItemId: EntityId;
  buyerName: string;
  buyerContact?: string;
  salePriceMinor: MoneyMinor;
  costMinor: MoneyMinor;
  currency: CurrencyCode;
  soldAt: ISODateTime;
  paymentStatus: SalePaymentStatus;
  paidAmountMinor: MoneyMinor;
  walletId?: EntityId;
  transactionId?: EntityId;
  principalTransactionId?: EntityId;
  accountingMigrationComplete?: boolean;
  debtId?: EntityId;
  warrantyEndDate?: ISODate;
  note?: string;
}

export interface BusinessAdjustment extends SoftDeletableRecord {
  userId: EntityId;
  saleId: EntityId;
  kind: BusinessAdjustmentKind;
  amountMinor: MoneyMinor;
  occurredAt: ISODateTime;
  note?: string;
  transactionId?: EntityId;
  principalTransactionId?: EntityId;
  lossTransactionId?: EntityId;
  walletId?: EntityId;
  refundDisposition?: RefundDisposition;
}

export interface CredentialCustomField {
  label: string;
  value: string;
}

/** Plaintext credential shape. Only ever held in memory, never persisted as-is. */
export interface CredentialPayload {
  email: string;
  password: string;
  profileName: string;
  pin: string;
  recoveryEmail: string;
  backupCodes: string;
  customFields: CredentialCustomField[];
}

export interface AccountCredential extends SoftDeletableRecord {
  userId: EntityId;
  businessItemId: EntityId;
  ciphertext: string;
  iv: string;
  encryptionVersion: number;
  lastUsedAt?: ISODateTime;
}

export interface VaultMeta extends RecordMetadata {
  userId: EntityId;
  salt: string;
  iterations: number;
  verifierCiphertext: string;
  verifierIv: string;
  encryptionVersion: number;
}
