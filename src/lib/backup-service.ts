import { db } from '@/db';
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
  ReceiptRecord,
  RecurringTransaction,
  SavingsGoal,
  SavingsGoalContribution,
  Transaction,
  User,
  VaultMeta,
  Wallet,
} from '@/types';

export const BACKUP_VERSION = 1;

export interface BackupReceipt extends Omit<ReceiptRecord, 'blob'> {
  /** Base64 data URL of the original receipt blob. */
  blob: string;
}

export interface BackupTables {
  wallets: Wallet[];
  categories: Category[];
  transactions: Transaction[];
  receipts: BackupReceipt[];
  savingsGoalContributions: SavingsGoalContribution[];
  debts: Debt[];
  debtContacts: DebtContact[];
  debtPayments: DebtPayment[];
  businessItems: BusinessItem[];
  businessSales: BusinessSale[];
  businessAdjustments: BusinessAdjustment[];
  accountCredentials: AccountCredential[];
  budgets: Budget[];
  recurringTransactions: RecurringTransaction[];
  savingsGoals: SavingsGoal[];
  exchangeRates: ExchangeRateRecord[];
}

export interface BackupFile {
  app: 'iPungApps';
  kind: 'backup';
  version: number;
  exportedAt: string;
  user: User;
  settings: AppSettings;
  vaultMeta: VaultMeta | null;
  tables: BackupTables;
  counts: Record<string, number>;
}

export type BackupErrorCode =
  | 'invalid_json'
  | 'invalid_app'
  | 'invalid_version'
  | 'invalid_structure'
  | 'user_mismatch'
  | 'write_failed';

export class BackupError extends Error {
  constructor(public readonly code: BackupErrorCode) {
    super(code);
    this.name = 'BackupError';
  }
}

const tableNames: Array<keyof BackupTables> = [
  'wallets',
  'categories',
  'transactions',
  'receipts',
  'savingsGoalContributions',
  'debts',
  'debtContacts',
  'debtPayments',
  'businessItems',
  'businessSales',
  'businessAdjustments',
  'accountCredentials',
  'budgets',
  'recurringTransactions',
  'savingsGoals',
  'exchangeRates',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasStringId(value: unknown): boolean {
  return isRecord(value) && typeof value.id === 'string' && value.id.length > 0;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^;,]*);base64,(.*)$/.exec(dataUrl);
  if (!match) throw new BackupError('invalid_structure');
  const type = match[1] || 'application/octet-stream';
  const binary = atob(match[2] ?? '');
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type });
}

export async function createBackup(userId: string): Promise<BackupFile> {
  const user = await db.users.get(userId);
  const settings = await db.settings.where('userId').equals(userId).first();
  if (!user || !settings) throw new BackupError('write_failed');
  const [
    wallets,
    categories,
    transactions,
    receipts,
    savingsGoalContributions,
    debts,
    debtContacts,
    debtPayments,
    businessItems,
    businessSales,
    businessAdjustments,
    accountCredentials,
    budgets,
    recurringTransactions,
    savingsGoals,
    exchangeRates,
    vaultMeta,
  ] = await Promise.all([
    db.wallets.where('userId').equals(userId).toArray(),
    db.categories.where('userId').equals(userId).toArray(),
    db.transactions.where('userId').equals(userId).toArray(),
    db.receipts.where('userId').equals(userId).toArray(),
    db.savingsGoalContributions.where('userId').equals(userId).toArray(),
    db.debts.where('userId').equals(userId).toArray(),
    db.debtContacts.where('userId').equals(userId).toArray(),
    db.debtPayments.where('userId').equals(userId).toArray(),
    db.businessItems.where('userId').equals(userId).toArray(),
    db.businessSales.where('userId').equals(userId).toArray(),
    db.businessAdjustments.where('userId').equals(userId).toArray(),
    db.accountCredentials.where('userId').equals(userId).toArray(),
    db.budgets.where('userId').equals(userId).toArray(),
    db.recurringTransactions.where('userId').equals(userId).toArray(),
    db.savingsGoals.where('userId').equals(userId).toArray(),
    db.exchangeRates.where('userId').equals(userId).toArray(),
    db.vaultMeta.get(userId),
  ]);

  const backupReceipts: BackupReceipt[] = [];
  for (const receipt of receipts) {
    backupReceipts.push({ ...receipt, blob: await blobToDataUrl(receipt.blob) });
  }

  const tables: BackupTables = {
    wallets,
    categories,
    transactions,
    receipts: backupReceipts,
    savingsGoalContributions,
    debts,
    debtContacts,
    debtPayments,
    businessItems,
    businessSales,
    businessAdjustments,
    accountCredentials,
    budgets,
    recurringTransactions,
    savingsGoals,
    exchangeRates,
  };

  return {
    app: 'iPungApps',
    kind: 'backup',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    user,
    settings,
    vaultMeta: vaultMeta ?? null,
    tables,
    counts: Object.fromEntries(tableNames.map((name) => [name, tables[name].length])),
  };
}

