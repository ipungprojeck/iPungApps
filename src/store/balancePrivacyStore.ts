import { create } from 'zustand';

const LEGACY_STORAGE_KEY = 'ipungapps-balance-hidden';
const STORAGE_KEY_PREFIX = 'ipungapps-balance-hidden:';

function getLocalStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function readValue(key: string, storage: Storage): boolean | null {
  try {
    const value = storage.getItem(key);
    return value === '1' ? true : value === '0' ? false : null;
  } catch {
    return null;
  }
}

function readLegacyValue(storage: Storage): boolean | null {
  try {
    const value = storage.getItem(LEGACY_STORAGE_KEY);
    return value === '1' ? false : value === '0' ? true : null;
  } catch {
    return null;
  }
}

export function readBalanceHiddenPreference(userId: string): boolean | null {
  const storage = getLocalStorage();
  if (!storage) return null;
  return readValue(`${STORAGE_KEY_PREFIX}${userId}`, storage) ?? readLegacyValue(storage);
}

function writeValue(userId: string, hideBalance: boolean): void {
  const storage = getLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(`${STORAGE_KEY_PREFIX}${userId}`, hideBalance ? '1' : '0');
  } catch {
    return;
  }
}

function removeLegacyValue(): void {
  const storage = getLocalStorage();
  if (!storage) return;
  try {
    storage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    return;
  }
}

interface BalancePrivacyState {
  userId: string | null;
  hideBalance: boolean;
  revision: number;
  hydrateForUser: (userId: string, storedPreference?: boolean) => boolean;
  setForUser: (userId: string, hideBalance: boolean) => void;
  clearUser: () => void;
}

export const useBalancePrivacyStore = create<BalancePrivacyState>((set) => ({
  userId: null,
  hideBalance: false,
  revision: 0,
  hydrateForUser: (userId, storedPreference) => {
    const storage = getLocalStorage();
    const localPreference = storage ? readValue(`${STORAGE_KEY_PREFIX}${userId}`, storage) : null;
    const legacyPreference = storage ? readLegacyValue(storage) : null;
    const hideBalance = storedPreference ?? localPreference ?? legacyPreference ?? false;
    set((state) => ({ userId, hideBalance, revision: state.revision + 1 }));
    writeValue(userId, hideBalance);
    if (legacyPreference !== null) removeLegacyValue();
    return hideBalance;
  },
  setForUser: (userId, hideBalance) => {
    set((state) => ({ userId, hideBalance, revision: state.revision + 1 }));
    writeValue(userId, hideBalance);
  },
  clearUser: () =>
    set((state) => ({ userId: null, hideBalance: false, revision: state.revision + 1 })),
}));
