import { db } from '@/db';
import { hashSecret, verifySecret } from '@/lib/crypto';
import { isStrongPassword } from '@/lib/password';
import type { AppSettings } from '@/types';

export type SettingsErrorCode =
  | 'invalid_name'
  | 'invalid_password'
  | 'weak_password'
  | 'invalid_pin'
  | 'pin_too_short'
  | 'settings_not_found';

export class SettingsError extends Error {
  constructor(public readonly code: SettingsErrorCode) {
    super(code);
    this.name = 'SettingsError';
  }
}

export type SettingsPatch = Partial<Omit<AppSettings, 'id' | 'userId' | 'createdAt'>>;

export const APP_LOCK_PIN_MIN_LENGTH = 4;
export const APP_LOCK_PIN_MAX_LENGTH = 8;
const APP_LOCK_PIN_PATTERN = /^\d{4,8}$/;

export function isValidAppLockPin(pin: string): boolean {
  return APP_LOCK_PIN_PATTERN.test(pin);
}

export async function updateSettings(userId: string, patch: SettingsPatch): Promise<AppSettings> {
  const now = new Date().toISOString();
  await db.settings
    .where('userId')
    .equals(userId)
    .modify({ ...patch, updatedAt: now });
  const settings = await db.settings.where('userId').equals(userId).first();
  if (!settings) throw new SettingsError('settings_not_found');
  return settings;
}

export interface ProfilePatch {
  displayName?: string;
  avatarUrl?: string;
}

export async function updateProfile(
  userId: string,
  patch: ProfilePatch,
): Promise<{ displayName: string; avatarUrl?: string }> {
  const user = await db.users.get(userId);
  if (!user) throw new SettingsError('settings_not_found');
  const displayName = patch.displayName?.trim() ?? user.displayName;
  if (displayName.length < 2) throw new SettingsError('invalid_name');
  const now = new Date().toISOString();
  const update: Partial<typeof user> = { displayName, updatedAt: now };
  if (patch.avatarUrl) update.avatarUrl = patch.avatarUrl;
  await db.users.update(userId, update);
  if (patch.avatarUrl === '') {
    await db.users
      .where('id')
      .equals(userId)
      .modify((record) => {
        delete record.avatarUrl;
      });
  }
  const avatarUrl = patch.avatarUrl !== undefined ? patch.avatarUrl : (user.avatarUrl ?? '');
  return avatarUrl ? { displayName, avatarUrl } : { displayName };
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const user = await db.users.get(userId);
  if (!user?.isActive) throw new SettingsError('settings_not_found');
  const valid = await verifySecret(currentPassword, user.passwordHash, user.passwordSalt);
  if (!valid) throw new SettingsError('invalid_password');
  if (!isStrongPassword(newPassword)) throw new SettingsError('weak_password');
  const password = await hashSecret(newPassword);
  await db.users.update(userId, {
    passwordHash: password.hash,
    passwordSalt: password.salt,
    updatedAt: new Date().toISOString(),
  });
}

export async function verifyAccountPassword(userId: string, password: string): Promise<boolean> {
  const user = await db.users.get(userId);
  if (!user?.isActive || !password) return false;
  return verifySecret(password, user.passwordHash, user.passwordSalt);
}

/** Resets the app lock with the account password instead of the forgotten PIN. */
export async function resetAppLockWithPassword(
  userId: string,
  password: string,
): Promise<AppSettings> {
  if (!(await verifyAccountPassword(userId, password))) {
    throw new SettingsError('invalid_password');
  }
  return updateSettings(userId, {
    appLockEnabled: false,
    appLockPinHash: '',
    appLockPinSalt: '',
    biometricLockEnabled: false,
    biometricCredentialId: '',
  });
}

export async function setAppLockPin(userId: string, pin: string): Promise<AppSettings> {
  if (!isValidAppLockPin(pin)) throw new SettingsError('invalid_pin');
  const { hash, salt } = await hashSecret(pin);
  return updateSettings(userId, {
    appLockEnabled: true,
    appLockPinHash: hash,
    appLockPinSalt: salt,
  });
}

export async function verifyAppLockPin(userId: string, pin: string): Promise<boolean> {
  const settings = await db.settings.where('userId').equals(userId).first();
  if (!settings?.appLockEnabled || !settings.appLockPinHash || !settings.appLockPinSalt) {
    return false;
  }
  if (!isValidAppLockPin(pin)) return false;
  return verifySecret(pin, settings.appLockPinHash, settings.appLockPinSalt);
}

export async function disableAppLock(userId: string, pin: string): Promise<AppSettings> {
  const valid = await verifyAppLockPin(userId, pin);
  if (!valid) throw new SettingsError('invalid_pin');
  return updateSettings(userId, {
    appLockEnabled: false,
    appLockPinHash: '',
    appLockPinSalt: '',
  });
}