export function parseBackup(raw: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new BackupError('invalid_json');
  }
  return validateBackup(data);
}

export function validateBackup(data: unknown): BackupFile {
  if (!isRecord(data)) throw new BackupError('invalid_structure');
  if (data.app !== 'iPungApps' || data.kind !== 'backup') throw new BackupError('invalid_app');
  if (data.version !== BACKUP_VERSION) throw new BackupError('invalid_version');
  if (!hasStringId(data.user)) throw new BackupError('invalid_structure');
  if (!isRecord(data.settings) || !hasStringId(data.settings)) {
    throw new BackupError('invalid_structure');
  }
  if (!isRecord(data.tables)) throw new BackupError('invalid_structure');
  for (const name of tableNames) {
    const rows = data.tables[name];
    if (!Array.isArray(rows) || !rows.every(hasStringId)) {
      throw new BackupError('invalid_structure');
    }
  }
  const vaultMeta = data.vaultMeta;
  if (vaultMeta !== null && (!isRecord(vaultMeta) || !hasStringId(vaultMeta))) {
    throw new BackupError('invalid_structure');
  }
  return data as unknown as BackupFile;
}

function mapToUser<T extends { userId: string }>(rows: readonly T[], userId: string): T[] {
  return rows.map((row) => ({ ...row, userId }));
}

