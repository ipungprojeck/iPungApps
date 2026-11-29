import { describe, expect, it } from 'vitest';
import {
  clearSession,
  createSession,
  isSessionExpired,
  parseSession,
  readSession,
  SESSION_KEY,
  touchSession,
  writeSession,
  type KeyValueStorage,
} from './session';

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
const start = Date.UTC(2026, 10, 29, 8, 0, 0);

describe('session persistence', () => {
  it('survives a reload because it is read back from the same storage', () => {
    const storage = memoryStorage();
    const session = createSession('user-1', 60, start);
    writeSession(storage, session);

    // A reload creates a brand-new store but the storage survives.
    expect(readSession(storage)).toEqual(session);
    expect(readSession(memoryStorage())).toBeNull();
  });

  it('accepts legacy payloads that still carry a rememberMe flag', () => {
    const legacy = JSON.stringify({
      sessionId: 'token-1',
      userId: 'user-1',
      rememberMe: false,
      lastActivity: start,
      idleTimeoutMinutes: 15,
    });
    expect(parseSession(legacy)).toEqual({
      sessionId: 'token-1',
      userId: 'user-1',
      lastActivity: start,
      idleTimeoutMinutes: 15,
    });
  });

  it('rejects corrupted session payloads', () => {
    expect(parseSession('not-json')).toBeNull();
    expect(parseSession(JSON.stringify({ sessionId: 1 }))).toBeNull();
  });
});

describe('inactivity timeout', () => {
  it('expires based on the last activity timestamp', () => {
    const session = createSession('user-1', 60, start);
    expect(isSessionExpired(session, start + 59 * minute)).toBe(false);
    expect(isSessionExpired(session, start + 60 * minute)).toBe(true);
  });

  it('resets the deadline whenever the user is active again', () => {
    const session = createSession('user-1', 60, start);
    const touched = touchSession(session, start + 30 * minute);
    expect(isSessionExpired(touched, start + 89 * minute)).toBe(false);
    expect(isSessionExpired(touched, start + 90 * minute)).toBe(true);
  });

  it('counts background time from the moment the tab was hidden', () => {
    const session = createSession('user-1', 8 * 60, start);
    const hidden = touchSession(session, start + 10 * minute);
    // The tab was in the background for 8 hours when the user returns.
    expect(isSessionExpired(hidden, start + (10 + 8 * 60) * minute)).toBe(true);
    expect(isSessionExpired(hidden, start + (10 + 60) * minute)).toBe(false);
  });

  it('never expires when the user chose Never', () => {
    const session = createSession('user-1', 0, start);
    expect(isSessionExpired(session, start + 365 * 24 * 60 * minute)).toBe(false);
  });
});

describe('logout', () => {
  it('removes the stored session and nothing else', () => {
    const storage = memoryStorage();
    storage.setItem('unrelated', 'keep-me');
    writeSession(storage, createSession('user-1', 0, start));

    clearSession(storage);
    expect(readSession(storage)).toBeNull();
    expect(storage.getItem(SESSION_KEY)).toBeNull();
    expect(storage.getItem('unrelated')).toBe('keep-me');
  });
});
