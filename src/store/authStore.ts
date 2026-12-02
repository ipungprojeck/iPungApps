import { create } from 'zustand';
import { changeLanguage } from '@/i18n';
import { markFreshLogin, writeLastActivity } from '@/lib/app-lock';
import { getSettingsForUser, getUserById } from '@/lib/auth';
import {
  clearSession,
  createSession,
  isSessionExpired,
  readSession,
  SESSION_KEY,
  SESSION_TOUCH_THROTTLE_MS,
  touchSession,
  writeSession,
  type KeyValueStorage,
  type StoredSession,
} from '@/lib/session';
import type { AppSettings, AuthUser } from '@/types';
import { useBalancePrivacyStore } from './balancePrivacyStore';
import { useUIStore } from './uiStore';

export type AuthSession = StoredSession;

interface AuthState {
  user: AuthUser | null;
  settings: AppSettings | null;
  session: AuthSession | null;
  status: 'loading' | 'authenticated' | 'anonymous';
  signIn: (user: AuthUser, settings: AppSettings) => void;
  signOut: () => void;
  setUser: (user: AuthUser) => void;
  setSettings: (settings: AppSettings) => void;
  patchSettings: (patch: Partial<AppSettings>) => void;
  touch: (force?: boolean) => void;
  setIdleTimeoutMinutes: (minutes: number) => void;
}

let lastTouch = 0;
let restorePromise: Promise<void> | null = null;

function getLocalStorage(): KeyValueStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Older builds kept the session in sessionStorage when "remember me" was off. */
function readLegacySession(): StoredSession | null {
  try {
    return readSession(window.sessionStorage);
  } catch {
    return null;
  }
}

function clearLegacySession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    return;
  }
}

function persist(session: StoredSession): void {
  const storage = getLocalStorage();
  if (storage) writeSession(storage, session);
  clearLegacySession();
}

function clearStoredSession(): void {
  const storage = getLocalStorage();
  if (storage) clearSession(storage);
  clearLegacySession();
}

const signedOutState = {
  user: null,
  settings: null,
  session: null,
  status: 'anonymous' as const,
};

function resetToSignedOut(): void {
  useBalancePrivacyStore.getState().clearUser();
  useAuthStore.setState(signedOutState);
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  settings: null,
  session: null,
  status: 'loading',
  signIn: (user, settings) => {
    useBalancePrivacyStore.getState().hydrateForUser(user.id, settings.privacy?.hideBalance);
    const session = createSession(user.id, settings.idleTimeoutMinutes);
    lastTouch = session.lastActivity;
    persist(session);
    const storage = getLocalStorage();
    if (storage) writeLastActivity(storage, user.id, session.lastActivity);
    markFreshLogin(user.id);
    set({ user, settings, session, status: 'authenticated' });
  },
  signOut: () => {
    clearStoredSession();
    lastTouch = 0;
    useBalancePrivacyStore.getState().clearUser();
    set(signedOutState);
  },
  setUser: (user) => set({ user }),
  setSettings: (settings) => set({ settings }),
  patchSettings: (patch) =>
    set((state) => ({
      settings: state.settings ? { ...state.settings, ...patch } : state.settings,
    })),
  touch: (force = false) => {
    const session = get().session;
    if (!session) return;
    const now = Date.now();
    if (!force && now - lastTouch < SESSION_TOUCH_THROTTLE_MS) return;
    lastTouch = now;
    const updated = touchSession(session, now);
    persist(updated);
    set({ session: updated });
  },
  setIdleTimeoutMinutes: (idleTimeoutMinutes) => {
    const session = get().session;
    if (!session) return;
    const updated = { ...session, idleTimeoutMinutes, lastActivity: Date.now() };
    lastTouch = updated.lastActivity;
    persist(updated);
    set({ session: updated });
  },
}));

export async function initializeAuth(): Promise<void> {
  if (restorePromise) return restorePromise;
  restorePromise = (async () => {
    const storage = getLocalStorage();
    let session = storage ? readSession(storage) : null;
    if (!session) {
      const legacy = readLegacySession();
      if (legacy) {
        session = legacy;
        if (storage) writeSession(storage, legacy);
      }
      clearLegacySession();
    }
    if (!session) {
      resetToSignedOut();
      return;
    }

    const [user, settings] = await Promise.all([
      getUserById(session.userId),
      getSettingsForUser(session.userId),
    ]);
    if (!user || !settings) {
      clearStoredSession();
      resetToSignedOut();
      return;
    }

    const synced: StoredSession = {
      ...session,
      idleTimeoutMinutes: settings.idleTimeoutMinutes,
    };
    if (isSessionExpired(synced)) {
      clearStoredSession();
      resetToSignedOut();
      return;
    }

    persist(synced);
    lastTouch = synced.lastActivity;
    useUIStore.getState().setTheme(settings.theme);
    void changeLanguage(settings.locale);
    useBalancePrivacyStore.getState().hydrateForUser(user.id, settings.privacy?.hideBalance);
    useAuthStore.setState({ user, settings, session: synced, status: 'authenticated' });
  })();
  return restorePromise;
}
