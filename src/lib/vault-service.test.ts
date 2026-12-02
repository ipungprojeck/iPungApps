import 'fake-indexeddb/auto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import {
  createBusinessItem as createBusinessItemRecord,
  type BusinessItemInput,
} from '@/lib/business-service';
import type { RateContext } from '@/lib/transaction-service';
import { createWallet } from '@/lib/wallet-service';
import {
  buildVaultBackup,
  createEmptyCredentialPayload,
  createVault,
  deleteCredential,
  loadCredential,
  saveCredential,
  saveCredentialWithKey,
  unlockVault,
} from '@/lib/vault-service';
import { deriveVaultKey, VAULT_ITERATIONS } from '@/lib/vault-crypto';
import type { CredentialPayload } from '@/types';

const userId = 'user-vault';
const context: RateContext = { baseCurrency: 'IDR', rates: { IDR: 1 } };
let walletId = '';

function createBusinessItem(
  user: string,
  input: Omit<BusinessItemInput, 'walletId'>,
): ReturnType<typeof createBusinessItemRecord> {
  return createBusinessItemRecord(user, { ...input, walletId }, context);
}

beforeEach(async () => {
  await db.open();
  await Promise.all(db.tables.map((table) => table.clear()));
  const wallet = await createWallet(userId, {
    name: 'Cash',
    type: 'cash',
    currency: 'IDR',
    openingBalanceMinor: 1_000_000,
    color: '#10b981',
  });
  walletId = wallet.id;
});

afterAll(() => {
  db.close();
});

