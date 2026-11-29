import { beforeEach, describe, expect, it, vi } from 'vitest';

type AuthLikeState = { user: { id: string } | null };
type Listener = (state: AuthLikeState, previous: AuthLikeState | null) => void;

const authMock = vi.hoisted(() => ({ listener: null as Listener | null }));

vi.mock('@/store/authStore', () => ({
  useAuthStore: {
    subscribe: (listener: Listener) => {
      authMock.listener = listener;
      return () => {
        authMock.listener = null;
      };
    },
  },
}));

const { useVaultStore } = await import('./vaultStore');

beforeEach(() => {
  useVaultStore.getState().lock();
});

describe('vault lock independence', () => {
  it('stays locked after a stored login session is restored', () => {
    authMock.listener?.({ user: { id: 'user-1' } }, { user: null });
    expect(useVaultStore.getState().key).toBeNull();
  });

  it('drops its key when the user signs out', () => {
    useVaultStore.getState().unlock({} as CryptoKey);
    expect(useVaultStore.getState().key).not.toBeNull();

    authMock.listener?.({ user: null }, { user: { id: 'user-1' } });
    expect(useVaultStore.getState().key).toBeNull();
  });
});
