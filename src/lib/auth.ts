import { db } from '@/db';
import type { AppSettings, AuthUser, Category, ThemePreference, User, Wallet } from '@/types';
import { isSupportedCurrency } from './currency';
import {
  defaultCategorySeeds,
  defaultWalletSeeds,
  ensureDebtProfitCategory,
  migrateDefaultLabels,
} from './defaults';
import { createStarterRateRecords, ensureExchangeRates } from './exchange-rates';
import { defaultQuickActionIds } from './quick-actions';
import { readBalanceHiddenPreference } from '@/store/balancePrivacyStore';
import {
  generateRecoveryCode,
  hashRecoveryCode,
  hashSecret,
  normalizeRecoveryCode,
  verifySecret,
} from './crypto';

export type AuthErrorCode =
  | 'email_taken'
  | 'username_taken'
  | 'invalid_credentials'
  | 'inactive_account'
  | 'invalid_recovery';

export class AuthError extends Error {
  constructor(public readonly code: AuthErrorCode) {
    super(code);
    this.name = 'AuthError';
  }
}

export interface RegisterInput {
  name: string;
  email: string;
  username: string;
  password: string;
  locale: string;
  baseCurrency?: string;
  theme: ThemePreference;
}

export interface AuthResult {
  user: AuthUser;
  settings: AppSettings;
}

export interface RecoveryResult extends AuthResult {
  recoveryCode: string;
}

export interface RegisterResult extends AuthResult {
  recoveryCode: string;
}

function createId(): string {
  return crypto.randomUUID();
}

function toAuthUser(user: User): AuthUser {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    locale: user.locale,
    baseCurrency: user.baseCurrency,
    ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
    ...(user.lastLoginAt ? { lastLoginAt: user.lastLoginAt } : {}),
  };
}

function defaultSettings(
  user: Pick<User, 'id' | 'locale' | 'baseCurrency'>,
  theme: ThemePreference,
): AppSettings {
  const now = new Date().toISOString();
  return {
    id: createId(),
    userId: user.id,
    privacy: { hideBalance: false },
    theme,
    locale: user.locale,
    baseCurrency: user.baseCurrency,
    displayCurrency: user.baseCurrency,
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
    appLockDelayMinutes: 0,
    idleTimeoutMinutes: 0,
    vaultAutoLockMinutes: 5,
    sessionDefaultsVersion: 2,
    quickActionIds: [...defaultQuickActionIds],
    createdAt: now,
    updatedAt: now,
  };
}

const SESSION_DEFAULTS_VERSION = 2;

