import { create } from 'zustand';
import { useAuthStore } from '@/store/authStore';

export const VAULT_IDLE_LOCK_MS = 5 * 60 * 1000;

interface VaultState {
  key: CryptoKey | null;
  lastActivity: number;
  unlock: (key: CryptoKey) => void;
  lock: () => void;
  touch: () => void;
}

/**
 * The derived key lives only in memory; a reload, sign-out, or idle timeout drops it.
 */
export const useVaultStore = create<VaultState>()((set, get) => ({
  key: null,
  lastActivity: 0,
  unlock: (key) => set({ key, lastActivity: Date.now() }),
  lock: () => set({ key: null, lastActivity: 0 }),
  touch: () => {
    if (get().key) set({ lastActivity: Date.now() });
  },
}));

useAuthStore.subscribe((state, previous) => {
  if (previous?.user && !state.user) useVaultStore.getState().lock();
});