describe('vault service', () => {
  it('creates a vault, unlocks with the right PIN, and rejects the wrong one', async () => {
    await expect(createVault(userId, '123')).rejects.toMatchObject({ code: 'VAULT_PIN_TOO_SHORT' });
    await createVault(userId, 'correct-pin-1');
    const meta = await db.vaultMeta.get(userId);
    expect(meta?.iterations).toBe(VAULT_ITERATIONS);
    expect(meta?.salt).toBeTruthy();

    const key = await unlockVault(userId, 'correct-pin-1');
    expect(key.algorithm.name).toBe('AES-GCM');

    await expect(unlockVault(userId, 'wrong-pin-1')).rejects.toMatchObject({
      code: 'VAULT_PIN_INVALID',
    });
    await expect(createVault(userId, 'another-pin')).rejects.toMatchObject({
      code: 'VAULT_ALREADY_EXISTS',
    });
    await expect(unlockVault('someone-else', 'correct-pin-1')).rejects.toMatchObject({
      code: 'VAULT_NOT_FOUND',
    });
  });

  it('stores credentials encrypted and fails cleanly with a wrong key', async () => {
    const key = await createVault(userId, 'correct-pin-1');
    const meta = await db.vaultMeta.get(userId);
    const wrongKey = await deriveVaultKey('wrong-pin-1', meta!.salt, meta!.iterations);
    const item = await createBusinessItem(userId, {
      name: 'Spotify Family',
      platform: 'Streaming',
      buyPriceMinor: 20_000,
      plannedSellPriceMinor: 35_000,
      currency: 'IDR',
      buyDate: '2026-11-20',
      status: 'in_stock',
    });

    const payload = {
      ...createEmptyCredentialPayload(),
      email: 'vault-owner@example.com',
      password: 'P@ssw0rd!',
      pin: '9876',
      customFields: [{ label: 'Profil', value: 'Keluarga' }],
    };
    await saveCredential(userId, item.id, payload, key);

    const raw = await db.accountCredentials
      .where('userId')
      .equals(userId)
      .filter((row) => !row.deletedAt)
      .first();
    expect(raw?.ciphertext).toBeTruthy();
    expect(JSON.stringify(raw)).not.toContain('P@ssw0rd!');
    expect(JSON.stringify(raw)).not.toContain('vault-owner@example.com');
    expect(JSON.stringify(raw)).not.toContain('9876');

    await expect(loadCredential(userId, item.id, key)).resolves.toMatchObject({
      email: 'vault-owner@example.com',
      password: 'P@ssw0rd!',
      pin: '9876',
      customFields: [{ label: 'Profil', value: 'Keluarga' }],
    });
    await expect(loadCredential(userId, item.id, wrongKey)).rejects.toMatchObject({
      code: 'VAULT_DECRYPT_FAILED',
    });

    const backup = await buildVaultBackup(userId);
    const serialized = JSON.stringify(backup);
    expect(backup.credentials).toHaveLength(1);
    expect(backup.vault.iterations).toBe(VAULT_ITERATIONS);
    expect(serialized).not.toContain('P@ssw0rd!');
    expect(serialized).not.toContain('vault-owner@example.com');
    expect(serialized).not.toContain('9876');

    await deleteCredential(userId, item.id);
    await expect(loadCredential(userId, item.id, key)).resolves.toBeNull();

    await saveCredential(userId, item.id, createEmptyCredentialPayload(), key);
    const rows = await db.accountCredentials
      .where('userId')
      .equals(userId)
      .filter((row) => !row.deletedAt)
      .toArray();
    expect(rows).toHaveLength(0);
  });

  it('round-trips the account email/password field through the vault only', async () => {
    const key = await createVault(userId, 'correct-pin-1');
    const item = await createBusinessItem(userId, {
      name: 'Netflix Premium',
      buyPriceMinor: 40_000,
      plannedSellPriceMinor: 65_000,
      currency: 'IDR',
      buyDate: '2026-11-22',
      status: 'in_stock',
    });
    const payload: CredentialPayload = {
      ...createEmptyCredentialPayload(),
      email: 'buyer-account@example.com',
      password: 'Rahasia#2026',
    };

    await saveCredentialWithKey(userId, item.id, payload, key);

    const stored = await loadCredential(userId, item.id, key);
    expect(stored?.email).toBe('buyer-account@example.com');
    expect(stored?.password).toBe('Rahasia#2026');

    const itemRow = JSON.stringify(await db.businessItems.get(item.id));
    expect(itemRow).not.toContain('buyer-account@example.com');
    expect(itemRow).not.toContain('Rahasia#2026');

    const credentialRows = JSON.stringify(await db.accountCredentials.toArray());
    expect(credentialRows).not.toContain('buyer-account@example.com');
    expect(credentialRows).not.toContain('Rahasia#2026');
  });

  it('rejects credential saves while locked and preserves the stored secret until unlocked', async () => {
    const key = await createVault(userId, 'correct-pin-1');
    const item = await createBusinessItem(userId, {
      name: 'Spotify Duo',
      buyPriceMinor: 25_000,
      plannedSellPriceMinor: 45_000,
      currency: 'IDR',
      buyDate: '2026-11-23',
      status: 'in_stock',
    });
    await saveCredentialWithKey(
      userId,
      item.id,
      { ...createEmptyCredentialPayload(), email: 'duo@example.com', password: 'OldSecret#1' },
      key,
    );

    const updated: CredentialPayload = {
      ...createEmptyCredentialPayload(),
      email: 'duo@example.com',
      password: 'NewSecret#2',
    };
    await expect(saveCredentialWithKey(userId, item.id, updated, null)).rejects.toMatchObject({
      code: 'VAULT_LOCKED',
    });
    await expect(loadCredential(userId, item.id, key)).resolves.toMatchObject({
      password: 'OldSecret#1',
    });

    await expect(
      saveCredentialWithKey(userId, item.id, createEmptyCredentialPayload(), null),
    ).resolves.toBeNull();
    await expect(loadCredential(userId, item.id, key)).resolves.toMatchObject({
      email: 'duo@example.com',
      password: 'OldSecret#1',
    });

    const unlockedKey = await unlockVault(userId, 'correct-pin-1');
    await expect(
      saveCredentialWithKey(userId, item.id, updated, unlockedKey),
    ).resolves.toMatchObject({ businessItemId: item.id });
    await expect(loadCredential(userId, item.id, unlockedKey)).resolves.toMatchObject({
      password: 'NewSecret#2',
    });

    await expect(unlockVault(userId, 'wrong-pin-9')).rejects.toMatchObject({
      code: 'VAULT_PIN_INVALID',
    });
  });
});
