import type { KeyValueStorage } from './session';

export const APP_LOCK_MAX_ATTEMPTS = 5;
export const APP_LOCK_COOLDOWN_BASE_MS = 30_000;
export const APP_LOCK_COOLDOWN_MAX_MS = 15 * 60_000;
export const APP_LOCK_DELAY_OPTIONS = [0, 1, 5, 15, 60] as const;
export const VAULT_AUTO_LOCK_OPTIONS = [1, 5, 15, 30] as const;
export const VAULT_DEFAULT_AUTO_LOCK_MINUTES = 5;

export interface AppLockAttempts {
  failures: number;
  lockedUntil: number;
}

export const EMPTY_APP_LOCK_ATTEMPTS: AppLockAttempts = { failures: 0, lockedUntil: 0 };

function attemptsKey(userId: string): string {
  return `ipungapps-app-lock-attempts-${userId}`;
}

function activityKey(userId: string): string {
  return `ipungapps-app-lock-activity-${userId}`;
}

let freshLoginUserId: string | null = null;

/** A password sign-in already satisfied authentication for this app run. */
export function markFreshLogin(userId: string): void {
  freshLoginUserId = userId;
}

export function isFreshLogin(userId: string): boolean {
  return freshLoginUserId === userId;
}

export function appLockDelayMs(delayMinutes: number): number {
  if (!Number.isFinite(delayMinutes) || delayMinutes <= 0) return 0;
  return delayMinutes * 60_000;
}

export function nextAttempts(current: AppLockAttempts, now: number = Date.now()): AppLockAttempts {
  const failures = current.failures + 1;
  const overLimit = failures - APP_LOCK_MAX_ATTEMPTS;
  if (overLimit < 0) return { failures, lockedUntil: 0 };
  const cooldown = Math.min(
    APP_LOCK_COOLDOWN_MAX_MS,
    APP_LOCK_COOLDOWN_BASE_MS * 2 ** Math.min(overLimit, 10),
  );
  return { failures, lockedUntil: now + cooldown };
}

export function cooldownRemainingMs(attempts: AppLockAttempts, now: number = Date.now()): number {
  return Math.max(0, attempts.lockedUntil - now);
}

export function shouldLockForInactivity(
  lastActivityAt: number | null,
  delayMinutes: number,
  now: number = Date.now(),
): boolean {
  if (!lastActivityAt) return true;
  return now - lastActivityAt >= appLockDelayMs(delayMinutes);
}

export function parseAttempts(raw: string | null): AppLockAttempts {
  if (!raw) return EMPTY_APP_LOCK_ATTEMPTS;
  try {
    const value = JSON.parse(raw) as Partial<AppLockAttempts>;
    return {
      failures: typeof value.failures === 'number' && value.failures >= 0 ? value.failures : 0,
      lockedUntil:
        typeof value.lockedUntil === 'number' && value.lockedUntil > 0 ? value.lockedUntil : 0,
    };
  } catch {
    return EMPTY_APP_LOCK_ATTEMPTS;
  }
}

export function readAttempts(storage: KeyValueStorage, userId: string): AppLockAttempts {
  try {
    return parseAttempts(storage.getItem(attemptsKey(userId)));
  } catch {
    return EMPTY_APP_LOCK_ATTEMPTS;
  }
}

export function writeAttempts(
  storage: KeyValueStorage,
  userId: string,
  attempts: AppLockAttempts,
): void {
  try {
    storage.setItem(attemptsKey(userId), JSON.stringify(attempts));
  } catch {
    return;
  }
}

export function clearAttempts(storage: KeyValueStorage, userId: string): void {
  try {
    storage.removeItem(attemptsKey(userId));
  } catch {
    return;
  }
}

export function readLastActivity(storage: KeyValueStorage, userId: string): number | null {
  try {
    const raw = storage.getItem(activityKey(userId));
    const value = raw ? Number(raw) : NaN;
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function writeLastActivity(
  storage: KeyValueStorage,
  userId: string,
  now: number = Date.now(),
): void {
  try {
    storage.setItem(activityKey(userId), String(now));
  } catch {
    return;
  }
}

export function vaultAutoLockMs(minutes: number | undefined): number {
  const value =
    typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0
      ? minutes
      : VAULT_DEFAULT_AUTO_LOCK_MINUTES;
  return value * 60_000;
}
