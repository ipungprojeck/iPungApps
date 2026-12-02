import Dexie, { type Table } from 'dexie';
import type {
  AccountCredential,
  AppSettings,
  Budget,
  BusinessAdjustment,
  BusinessItem,
  BusinessSale,
  Category,
  Debt,
  DebtContact,
  DebtPayment,
  ExchangeRateRecord,
  RecurringTransaction,
  ReceiptRecord,
  SavingsGoal,
  SavingsGoalContribution,
  Transaction,
  User,
  VaultMeta,
  Wallet,
} from '@/types';

export class AppDatabase extends Dexie {
  users!: Table<User, string>;
  wallets!: Table<Wallet, string>;
  categories!: Table<Category, string>;
  transactions!: Table<Transaction, string>;
  receipts!: Table<ReceiptRecord, string>;
  savingsGoalContributions!: Table<SavingsGoalContribution, string>;
  debts!: Table<Debt, string>;
  debtContacts!: Table<DebtContact, string>;
  debtPayments!: Table<DebtPayment, string>;
  businessItems!: Table<BusinessItem, string>;
  businessSales!: Table<BusinessSale, string>;
  businessAdjustments!: Table<BusinessAdjustment, string>;
  accountCredentials!: Table<AccountCredential, string>;
  vaultMeta!: Table<VaultMeta, string>;
  budgets!: Table<Budget, string>;
  recurringTransactions!: Table<RecurringTransaction, string>;
  savingsGoals!: Table<SavingsGoal, string>;
  settings!: Table<AppSettings, string>;
  exchangeRates!: Table<ExchangeRateRecord, string>;

  constructor() {
    super('ipungapps');

    this.version(1).stores({
      users: 'id, &email, createdAt, updatedAt',
      wallets: 'id, userId, currency, createdAt, updatedAt',
      categories: 'id, userId, [userId+kind], parentId, createdAt, updatedAt',
      transactions:
        'id, userId, walletId, categoryId, [userId+occurredAt], [walletId+occurredAt], type, status, transferGroupId, recurringTransactionId, businessSaleId, *tags, createdAt, updatedAt',
      debts: 'id, userId, [userId+status], direction, dueDate, openedAt, createdAt, updatedAt',
      debtPayments:
        'id, debtId, userId, [debtId+paidAt], walletId, transactionId, paidAt, createdAt, updatedAt',
      businessItems: 'id, userId, [userId+status], platform, accountType, createdAt, updatedAt',
      businessSales:
        'id, userId, businessItemId, [userId+soldAt], walletId, transactionId, soldAt, createdAt, updatedAt',
      accountCredentials:
        'id, userId, businessItemId, serviceName, lastUsedAt, createdAt, updatedAt',
      budgets:
        'id, userId, categoryId, walletId, [userId+periodType], startDate, endDate, createdAt, updatedAt',
      recurringTransactions:
        'id, userId, walletId, categoryId, [userId+status], nextRunDate, startDate, createdAt, updatedAt',
      savingsGoals: 'id, userId, walletId, [userId+status], targetDate, createdAt, updatedAt',
      settings: 'id, &userId, updatedAt',
    });

    this.version(2).stores({
      users: 'id, &email, &username, createdAt, updatedAt',
    });

    this.version(3).stores({
      exchangeRates: 'id, &[userId+quoteCurrency], userId, baseCurrency, updatedAt',
    });

    this.version(4).stores({
      transactions:
        'id, userId, walletId, categoryId, [userId+occurredAt], [walletId+occurredAt], type, status, transferGroupId, transferLeg, receiptId, recurringTransactionId, recurringOccurrenceDate, [userId+recurringTransactionId+recurringOccurrenceDate], businessSaleId, *tags, createdAt, updatedAt',
      receipts: 'id, userId, createdAt, updatedAt',
      savingsGoalContributions:
        'id, userId, goalId, [goalId+contributedAt], contributedAt, createdAt, updatedAt',
    });

    this.version(5).stores({
      debts:
        'id, userId, contactId, [userId+status], [userId+contactId], direction, dueDate, openedAt, createdAt, updatedAt',
      debtContacts: 'id, userId, [userId+name], name, createdAt, updatedAt',
      debtPayments:
        'id, debtId, userId, [debtId+paidAt], [userId+debtId], walletId, transactionId, paidAt, createdAt, updatedAt',
      transactions:
        'id, userId, walletId, categoryId, [userId+occurredAt], [walletId+occurredAt], type, status, transferGroupId, transferLeg, receiptId, recurringTransactionId, recurringOccurrenceDate, [userId+recurringTransactionId+recurringOccurrenceDate], businessSaleId, debtId, debtPaymentId, *tags, createdAt, updatedAt',
    });

    this.version(6).stores({
      businessItems:
        'id, userId, [userId+status], platform, supplier, [userId+platform], buyDate, createdAt, updatedAt',
      businessSales:
        'id, userId, businessItemId, [userId+soldAt], [userId+paymentStatus], walletId, transactionId, debtId, soldAt, createdAt, updatedAt',
      businessAdjustments:
        'id, userId, saleId, [userId+saleId], kind, occurredAt, createdAt, updatedAt',
      accountCredentials: 'id, userId, businessItemId, createdAt, updatedAt',
      vaultMeta: 'id, userId, updatedAt',
    });

    // Debt ledger links (opening entry + profit split). Index-only change: existing
    // records are left untouched; missing opening entries are backfilled via the
    // user-confirmed migration dialog.
    this.version(7).stores({
      debts:
        'id, userId, contactId, [userId+status], [userId+contactId], direction, dueDate, openedAt, walletId, openingTransactionId, createdAt, updatedAt',
      debtPayments:
        'id, debtId, userId, [debtId+paidAt], [userId+debtId], walletId, transactionId, profitTransactionId, paidAt, createdAt, updatedAt',
      transactions:
        'id, userId, walletId, categoryId, [userId+occurredAt], [walletId+occurredAt], type, status, transferGroupId, transferLeg, receiptId, recurringTransactionId, recurringOccurrenceDate, [userId+recurringTransactionId+recurringOccurrenceDate], businessSaleId, debtId, debtPaymentId, [userId+debtId], *tags, createdAt, updatedAt',
    });

    this.version(8)
      .stores({
        businessItems:
          'id, userId, [userId+status], platform, supplier, [userId+platform], buyDate, purchaseTransactionId, createdAt, updatedAt',
        transactions:
          'id, userId, walletId, categoryId, [userId+occurredAt], [walletId+occurredAt], type, status, transferGroupId, transferLeg, receiptId, recurringTransactionId, recurringOccurrenceDate, [userId+recurringTransactionId+recurringOccurrenceDate], businessSaleId, businessItemId, debtId, debtPaymentId, [userId+debtId], *tags, createdAt, updatedAt',
      })
      .upgrade(async (transaction) => {
        const items = await transaction.table('businessItems').toArray();
        await transaction.table('businessItems').bulkPut(
          items.map((item) => ({
            ...item,
            accountingMigrationRequired: !item.purchaseTransactionId,
          })),
        );
      });
  }
}

export const db = new AppDatabase();
