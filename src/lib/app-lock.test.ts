import { describe, expect, it } from 'vitest';
import {
  APP_LOCK_COOLDOWN_BASE_MS,
  APP_LOCK_COOLDOWN_MAX_MS,
  APP_LOCK_DELAY_OPTIONS,
  APP_LOCK_MAX_ATTEMPTS,
  EMPTY_APP_LOCK_ATTEMPTS,
  VAULT_AUTO_LOCK_OPTIONS,
  appLockDelayMs,
  clearAttempts,
  cooldownRemainingMs,
  nextAttempts,
  readAttempts,
  readLastActivity,
  shouldLockForInactivity,
  vaultAutoLockMs,
  writeAttempts,
  writeLastActivity,
  type AppLockAttempts,
} from './app-lock';
import type { KeyValueStorage } from './session';

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

const minute = 60_000;
const now = Date.UTC(2026, 10, 29, 8, 0, 0);

describe('lock delays', () => {
  it('locks only after the chosen delay has passed', () => {
    expect(shouldLockForInactivity(now, 5, now + 4 * minute)).toBe(false);
    expect(shouldLockForInactivity(now, 5, now + 5 * minute)).toBe(true);
    expect(appLockDelayMs(0)).toBe(0);
    expect(APP_LOCK_DELAY_OPTIONS).toContain(0);
  });

  it('treats a missing activity timestamp as locked and locks immediately at delay 0', () => {
    expect(shouldLockForInactivity(null, 15, now)).toBe(true);
    expect(shouldLockForInactivity(now, 0, now)).toBe(true);
  });

  it('keeps the vault on a fixed minimum delay with no Never option', () => {
    expect(VAULT_AUTO_LOCK_OPTIONS).not.toContain(0);
    expect(vaultAutoLockMs(undefined)).toBe(5 * minute);
    expect(vaultAutoLockMs(15)).toBe(15 * minute);
    expect(vaultAutoLockMs(0)).toBe(5 * minute);
  });
});

describe('PIN attempts', () => {
  it('allows five tries before a 30 second cooldown that grows', () => {
    let state: AppLockAttempts = EMPTY_APP_LOCK_ATTEMPTS;
    for (let index = 1; index < APP_LOCK_MAX_ATTEMPTS; index += 1) {
      state = nextAttempts(state, now);
      expect(cooldownRemainingMs(state, now)).toBe(0);
    }
    state = nextAttempts(state, now);
    expect(cooldownRemainingMs(state, now)).toBe(APP_LOCK_COOLDOWN_BASE_MS);
    state = nextAttempts(state, now);
    expect(cooldownRemainingMs(state, now)).toBe(APP_LOCK_COOLDOWN_BASE_MS * 2);
    expect(cooldownRemainingMs(state, now + APP_LOCK_COOLDOWN_BASE_MS)).toBe(
      APP_LOCK_COOLDOWN_BASE_MS,
    );
  });

  it('caps the growing cooldown', () => {
    let state: AppLockAttempts = { failures: APP_LOCK_MAX_ATTEMPTS + 20, lockedUntil: 0 };
    state = nextAttempts(state, now);
    expect(cooldownRemainingMs(state, now)).toBe(APP_LOCK_COOLDOWN_MAX_MS);
  });

  it('persists and clears attempts per device', () => {
    const storage = memoryStorage();
    writeAttempts(storage, 'user-1', { failures: 2, lockedUntil: 0 });
    expect(readAttempts(storage, 'user-1')).toEqual({ failures: 2, lockedUntil: 0 });
    expect(readAttempts(storage, 'user-2')).toEqual(EMPTY_APP_LOCK_ATTEMPTS);
    clearAttempts(storage, 'user-1');
    expect(readAttempts(storage, 'user-1')).toEqual(EMPTY_APP_LOCK_ATTEMPTS);
  });
});

describe('app lock activity timestamp', () => {
  it('round-trips the last activity and treats garbage as missing', () => {
    const storage = memoryStorage();
    writeLastActivity(storage, 'user-1', now);
    expect(readLastActivity(storage, 'user-1')).toBe(now);
    storage.setItem('ipungapps-app-lock-activity-user-2', 'nope');
    expect(readLastActivity(storage, 'user-2')).toBeNull();
  });
});