async function ensureSettings(
  user: Pick<User, 'id' | 'locale' | 'baseCurrency'>,
  theme: ThemePreference = 'system',
): Promise<AppSettings> {
  const existing = await db.settings.where('userId').equals(user.id).first();
  let settings: AppSettings;
  if (existing) {
    // Version 1 shipped a 15-minute idle timeout. Version 2 defaults every profile to
    // "Never" without touching any other stored preference.
    const migrateSessionDefaults =
      (existing.sessionDefaultsVersion ?? 1) < SESSION_DEFAULTS_VERSION;
    const hideBalance =
      existing.privacy?.hideBalance ?? readBalanceHiddenPreference(user.id) ?? false;
    settings = {
      ...existing,
      privacy: { ...existing.privacy, hideBalance },
      locale: user.locale,
      baseCurrency: user.baseCurrency,
      displayCurrency: existing.displayCurrency ?? existing.baseCurrency,
      dateFormat: existing.dateFormat ?? 'medium',
      numberFormat: existing.numberFormat ?? 'locale',
      accentColor: existing.accentColor ?? 'indigo',
      dueDateRemindersEnabled: existing.dueDateRemindersEnabled ?? true,
      budgetAlertsEnabled: existing.budgetAlertsEnabled ?? true,
      appLockEnabled: existing.appLockEnabled ?? false,
      appLockPinHash: existing.appLockPinHash ?? '',
      appLockPinSalt: existing.appLockPinSalt ?? '',
      appLockDelayMinutes: existing.appLockDelayMinutes ?? 0,
      idleTimeoutMinutes: migrateSessionDefaults ? 0 : (existing.idleTimeoutMinutes ?? 0),
      vaultAutoLockMinutes: existing.vaultAutoLockMinutes ?? 5,
      sessionDefaultsVersion: SESSION_DEFAULTS_VERSION,
      quickActionIds: existing.quickActionIds ?? [...defaultQuickActionIds],
    };
    if (
      settings.locale !== existing.locale ||
      settings.baseCurrency !== existing.baseCurrency ||
      settings.displayCurrency !== existing.displayCurrency ||
      settings.dateFormat !== existing.dateFormat ||
      settings.numberFormat !== existing.numberFormat ||
      settings.accentColor !== existing.accentColor ||
      settings.dueDateRemindersEnabled !== existing.dueDateRemindersEnabled ||
      settings.budgetAlertsEnabled !== existing.budgetAlertsEnabled ||
      settings.appLockEnabled !== existing.appLockEnabled ||
      settings.appLockPinHash !== existing.appLockPinHash ||
      settings.appLockPinSalt !== existing.appLockPinSalt ||
      settings.appLockDelayMinutes !== existing.appLockDelayMinutes ||
      settings.idleTimeoutMinutes !== existing.idleTimeoutMinutes ||
      settings.vaultAutoLockMinutes !== existing.vaultAutoLockMinutes ||
      settings.sessionDefaultsVersion !== existing.sessionDefaultsVersion ||
      settings.quickActionIds !== existing.quickActionIds ||
      settings.privacy?.hideBalance !== existing.privacy?.hideBalance
    ) {
      await db.settings.put(settings);
    }
  } else {
    settings = defaultSettings(user, theme);
    await db.settings.add(settings);
  }
  await ensureExchangeRates(user.id, user.baseCurrency);
  await migrateDefaultLabels(user.id);
  await ensureDebtProfitCategory(user.id);
  return settings;
}

async function seedUserData(user: User, theme: ThemePreference): Promise<void> {
  const now = new Date().toISOString();
  const wallets: Wallet[] = defaultWalletSeeds.map((seed) => ({
    ...seed,
    id: createId(),
    userId: user.id,
    currency: user.baseCurrency,
    openingBalanceMinor: 0,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  }));

  const categories: Category[] = defaultCategorySeeds.map((seed) => ({
    ...seed,
    id: createId(),
    userId: user.id,
    isSystem: true,
    createdAt: now,
    updatedAt: now,
  }));

  await db.wallets.bulkAdd(wallets);
  await db.categories.bulkAdd(categories);
  await db.settings.add(defaultSettings(user, theme));
  await db.exchangeRates.bulkAdd(createStarterRateRecords(user.id, user.baseCurrency, now));
}

async function findUser(identifier: string): Promise<User | undefined> {
  const normalized = identifier.trim().toLowerCase();
  const byEmail = await db.users.where('email').equals(normalized).first();
  if (byEmail) return byEmail;
  return db.users.where('username').equals(normalized).first();
}

export async function registerUser(input: RegisterInput): Promise<RegisterResult> {
  const email = input.email.trim().toLowerCase();
  const username = input.username.trim().toLowerCase();
  const existingEmail = await db.users.where('email').equals(email).first();
  if (existingEmail) throw new AuthError('email_taken');
  const existingUsername = await db.users.where('username').equals(username).first();
  if (existingUsername) throw new AuthError('username_taken');

  const recoveryCode = generateRecoveryCode();
  const [password, recovery] = await Promise.all([
    hashSecret(input.password),
    hashRecoveryCode(recoveryCode),
  ]);
  const now = new Date().toISOString();
  const baseCurrency = input.baseCurrency ?? 'IDR';
  if (!isSupportedCurrency(baseCurrency)) throw new AuthError('invalid_credentials');
  const user: User = {
    id: createId(),
    email,
    username,
    displayName: input.name.trim(),
    role: 'owner',
    locale: input.locale,
    baseCurrency,
    passwordHash: password.hash,
    passwordSalt: password.salt,
    recoveryCodeHash: recovery.hash,
    recoveryCodeSalt: recovery.salt,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };

  await db.transaction(
    'rw',
    db.users,
    db.wallets,
    db.categories,
    db.settings,
    db.exchangeRates,
    async () => {
      const duplicateEmail = await db.users.where('email').equals(email).first();
      if (duplicateEmail) throw new AuthError('email_taken');
      const duplicateUsername = await db.users.where('username').equals(username).first();
      if (duplicateUsername) throw new AuthError('username_taken');
      await db.users.add(user);
      await seedUserData(user, input.theme);
    },
  );

  return {
    user: toAuthUser(user),
    settings: await ensureSettings(user, input.theme),
    recoveryCode,
  };
}

