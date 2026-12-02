import 'fake-indexeddb/auto';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db';
import type { AppSettings } from '@/types';
import { saveBalanceHiddenPreference } from './balance-privacy';
import { useBalancePrivacyStore } from '@/store/balancePrivacyStore';

const now = '2026-12-01T00:00:00.000Z';

function createStorage() {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => values.delete(key),
    setItem: (key: string, value: string) => values.set(key, String(value)),
  } as Storage;
}

function settings(userId: string, hideBalance = false): AppSettings {
  return {
    id: `settings-${userId}`,
    userId,
    privacy: { hideBalance },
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
    idleTimeoutMinutes: 0,
    quickActionIds: [],
    createdAt: now,
    updatedAt: now,
  };
}

const storage = createStorage();

beforeEach(async () => {
  vi.stubGlobal('window', { localStorage: storage });
  storage.clear();
  useBalancePrivacyStore.getState().clearUser();
  await db.open();
  await Promise.all(db.tables.map((table) => table.clear()));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(() => {
  db.close();
});

describe('balance privacy preference', () => {
  it('defaults visible and stays selected through navigation and reload', async () => {
    const userSettings = settings('user-a');
    await db.settings.add(userSettings);

    expect(useBalancePrivacyStore.getState().hydrateForUser('user-a', undefined)).toBe(false);
    await saveBalanceHiddenPreference('user-a', true);
    expect(useBalancePrivacyStore.getState().hideBalance).toBe(true);

    useBalancePrivacyStore.getState().setForUser('user-a', true);
    expect(useBalancePrivacyStore.getState().hideBalance).toBe(true);

    useBalancePrivacyStore.getState().clearUser();
    const restoredSettings = (await db.settings.get(userSettings.id))!;
    expect(
      useBalancePrivacyStore
        .getState()
        .hydrateForUser('user-a', restoredSettings.privacy?.hideBalance),
    ).toBe(true);
    expect(storage.getItem('ipungapps-balance-hidden:user-a')).toBe('1');
  });

  it('keeps preferences isolated between local profiles', async () => {
    await db.settings.bulkAdd([settings('user-a'), settings('user-b')]);
    useBalancePrivacyStore.getState().hydrateForUser('user-a', false);
    await saveBalanceHiddenPreference('user-a', true);

    useBalancePrivacyStore.getState().hydrateForUser('user-b', false);
    expect(useBalancePrivacyStore.getState().hideBalance).toBe(false);
    useBalancePrivacyStore.getState().hydrateForUser('user-a', true);
    expect(useBalancePrivacyStore.getState().hideBalance).toBe(true);
  });

  it('migrates the previous device preference for existing profiles', () => {
    storage.setItem('ipungapps-balance-hidden', '0');
    expect(useBalancePrivacyStore.getState().hydrateForUser('existing-user')).toBe(true);
    expect(storage.getItem('ipungapps-balance-hidden:existing-user')).toBe('1');
    expect(storage.getItem('ipungapps-balance-hidden')).toBeNull();
  });

  it('migrates the previous show preference as visible', () => {
    storage.setItem('ipungapps-balance-hidden', '1');
    expect(useBalancePrivacyStore.getState().hydrateForUser('existing-user')).toBe(false);
    expect(storage.getItem('ipungapps-balance-hidden:existing-user')).toBe('0');
  });

  it('handles unavailable localStorage without logging console errors', () => {
    const error = vi.spyOn(console, 'error');
    vi.stubGlobal('window', {
      get localStorage(): Storage {
        throw new Error('Storage access denied');
      },
    });

    expect(() => useBalancePrivacyStore.getState().hydrateForUser('user-a')).not.toThrow();
    expect(() => useBalancePrivacyStore.getState().setForUser('user-a', true)).not.toThrow();
    expect(error).not.toHaveBeenCalled();
  });
});
