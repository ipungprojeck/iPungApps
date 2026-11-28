import 'fake-indexeddb/auto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import {
  changePassword,
  disableAppLock,
  isValidAppLockPin,
  setAppLockPin,
  SettingsError,
  updateProfile,
  updateSettings,
  verifyAppLockPin,
} from './settings-service';
import { hashSecret, verifySecret } from './crypto';
import type { AppSettings, User } from '@/types';

const now = '2026-11-28T08:00:00.000Z';

function settings(userId: string): AppSettings {
  return {
    id: 'settings-1',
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

async function seedUser(): Promise<User> {
  const password = await hashSecret('OldPassword123!');
  const user: User = {
    id: 'user-1',
    email: 'user@example.com',
    username: 'user',
    displayName: 'Original Name',
    role: 'owner',
    locale: 'id',
    baseCurrency: 'IDR',
    passwordHash: password.hash,
    passwordSalt: password.salt,
    recoveryCodeHash: 'hash',
    recoveryCodeSalt: 'salt',
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
  await db.users.add(user);
  await db.settings.add(settings(user.id));
  return user;
}

beforeEach(async () => {
  await db.open();
  await Promise.all(db.tables.map((table) => table.clear()));
});

afterAll(() => {
  db.close();
});

describe('settings updates', () => {
  it('patches settings and throws when the row is missing', async () => {
    await seedUser();
    const updated = await updateSettings('user-1', {
      theme: 'dark',
      accentColor: 'emerald',
      firstDayOfWeek: 0,
    });
    expect(updated.theme).toBe('dark');
    expect(updated.accentColor).toBe('emerald');
    expect(updated.firstDayOfWeek).toBe(0);
    expect(updated.updatedAt).not.toBe(now);

    await expect(updateSettings('missing', { theme: 'light' })).rejects.toBeInstanceOf(
      SettingsError,
    );
  });

  it('validates and clears the profile avatar', async () => {
    await seedUser();
    expect(
      await updateProfile('user-1', { displayName: '  New Name  ', avatarUrl: 'data:x' }),
    ).toMatchObject({ displayName: 'New Name', avatarUrl: 'data:x' });

    await expect(updateProfile('user-1', { displayName: 'A' })).rejects.toMatchObject({
      code: 'invalid_name',
    });
    await expect(updateProfile('missing', {})).rejects.toMatchObject({
      code: 'settings_not_found',
    });

    const cleared = await updateProfile('user-1', { avatarUrl: '' });
    expect(cleared).toEqual({ displayName: 'New Name' });
    expect((await db.users.get('user-1'))?.avatarUrl).toBeUndefined();
  });
});

describe('password change', () => {
  it('requires the current password and a strong new password', async () => {
    await seedUser();
    await expect(changePassword('user-1', 'wrong', 'NewPassword123!')).rejects.toMatchObject({
      code: 'invalid_password',
    });
    await expect(changePassword('user-1', 'OldPassword123!', 'short')).rejects.toMatchObject({
      code: 'weak_password',
    });

    await changePassword('user-1', 'OldPassword123!', 'NewPassword123!');
    const user = (await db.users.get('user-1'))!;
    expect(await verifySecret('NewPassword123!', user.passwordHash, user.passwordSalt)).toBe(true);
    expect(await verifySecret('OldPassword123!', user.passwordHash, user.passwordSalt)).toBe(false);
  });
});

describe('app lock PIN', () => {
  it('accepts only 4-8 digit PINs', () => {
    expect(isValidAppLockPin('1234')).toBe(true);
    expect(isValidAppLockPin('12345678')).toBe(true);
    expect(isValidAppLockPin('123')).toBe(false);
    expect(isValidAppLockPin('123456789')).toBe(false);
    expect(isValidAppLockPin('12a4')).toBe(false);
    expect(isValidAppLockPin('')).toBe(false);
  });

  it('stores a salted hash, verifies it, and disables with the correct PIN', async () => {
    await seedUser();
    await expect(setAppLockPin('user-1', '12ab')).rejects.toMatchObject({ code: 'invalid_pin' });
    expect(await verifyAppLockPin('user-1', '1234')).toBe(false);

    const enabled = await setAppLockPin('user-1', '123456');
    expect(enabled.appLockEnabled).toBe(true);
    expect(enabled.appLockPinHash).not.toContain('123456');
    expect(enabled.appLockPinSalt.length).toBeGreaterThan(0);
    expect(await verifyAppLockPin('user-1', '123456')).toBe(true);
    expect(await verifyAppLockPin('user-1', '654321')).toBe(false);
    expect(await verifyAppLockPin('user-1', '123')).toBe(false);

    await expect(disableAppLock('user-1', '000000')).rejects.toMatchObject({
      code: 'invalid_pin',
    });
    const disabled = await disableAppLock('user-1', '123456');
    expect(disabled.appLockEnabled).toBe(false);
    expect(disabled.appLockPinHash).toBe('');
    expect(disabled.appLockPinSalt).toBe('');
    expect(await verifyAppLockPin('user-1', '123456')).toBe(false);
  });

  it('reports a missing settings row as not enabled', async () => {
    await db.open();
    expect(await verifyAppLockPin('missing', '123456')).toBe(false);
  });
});
