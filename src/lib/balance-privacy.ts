import { updateSettings } from '@/lib/settings-service';
import { useBalancePrivacyStore } from '@/store/balancePrivacyStore';

export async function saveBalanceHiddenPreference(
  userId: string,
  hideBalance: boolean,
): ReturnType<typeof updateSettings> {
  const store = useBalancePrivacyStore.getState();
  const previousUserId = store.userId;
  const previousHideBalance = store.hideBalance;
  store.setForUser(userId, hideBalance);
  const revision = useBalancePrivacyStore.getState().revision;

  try {
    return await updateSettings(userId, { privacy: { hideBalance } });
  } catch (error) {
    const current = useBalancePrivacyStore.getState();
    if (current.userId === userId && current.revision === revision) {
      if (previousUserId === userId) current.setForUser(userId, previousHideBalance);
      else current.clearUser();
    }
    throw error;
  }
}
