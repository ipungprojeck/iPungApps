import { create } from 'zustand';
import { changeLanguage } from '@/i18n';
import { getSettingsForUser, getUserById } from '@/lib/auth';
import type { AppSettings, AuthUser } from '@/types';
import { useUIStore } from './uiStore';

export interface AuthSession {
  sessionId: string;
  userId: string;
  rememberMe: boolean;
  lastActivity: number;
  idleTimeoutMinutes: number;
}

interface AuthState {
  user: AuthUser | null;
  settings: AppSettings | null;
  session: AuthSession | null;
  status: 'loading' | 'authenticated' | 'anonymous';
  signIn: (user: AuthUser, settings: AppSettings, rememberMe: boolean) => void;
  signOut: () => void;
  setUser: (user: AuthUser) => void;
  setSettings: (settings: AppSettings) => void;
  patchSettings: (patch: Partial<AppSettings>) => void;
  touch: () => void;
  setIdleTimeoutMinutes: (minutes: number) => void;
}

const SESSION_KEY = 'ipungapps-auth-session';
let lastTouch = 0;
let restorePromise: Promise<void> | null = null;

function readSession(): AuthSession | null {
  try {
    const stored = localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY);
    if (!stored) return null;
    const session = JSON.parse(stored) as Partial<AuthSession>;
    if (
      typeof session.sessionId !== 'string' ||
      typeof session.userId !== 'string' ||
      typeof session.lastActivity !== 'number' ||
      typeof session.idleTimeoutMinutes !== 'number'
    ) {
      return null;
    }
    return {
      sessionId: session.sessionId,
      userId: session.userId,
      rememberMe: session.rememberMe === true,
      lastActivity: session.lastActivity,
      idleTimeoutMinutes: session.idleTimeoutMinutes,
    };
  } catch {
    return null;
  }
}

function writeSession(session: AuthSession): void {
  try {
    const storage = session.rememberMe ? localStorage : sessionStorage;
    const otherStorage = session.rememberMe ? sessionStorage : localStorage;
    otherStorage.removeItem(SESSION_KEY);
    storage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    return;
  }
}

function clearStoredSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    return;
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  settings: null,
  session: null,
  status: 'loading',
  signIn: (user, settings, rememberMe) => {
    const session: AuthSession = {
      sessionId: crypto.randomUUID(),
      userId: user.id,
      rememberMe,
      lastActivity: Date.now(),
      idleTimeoutMinutes: settings.idleTimeoutMinutes,
    };
    lastTouch = session.lastActivity;
    writeSession(session);
    set({ user, settings, session, status: 'authenticated' });
  },
  signOut: () => {
    clearStoredSession();
    lastTouch = 0;
    set({ user: null, settings: null, session: null, status: 'anonymous' });
  },
  setUser: (user) => set({ user }),
  setSettings: (settings) => set({ settings }),
  patchSettings: (patch) =>
    set((state) => ({
      settings: state.settings ? { ...state.settings, ...patch } : state.settings,
    })),
  touch: () => {
    const session = get().session;
    if (!session) return;
    const now = Date.now();
    if (now - lastTouch < 15_000) return;
    lastTouch = now;
    const updated = { ...session, lastActivity: now };
    writeSession(updated);
    set({ session: updated });
  },
  setIdleTimeoutMinutes: (idleTimeoutMinutes) => {
    const session = get().session;
    if (!session) return;
    const updated = { ...session, idleTimeoutMinutes, lastActivity: Date.now() };
    lastTouch = updated.lastActivity;
    writeSession(updated);
    set({ session: updated });
  },
}));

export async function initializeAuth(): Promise<void> {
  if (restorePromise) return restorePromise;
  restorePromise = (async () => {
    const session = readSession();
    if (!session) {
      useAuthStore.setState({ user: null, settings: null, session: null, status: 'anonymous' });
      return;
    }
    const idleLimit = session.idleTimeoutMinutes * 60_000;
    if (Date.now() - session.lastActivity >= idleLimit) {
      clearStoredSession();
      useAuthStore.setState({ user: null, settings: null, session: null, status: 'anonymous' });
      return;
    }
    const [user, settings] = await Promise.all([
      getUserById(session.userId),
      getSettingsForUser(session.userId),
    ]);
    if (!user || !settings) {
      clearStoredSession();
      useAuthStore.setState({ user: null, settings: null, session: null, status: 'anonymous' });
      return;
    }
    lastTouch = Date.now();
    useUIStore.getState().setTheme(settings.theme);
    void changeLanguage(settings.locale);
    useAuthStore.setState({ user, settings, session, status: 'authenticated' });
  })();
  return restorePromise;
}