export async function restoreBackup(userId: string, backup: BackupFile): Promise<void> {
  const currentUser = await db.users.get(userId);
  if (!currentUser) throw new BackupError('user_mismatch');

  let receipts: ReceiptRecord[];
  try {
    receipts = backup.tables.receipts.map((receipt) => ({
      ...receipt,
      userId,
      blob: dataUrlToBlob(receipt.blob),
    }));
  } catch {
    throw new BackupError('invalid_structure');
  }

  const settings: AppSettings = { ...backup.settings, userId };

  try {
    await db.transaction(
      'rw',
      [
        db.wallets,
        db.categories,
        db.transactions,
        db.receipts,
        db.savingsGoalContributions,
        db.debts,
        db.debtContacts,
        db.debtPayments,
        db.businessItems,
        db.businessSales,
        db.businessAdjustments,
        db.accountCredentials,
        db.budgets,
        db.recurringTransactions,
        db.savingsGoals,
        db.exchangeRates,
        db.settings,
        db.vaultMeta,
        db.users,
      ],
      async () => {
        await Promise.all([
          db.wallets.where('userId').equals(userId).delete(),
          db.categories.where('userId').equals(userId).delete(),
          db.transactions.where('userId').equals(userId).delete(),
          db.receipts.where('userId').equals(userId).delete(),
          db.savingsGoalContributions.where('userId').equals(userId).delete(),
          db.debts.where('userId').equals(userId).delete(),
          db.debtContacts.where('userId').equals(userId).delete(),
          db.debtPayments.where('userId').equals(userId).delete(),
          db.businessItems.where('userId').equals(userId).delete(),
          db.businessSales.where('userId').equals(userId).delete(),
          db.businessAdjustments.where('userId').equals(userId).delete(),
          db.accountCredentials.where('userId').equals(userId).delete(),
          db.budgets.where('userId').equals(userId).delete(),
          db.recurringTransactions.where('userId').equals(userId).delete(),
          db.savingsGoals.where('userId').equals(userId).delete(),
          db.exchangeRates.where('userId').equals(userId).delete(),
          db.settings.where('userId').equals(userId).delete(),
          db.vaultMeta.delete(userId),
        ]);

        await db.wallets.bulkPut(mapToUser(backup.tables.wallets, userId));
        await db.categories.bulkPut(mapToUser(backup.tables.categories, userId));
        await db.transactions.bulkPut(mapToUser(backup.tables.transactions, userId));
        await db.receipts.bulkPut(receipts);
        await db.savingsGoalContributions.bulkPut(
          mapToUser(backup.tables.savingsGoalContributions, userId),
        );
        await db.debts.bulkPut(mapToUser(backup.tables.debts, userId));
        await db.debtContacts.bulkPut(mapToUser(backup.tables.debtContacts, userId));
        await db.debtPayments.bulkPut(mapToUser(backup.tables.debtPayments, userId));
        await db.businessItems.bulkPut(mapToUser(backup.tables.businessItems, userId));
        await db.businessSales.bulkPut(mapToUser(backup.tables.businessSales, userId));
        await db.businessAdjustments.bulkPut(mapToUser(backup.tables.businessAdjustments, userId));
        await db.accountCredentials.bulkPut(mapToUser(backup.tables.accountCredentials, userId));
        await db.budgets.bulkPut(mapToUser(backup.tables.budgets, userId));
        await db.recurringTransactions.bulkPut(
          mapToUser(backup.tables.recurringTransactions, userId),
        );
        await db.savingsGoals.bulkPut(mapToUser(backup.tables.savingsGoals, userId));
        await db.exchangeRates.bulkPut(mapToUser(backup.tables.exchangeRates, userId));
        await db.settings.put(settings);
        if (backup.vaultMeta) {
          await db.vaultMeta.put({ ...backup.vaultMeta, id: userId, userId });
        }
        await db.users.update(userId, {
          displayName: backup.user.displayName,
          ...(backup.user.avatarUrl ? { avatarUrl: backup.user.avatarUrl } : {}),
          baseCurrency: backup.user.baseCurrency,
          locale: backup.user.locale,
          updatedAt: new Date().toISOString(),
        });
      },
    );
  } catch (error) {
    if (error instanceof BackupError) throw error;
    throw new BackupError('write_failed');
  }
}

export async function markBackupExported(userId: string): Promise<void> {
  const now = new Date().toISOString();
  await db.settings.where('userId').equals(userId).modify({ lastBackupAt: now, updatedAt: now });
}

export async function deleteAllUserData(userId: string): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.wallets,
      db.categories,
      db.transactions,
      db.receipts,
      db.savingsGoalContributions,
      db.debts,
      db.debtContacts,
      db.debtPayments,
      db.businessItems,
      db.businessSales,
      db.businessAdjustments,
      db.accountCredentials,
      db.budgets,
      db.recurringTransactions,
      db.savingsGoals,
      db.exchangeRates,
      db.settings,
      db.vaultMeta,
      db.users,
    ],
    async () => {
      await Promise.all([
        db.wallets.where('userId').equals(userId).delete(),
        db.categories.where('userId').equals(userId).delete(),
        db.transactions.where('userId').equals(userId).delete(),
        db.receipts.where('userId').equals(userId).delete(),
        db.savingsGoalContributions.where('userId').equals(userId).delete(),
        db.debts.where('userId').equals(userId).delete(),
        db.debtContacts.where('userId').equals(userId).delete(),
        db.debtPayments.where('userId').equals(userId).delete(),
        db.businessItems.where('userId').equals(userId).delete(),
        db.businessSales.where('userId').equals(userId).delete(),
        db.businessAdjustments.where('userId').equals(userId).delete(),
        db.accountCredentials.where('userId').equals(userId).delete(),
        db.budgets.where('userId').equals(userId).delete(),
        db.recurringTransactions.where('userId').equals(userId).delete(),
        db.savingsGoals.where('userId').equals(userId).delete(),
        db.exchangeRates.where('userId').equals(userId).delete(),
        db.settings.where('userId').equals(userId).delete(),
        db.vaultMeta.delete(userId),
        db.users.delete(userId),
      ]);
    },
  );
}
