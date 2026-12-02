import type { CurrencyCode, EntityId, ISODateTime, RecordMetadata } from './common';

export type ThemePreference = 'light' | 'dark' | 'system';
export type FirstDayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type AccentColor = 'indigo' | 'violet' | 'emerald' | 'rose' | 'amber' | 'sky';
export type NumberFormatPreference = 'locale' | 'dotComma' | 'commaDot';
export type DateFormatPreference = 'short' | 'medium' | 'long' | 'full';

export interface AppSettings extends RecordMetadata {
  userId: EntityId;
  privacy?: {
    hideBalance?: boolean;
  };
  theme: ThemePreference;
  locale: string;
  baseCurrency: CurrencyCode;
  displayCurrency: CurrencyCode;
  dateFormat: DateFormatPreference;
  firstDayOfWeek: FirstDayOfWeek;
  numberFormat: NumberFormatPreference;
  accentColor: AccentColor;
  compactMode: boolean;
  notificationsEnabled: boolean;
  dueDateRemindersEnabled: boolean;
  budgetAlertsEnabled: boolean;
  biometricLockEnabled: boolean;
  appLockEnabled: boolean;
  appLockPinHash: string;
  appLockPinSalt: string;
  appLockDelayMinutes?: number;
  biometricCredentialId?: string;
  /** 0 means the session never expires from inactivity. */
  idleTimeoutMinutes: number;
  vaultAutoLockMinutes?: number;
  sessionDefaultsVersion?: number;
  quickActionIds: string[];
  lastBackupAt?: ISODateTime;
}
