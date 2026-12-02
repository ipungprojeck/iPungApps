import { useCallback } from 'react';
import { saveBalanceHiddenPreference } from '@/lib/balance-privacy';
import { useAuthStore } from '@/store/authStore';
import { useBalancePrivacyStore } from '@/store/balancePrivacyStore';

export function useBalancePrivacy() {
  const user = useAuthStore((state) => state.user);
  const settings = useAuthStore((state) => state.settings);
  const patchSettings = useAuthStore((state) => state.patchSettings);
  const hideBalance = useBalancePrivacyStore((state) =>
    state.userId === user?.id ? state.hideBalance : (settings?.privacy?.hideBalance ?? false),
  );

  const setHideBalance = useCallback(
    async (hide: boolean) => {
      if (!user || !settings) return;
      const updated = await saveBalanceHiddenPreference(user.id, hide);
      patchSettings({
        privacy: updated.privacy ?? { hideBalance: hide },
        updatedAt: updated.updatedAt,
      });
    },
    [patchSettings, settings, user],
  );

  return { hideBalance, setHideBalance };
}