export async function loginUser(identifier: string, password: string): Promise<AuthResult> {
  const user = await findUser(identifier);
  if (!user || !user.isActive) throw new AuthError('invalid_credentials');
  const validPassword = await verifySecret(password, user.passwordHash, user.passwordSalt);
  if (!validPassword) throw new AuthError('invalid_credentials');

  const lastLoginAt = new Date().toISOString();
  await db.users.update(user.id, { lastLoginAt, updatedAt: lastLoginAt });
  const settings = await ensureSettings(user);
  return {
    user: toAuthUser({ ...user, lastLoginAt }),
    settings,
  };
}

export async function resetPassword(input: {
  identifier: string;
  recoveryCode: string;
  password: string;
}): Promise<RecoveryResult> {
  const user = await findUser(input.identifier);
  if (!user || !user.isActive) throw new AuthError('invalid_recovery');
  const normalizedCode = normalizeRecoveryCode(input.recoveryCode);
  if (!normalizedCode) throw new AuthError('invalid_recovery');
  const validRecovery = await verifySecret(
    normalizedCode,
    user.recoveryCodeHash,
    user.recoveryCodeSalt,
  );
  if (!validRecovery) throw new AuthError('invalid_recovery');

  const recoveryCode = generateRecoveryCode();
  const [password, recovery] = await Promise.all([
    hashSecret(input.password),
    hashRecoveryCode(recoveryCode),
  ]);
  const now = new Date().toISOString();
  await db.users.update(user.id, {
    passwordHash: password.hash,
    passwordSalt: password.salt,
    recoveryCodeHash: recovery.hash,
    recoveryCodeSalt: recovery.salt,
    updatedAt: now,
  });
  const settings = await ensureSettings(user);
  return {
    user: toAuthUser({ ...user, updatedAt: now }),
    settings,
    recoveryCode,
  };
}

export async function getUserById(userId: string): Promise<AuthUser | null> {
  const user = await db.users.get(userId);
  return user?.isActive ? toAuthUser(user) : null;
}

export async function getSettingsForUser(userId: string): Promise<AppSettings | null> {
  const user = await db.users.get(userId);
  if (!user?.isActive) return null;
  return ensureSettings(user);
}

export async function listLocalProfiles(limit = 4): Promise<AuthUser[]> {
  const users = await db.users.filter((user) => user.isActive).toArray();
  return users
    .sort((left, right) => (right.lastLoginAt ?? '').localeCompare(left.lastLoginAt ?? ''))
    .slice(0, limit)
    .map(toAuthUser);
}

export async function updateIdleTimeout(
  userId: string,
  idleTimeoutMinutes: number,
): Promise<AppSettings> {
  const now = new Date().toISOString();
  await db.settings.where('userId').equals(userId).modify({
    idleTimeoutMinutes,
    updatedAt: now,
  });
  const settings = await db.settings.where('userId').equals(userId).first();
  if (!settings) throw new Error('User settings not found');
  return settings;
}

export async function updateUserPreferences(input: {
  userId: string;
  locale?: string;
  theme?: ThemePreference;
}): Promise<AppSettings> {
  const user = await db.users.get(input.userId);
  if (!user) throw new Error('User not found');
  const now = new Date().toISOString();
  if (input.locale) {
    await db.users.update(input.userId, { locale: input.locale, updatedAt: now });
    await db.settings
      .where('userId')
      .equals(input.userId)
      .modify({ locale: input.locale, updatedAt: now });
  }
  if (input.theme) {
    await db.settings
      .where('userId')
      .equals(input.userId)
      .modify({ theme: input.theme, updatedAt: now });
  }
  const settings = await db.settings.where('userId').equals(input.userId).first();
  if (!settings) throw new Error('User settings not found');
  return settings;
}
