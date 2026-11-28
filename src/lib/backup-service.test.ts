import 'fake-indexeddb/auto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import {
  BackupError,
  createBackup,
  deleteAllUserData,
  markBackupExported,
  parseBackup,
  restoreBackup,
  validateBackup,
  type BackupFile,
  type BackupTables,
} from './backup-service';
import type { AppSettings, User, Wallet } from '@/types';

const now = '2026-11-28T08:00:00.000Z';

function user(id: string, overrides: Partial<User> = {}): User {
  return {
    id,
    email: `${id}@example.com`,
    username: id,
    displayName: id === 'user-1' ? 'Bisnis Test' : 'Second User',
    role: 'owner',
    locale: 'id',
    baseCurrency: 'IDR',
    passwordHash: 'hash',
    passwordSalt: 'salt',
    recoveryCodeHash: 'recovery-hash',
    recoveryCodeSalt: 'recovery-salt',
    isActive: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function settings(id: string, userId: string): AppSettings {
  return {
    id,
    userId,
    theme: 'system',
    locale: 'id',
    baseCurrency: 'IDR',
    displayCurrency: 'IDR',
    dateFormat: 'medium',
    firstDayOfWeek: 1,
    numberFormat: 'locale',
    accentColor: 'indigo',
    compactMode: false,
    notificationsEnabled: true,
    dueDateRemindersEnabled: true,
    budgetAlertsEnabled: true,
    biometricLockEnabled: false,
    appLockEnabled: false,
    appLockPinHash: '',
    appLockPinSalt: '',
    idleTimeoutMinutes: 15,
    quickActionIds: [],
    createdAt: now,
    updatedAt: now,
  };
}

function wallet(id: string, userId: string): Wallet {
  return {
    id,
    userId,
    name: 'Cash',
    type: 'cash',
    currency: 'IDR',
    openingBalanceMinor: 100_000,
    color: '#10b981',
    isArchived: false,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
  };
}

function emptyTables(): BackupTables {
  return {
    wallets: [],
    categories: [],
    transactions: [],
    receipts: [],
    savingsGoalContributions: [],
    debts: [],
    debtContacts: [],
    debtPayments: [],
    businessItems: [],
    businessSales: [],
    businessAdjustments: [],
    accountCredentials: [],
    budgets: [],
    recurringTransactions: [],
    savingsGoals: [],
    exchangeRates: [],
  };
}

function backupFile(overrides: Partial<BackupFile> = {}): BackupFile {
  return {
    app: 'iPungApps',
    kind: 'backup',
    version: 1,
    exportedAt: now,
    user: user('user-1'),
    settings: settings('settings-1', 'user-1'),
    vaultMeta: null,
    tables: emptyTables(),
    counts: {},
    ...overrides,
  };
}

beforeEach(async () => {
  await db.open();
  await Promise.all(db.tables.map((table) => table.clear()));
});

afterAll(() => {
  db.close();
});

describe('backup validation', () => {
  it('accepts a well-formed backup file', () => {
    const parsed = validateBackup(JSON.parse(JSON.stringify(backupFile())));
    expect(parsed.app).toBe('iPungApps');
    expect(parsed.tables.wallets).toEqual([]);
  });

  it('rejects malformed JSON and wrong app or version', () => {
    expect(() => parseBackup('{not json')).toThrowError(BackupError);
    try {
      parseBackup('{not json');
    } catch (error) {
      expect((error as BackupError).code).toBe('invalid_json');
    }
    expect(() => validateBackup({ ...backupFile(), app: 'Other' })).toThrowError('invalid_app');
    expect(() => validateBackup({ ...backupFile(), version: 2 })).toThrowError('invalid_version');
  });

  it('rejects missing tables, rows without ids, and malformed vault metadata', () => {
    const missingTable = backupFile() as unknown as Record<string, unknown>;
    delete (missingTable.tables as Record<string, unknown>).wallets;
    expect(() => validateBackup(missingTable)).toThrowError('invalid_structure');

    const rowWithoutId = backupFile();
    rowWithoutId.tables.wallets = [{ name: 'No id' } as unknown as Wallet];
    expect(() => validateBackup(rowWithoutId)).toThrowError('invalid_structure');

    expect(() => validateBackup({ ...backupFile(), vaultMeta: { pin: '123456' } })).toThrowError(
      'invalid_structure',
    );
    expect(() => validateBackup(null)).toThrowError('invalid_structure');
  });
});

describe('backup creation', () => {
  it('captures the user, settings, tables, and counts', async () => {
    await db.users.add(user('user-1'));
    await db.settings.add(settings('settings-1', 'user-1'));
    await db.wallets.add(wallet('wallet-1', 'user-1'));
    await db.wallets.add(wallet('wallet-other', 'user-2'));

    const backup = await createBackup('user-1');

    expect(backup.app).toBe('iPungApps');
    expect(backup.kind).toBe('backup');
    expect(backup.exportedAt).toBe(new Date(backup.exportedAt).toISOString());
    expect(backup.user.id).toBe('user-1');
    expect(backup.settings.userId).toBe('user-1');
    expect(backup.tables.wallets.map((row) => row.id)).toEqual(['wallet-1']);
    expect(backup.counts.wallets).toBe(1);
    expect(backup.counts.transactions).toBe(0);
  });

  it('fails when the user or settings do not exist', async () => {
    await db.users.add(user('user-1'));
    await expect(createBackup('user-1')).rejects.toMatchObject({ code: 'write_failed' });

    await Promise.all(db.tables.map((table) => table.clear()));
    await db.settings.add(settings('settings-1', 'user-1'));
    await expect(createBackup('user-1')).rejects.toMatchObject({ code: 'write_failed' });
  });
});

describe('backup restore', () => {
  it('replaces data for the target user and rewrites ownership', async () => {
    await db.users.add(user('user-2', { email: 'second@example.com' }));
    await db.settings.add(settings('old-settings', 'user-2'));
    await db.wallets.add(wallet('old-wallet', 'user-2'));

    const backup = backupFile({
      tables: {
        ...emptyTables(),
        wallets: [wallet('wallet-1', 'user-1')],
        receipts: [
          {
            id: 'receipt-1',
            userId: 'user-1',
            name: 'receipt.txt',
            type: 'text/plain',
            size: 5,
            blob: 'data:text/plain;base64,aGVsbG8=',
            createdAt: now,
            updatedAt: now,
          },
        ],
      },
      user: user('user-1', { displayName: 'Restored Name', baseCurrency: 'IDR' }),
      settings: settings('backup-settings', 'user-1'),
    });

    await restoreBackup('user-2', backup);

    const wallets = await db.wallets.toArray();
    expect(wallets.map((row) => [row.id, row.userId])).toEqual([['wallet-1', 'user-2']]);

    const receipt = await db.receipts.get('receipt-1');
    expect(receipt?.userId).toBe('user-2');
    expect(receipt?.blob).toBeInstanceOf(Blob);
    expect(await receipt?.blob.text()).toBe('hello');

    const settingsRow = await db.settings.where('userId').equals('user-2').first();
    expect(settingsRow?.id).toBe('backup-settings');
    expect(await db.settings.get('old-settings')).toBeUndefined();

    const restoredUser = await db.users.get('user-2');
    expect(restoredUser?.displayName).toBe('Restored Name');
    expect(await db.wallets.get('old-wallet')).toBeUndefined();
  });

  it('rejects unknown users and malformed receipt blobs without writing data', async () => {
    await expect(restoreBackup('missing-user', backupFile())).rejects.toMatchObject({
      code: 'user_mismatch',
    });

    await db.users.add(user('user-2'));
    const backup = backupFile({
      tables: {
        ...emptyTables(),
        receipts: [
          {
            id: 'receipt-1',
            userId: 'user-1',
            name: 'broken',
            type: 'text/plain',
            size: 1,
            blob: 'not-a-data-url',
            createdAt: now,
            updatedAt: now,
          },
        ],
      },
    });
    await expect(restoreBackup('user-2', backup)).rejects.toMatchObject({
      code: 'invalid_structure',
    });
    expect(await db.receipts.count()).toBe(0);
  });
});

describe('backup housekeeping', () => {
  it('records the last export timestamp', async () => {
    await db.settings.add(settings('settings-1', 'user-1'));
    await markBackupExported('user-1');
    const row = await db.settings.get('settings-1');
    expect(row?.lastBackupAt).toBe(new Date(row?.lastBackupAt ?? '').toISOString());
  });

  it('deletes every user-owned table and the user record', async () => {
    await db.users.add(user('user-1'));
    await db.users.add(user('user-2'));
    await db.settings.add(settings('settings-1', 'user-1'));
    await db.settings.add(settings('settings-2', 'user-2'));
    await db.wallets.add(wallet('wallet-1', 'user-1'));
    await db.wallets.add(wallet('wallet-2', 'user-2'));

    await deleteAllUserData('user-1');

    expect(await db.users.get('user-1')).toBeUndefined();
    expect(await db.users.get('user-2')).toBeDefined();
    expect(await db.wallets.get('wallet-1')).toBeUndefined();
    expect(await db.wallets.get('wallet-2')).toBeDefined();
    expect(await db.settings.get('settings-1')).toBeUndefined();
    expect(await db.settings.get('settings-2')).toBeDefined();
  });
});
