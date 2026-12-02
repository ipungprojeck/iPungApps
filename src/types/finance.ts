import type {
  CurrencyCode,
  EntityId,
  ISODate,
  ISODateTime,
  MoneyMinor,
  SoftDeletableRecord,
} from './common';
import type { PaymentMethod } from './business';

export type UserRole = 'owner' | 'member';
export type WalletType = 'cash' | 'bank' | 'e_wallet' | 'credit_card' | 'savings' | 'other';
export type CategoryKind = 'income' | 'expense';
export type TransactionType =
  'income' | 'expense' | 'transfer' | 'debt_out' | 'debt_in' | 'inventory_purchase';
export type CashflowTransactionType = 'income' | 'expense';
export type EditableTransactionType = 'income' | 'expense' | 'transfer';
export type DebtLedgerTransactionType = 'debt_out' | 'debt_in';
export type TransactionStatus = 'pending' | 'cleared';
export type TransferLeg = 'source' | 'destination';
export type DebtDirection = 'receivable' | 'payable';
export type DebtStatus = 'active' | 'settled';
export type DebtDisplayStatus = 'unpaid' | 'partial' | 'paid' | 'overdue';
export type BudgetPeriod = 'monthly' | 'yearly' | 'custom';
export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly';
export type RecurrenceStatus = 'active' | 'paused';
export type SavingsGoalStatus = 'active' | 'completed' | 'archived';

export interface User extends SoftDeletableRecord {
  email: string;
  username: string;
  displayName: string;
  role: UserRole;
  locale: string;
  baseCurrency: CurrencyCode;
  avatarUrl?: string;
  passwordHash: string;
  passwordSalt: string;
  recoveryCodeHash: string;
  recoveryCodeSalt: string;
  lastLoginAt?: ISODateTime;
  isActive: boolean;
}

export interface AuthUser {
  id: EntityId;
  email: string;
  username: string;
  displayName: string;
  role: UserRole;
  locale: string;
  baseCurrency: CurrencyCode;
  avatarUrl?: string;
  lastLoginAt?: ISODateTime;
}

export interface Wallet extends SoftDeletableRecord {
  userId: EntityId;
  name: string;
  type: WalletType;
  currency: CurrencyCode;
  openingBalanceMinor: MoneyMinor;
  color: string;
  icon?: string | undefined;
  isArchived: boolean;
  sortOrder: number;
}

export interface Category extends SoftDeletableRecord {
  userId: EntityId;
  name: string;
  kind: CategoryKind;
  color: string;
  icon?: string | undefined;
  parentId?: EntityId | undefined;
  isSystem: boolean;
  sortOrder?: number;
}

export interface Transaction extends SoftDeletableRecord {
  userId: EntityId;
  walletId: EntityId;
  categoryId?: EntityId;
  type: TransactionType;
  amountMinor: MoneyMinor;
  currency: CurrencyCode;
  /** Quote-currency units per one transaction-currency unit, fixed when posted. */
  exchangeRate: number;
  exchangeRateBase: CurrencyCode;
  occurredAt: ISODateTime;
  status: TransactionStatus;
  note?: string;
  destinationWalletId?: EntityId;
  transferGroupId?: EntityId;
  transferLeg?: TransferLeg;
  recurringTransactionId?: EntityId;
  recurringOccurrenceDate?: ISODate;
  businessSaleId?: EntityId;
  businessItemId?: EntityId;
  debtId?: EntityId;
  debtPaymentId?: EntityId;
  paymentMethod?: PaymentMethod;
  receiptId?: EntityId;
  walletAmountMinor?: MoneyMinor;
  walletCurrency?: CurrencyCode;
  tags: string[];
}

export interface ReceiptRecord {
  id: EntityId;
  userId: EntityId;
  name: string;
  type: string;
  size: number;
  blob: Blob;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface DebtContact extends SoftDeletableRecord {
  userId: EntityId;
  name: string;
  phone?: string;
  notes?: string;
}

export interface Debt extends SoftDeletableRecord {
  userId: EntityId;
  contactId?: EntityId;
  direction: DebtDirection;
  counterpartyName: string;
  phone?: string;
  productType?: string;
  description?: string;
  notes?: string;
  costPriceMinor?: MoneyMinor;
  originalAmountMinor: MoneyMinor;
  outstandingAmountMinor: MoneyMinor;
  currency: CurrencyCode;
  openedAt: ISODateTime;
  dueDate?: ISODate;
  status: DebtStatus;
  settledAt?: ISODateTime;
  walletId?: EntityId;
  /** Wallet ledger entry created when the debt was opened. */
  openingTransactionId?: EntityId;
  profitCategoryId?: EntityId;
}

export interface DebtPayment extends SoftDeletableRecord {
  debtId: EntityId;
  userId: EntityId;
  amountMinor: MoneyMinor;
  paidAt: ISODateTime;
  walletId?: EntityId;
  /** Principal-recovery ledger entry (wallet in/out, never income/expense). */
  transactionId?: EntityId;
  /** Profit recognition entry (income, or expense for a loss). */
  profitTransactionId?: EntityId;
  principalMinor?: MoneyMinor;
  profitMinor?: MoneyMinor;
  note?: string;
}

export interface Budget extends SoftDeletableRecord {
  userId: EntityId;
  name: string;
  categoryId?: EntityId | undefined;
  walletId?: EntityId | undefined;
  periodType: BudgetPeriod;
  amountMinor: MoneyMinor;
  currency: CurrencyCode;
  startDate: ISODate;
  endDate?: ISODate | undefined;
  rolloverEnabled: boolean;
  isArchived: boolean;
}

export interface RecurringTransaction extends SoftDeletableRecord {
  userId: EntityId;
  walletId: EntityId;
  categoryId?: EntityId;
  destinationWalletId?: EntityId;
  type: TransactionType;
  amountMinor: MoneyMinor;
  currency: CurrencyCode;
  frequency: RecurrenceFrequency;
  interval: number;
  startDate: ISODate;
  nextRunDate: ISODate;
  endDate?: ISODate;
  lastRunDate?: ISODate;
  status: RecurrenceStatus;
  autoPost: boolean;
  note?: string;
}

export interface SavingsGoal extends SoftDeletableRecord {
  userId: EntityId;
  walletId?: EntityId | undefined;
  name: string;
  targetAmountMinor: MoneyMinor;
  currentAmountMinor: MoneyMinor;
  currency: CurrencyCode;
  targetDate?: ISODate | undefined;
  color: string;
  icon?: string | undefined;
  status: SavingsGoalStatus;
  completedAt?: ISODateTime;
}

export interface SavingsGoalContribution extends SoftDeletableRecord {
  userId: EntityId;
  goalId: EntityId;
  amountMinor: MoneyMinor;
  currency: CurrencyCode;
  contributedAt: ISODateTime;
  note?: string;
}
