export const SESSION_KEY = 'ipungapps-auth-session';
export const SESSION_TOUCH_THROTTLE_MS = 15_000;

/** 0 = never expire from inactivity. */
export const SESSION_TIMEOUT_NEVER = 0;
export const SESSION_TIMEOUT_OPTIONS = [0, 60, 480, 1440, 10080, 43200] as const;

export interface StoredSession {
  sessionId: string;
  userId: string;
  lastActivity: number;
  idleTimeoutMinutes: number;
}

export interface KeyValueStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export function isNeverExpiring(idleTimeoutMinutes: number): boolean {
  return !Number.isFinite(idleTimeoutMinutes) || idleTimeoutMinutes <= SESSION_TIMEOUT_NEVER;
}

export function sessionIdleLimitMs(idleTimeoutMinutes: number): number | null {
  if (isNeverExpiring(idleTimeoutMinutes)) return null;
  return idleTimeoutMinutes * 60_000;
}

export function isSessionExpired(session: StoredSession, now: number = Date.now()): boolean {
  const limit = sessionIdleLimitMs(session.idleTimeoutMinutes);
  if (limit === null) return false;
  return now - session.lastActivity >= limit;
}

export function createSession(
  userId: string,
  idleTimeoutMinutes: number,
  now: number = Date.now(),
): StoredSession {
  return {
    sessionId: crypto.randomUUID(),
    userId,
    lastActivity: now,
    idleTimeoutMinutes,
  };
}

export function parseSession(raw: string | null): StoredSession | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof value.sessionId !== 'string' ||
      typeof value.userId !== 'string' ||
      typeof value.lastActivity !== 'number' ||
      !Number.isFinite(value.lastActivity) ||
      typeof value.idleTimeoutMinutes !== 'number'
    ) {
      return null;
    }
    return {
      sessionId: value.sessionId,
      userId: value.userId,
      lastActivity: value.lastActivity,
      idleTimeoutMinutes: value.idleTimeoutMinutes,
    };
  } catch {
    return null;
  }
}

export function readSession(storage: KeyValueStorage): StoredSession | null {
  try {
    return parseSession(storage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

export function writeSession(storage: KeyValueStorage, session: StoredSession): void {
  try {
    storage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    return;
  }
}

export function clearSession(storage: KeyValueStorage): void {
  try {
    storage.removeItem(SESSION_KEY);
  } catch {
    return;
  }
}

export function touchSession(session: StoredSession, now: number = Date.now()): StoredSession {
  return { ...session, lastActivity: now };
}
