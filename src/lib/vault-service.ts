import { db } from '@/db';
import { FinanceError } from '@/lib/finance-errors';
import {
  createVaultSalt,
  decryptJson,
  decryptText,
  deriveVaultKey,
  encryptJson,
  encryptText,
  VAULT_ENCRYPTION_VERSION,
  VAULT_ITERATIONS,
  VAULT_PIN_MIN_LENGTH,
  VAULT_VERIFIER_TEXT,
} from '@/lib/vault-crypto';
import type { AccountCredential, CredentialPayload, VaultMeta } from '@/types';

function now(): string {
  return new Date().toISOString();
}

export function createEmptyCredentialPayload(): CredentialPayload {
  return {
    email: '',
    password: '',
    profileName: '',
    pin: '',
    recoveryEmail: '',
    backupCodes: '',
    customFields: [],
  };
}

export function normalizeCredentialPayload(payload: CredentialPayload): CredentialPayload | null {
  const normalized: CredentialPayload = {
    email: payload.email.trim(),
    password: payload.password.trim(),
    profileName: payload.profileName.trim(),
    pin: payload.pin.trim(),
    recoveryEmail: payload.recoveryEmail.trim(),
    backupCodes: payload.backupCodes.trim(),
    customFields: payload.customFields
      .map((field) => ({ label: field.label.trim(), value: field.value.trim() }))
      .filter((field) => field.label !== '' && field.value !== ''),
  };
  const hasValue =
    normalized.email !== '' ||
    normalized.password !== '' ||
    normalized.profileName !== '' ||
    normalized.pin !== '' ||
    normalized.recoveryEmail !== '' ||
    normalized.backupCodes !== '' ||
    normalized.customFields.length > 0;
  return hasValue ? normalized : null;
}

export async function getVaultMeta(userId: string): Promise<VaultMeta | undefined> {
  return db.vaultMeta.get(userId);
}

export async function createVault(userId: string, pin: string): Promise<CryptoKey> {
  if (pin.length < VAULT_PIN_MIN_LENGTH) throw new FinanceError('VAULT_PIN_TOO_SHORT');
  if (await db.vaultMeta.get(userId)) throw new FinanceError('VAULT_ALREADY_EXISTS');
  const salt = createVaultSalt();
  // PBKDF2 takes long enough that it must run outside the IndexedDB transaction scope.
  const key = await deriveVaultKey(pin, salt);
  const verifier = await encryptText(key, VAULT_VERIFIER_TEXT);
  const timestamp = now();
  const meta: VaultMeta = {
    id: userId,
    userId,
    salt,
    iterations: VAULT_ITERATIONS,
    verifierCiphertext: verifier.ciphertext,
    verifierIv: verifier.iv,
    encryptionVersion: VAULT_ENCRYPTION_VERSION,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await db.transaction('rw', db.vaultMeta, async () => {
    if (await db.vaultMeta.get(userId)) throw new FinanceError('VAULT_ALREADY_EXISTS');
    await db.vaultMeta.add(meta);
  });
  return key;
}

export async function unlockVault(userId: string, pin: string): Promise<CryptoKey> {
  const meta = await db.vaultMeta.get(userId);
  if (!meta) throw new FinanceError('VAULT_NOT_FOUND');
  if (pin.length < VAULT_PIN_MIN_LENGTH) throw new FinanceError('VAULT_PIN_INVALID');
  const key = await deriveVaultKey(pin, meta.salt, meta.iterations);
  const verifier = await decryptText(key, meta.verifierCiphertext, meta.verifierIv);
  if (verifier !== VAULT_VERIFIER_TEXT) throw new FinanceError('VAULT_PIN_INVALID');
  return key;
}

export async function changeVaultPin(
  userId: string,
  currentPin: string,
  newPin: string,
): Promise<void> {
  if (newPin.length < VAULT_PIN_MIN_LENGTH) throw new FinanceError('VAULT_PIN_TOO_SHORT');
  const oldKey = await unlockVault(userId, currentPin);
  const salt = createVaultSalt();
  const newKey = await deriveVaultKey(newPin, salt);
  const verifier = await encryptText(newKey, VAULT_VERIFIER_TEXT);
  const credentials = await db.accountCredentials
    .where('userId')
    .equals(userId)
    .filter((row) => !row.deletedAt)
    .toArray();
  const reencrypted: AccountCredential[] = [];
  for (const row of credentials) {
    const payload = await decryptJson<CredentialPayload>(oldKey, row.ciphertext, row.iv);
    if (!payload) throw new FinanceError('VAULT_DECRYPT_FAILED');
    const encrypted = await encryptJson(newKey, payload);
    reencrypted.push({
      ...row,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      encryptionVersion: encrypted.encryptionVersion,
      updatedAt: now(),
    });
  }
  await db.transaction('rw', db.vaultMeta, db.accountCredentials, async () => {
    await db.accountCredentials.bulkPut(reencrypted);
    const meta = await db.vaultMeta.get(userId);
    if (!meta) throw new FinanceError('VAULT_NOT_FOUND');
    await db.vaultMeta.put({
      ...meta,
      salt,
      iterations: VAULT_ITERATIONS,
      verifierCiphertext: verifier.ciphertext,
      verifierIv: verifier.iv,
      encryptionVersion: VAULT_ENCRYPTION_VERSION,
      updatedAt: now(),
    });
  });
}

async function findCredential(
  userId: string,
  businessItemId: string,
): Promise<AccountCredential | undefined> {
  const rows = await db.accountCredentials
    .where('userId')
    .equals(userId)
    .filter((row) => !row.deletedAt && row.businessItemId === businessItemId)
    .toArray();
  return rows[0];
}

export async function saveCredential(
  userId: string,
  businessItemId: string,
  payload: CredentialPayload,
  key: CryptoKey,
): Promise<AccountCredential | null> {
  const normalized = normalizeCredentialPayload(payload);
  if (!normalized) {
    await deleteCredential(userId, businessItemId);
    return null;
  }
  const encrypted = await encryptJson(key, normalized);
  const existing = await findCredential(userId, businessItemId);
  const timestamp = now();
  const row: AccountCredential = {
    id: existing?.id ?? crypto.randomUUID(),
    userId,
    businessItemId,
    ciphertext: encrypted.ciphertext,
    iv: encrypted.iv,
    encryptionVersion: encrypted.encryptionVersion,
    createdAt: existing?.createdAt ?? timestamp,
    updatedAt: timestamp,
  };
  await db.accountCredentials.put(row);
  return row;
}

/**
 * Saves credentials only while the vault key is available. With a locked vault
 * (key === null) a non-empty payload is rejected instead of being persisted in
 * the clear, and an empty payload leaves any stored credential untouched.
 */
export async function saveCredentialWithKey(
  userId: string,
  businessItemId: string,
  payload: CredentialPayload,
  key: CryptoKey | null,
): Promise<AccountCredential | null> {
  if (!normalizeCredentialPayload(payload)) {
    return key ? saveCredential(userId, businessItemId, payload, key) : null;
  }
  if (!key) throw new FinanceError('VAULT_LOCKED');
  return saveCredential(userId, businessItemId, payload, key);
}

export async function loadCredential(
  userId: string,
  businessItemId: string,
  key: CryptoKey,
): Promise<CredentialPayload | null> {
  const row = await findCredential(userId, businessItemId);
  if (!row) return null;
  const payload = await decryptJson<CredentialPayload>(key, row.ciphertext, row.iv);
  if (!payload) throw new FinanceError('VAULT_DECRYPT_FAILED');
  return { ...createEmptyCredentialPayload(), ...payload };
}

export async function deleteCredential(userId: string, businessItemId: string): Promise<void> {
  const existing = await findCredential(userId, businessItemId);
  if (!existing) return;
  const timestamp = now();
  await db.accountCredentials.update(existing.id, { deletedAt: timestamp, updatedAt: timestamp });
}

export interface VaultBackupFile {
  app: 'iPungApps';
  kind: 'vault-backup';
  version: number;
  exportedAt: string;
  vault: {
    salt: string;
    iterations: number;
    verifierCiphertext: string;
    verifierIv: string;
    encryptionVersion: number;
  };
  credentials: Array<{
    itemName: string;
    platform: string;
    ciphertext: string;
    iv: string;
    encryptionVersion: number;
    updatedAt: string;
  }>;
}

export async function buildVaultBackup(userId: string): Promise<VaultBackupFile> {
  const meta = await db.vaultMeta.get(userId);
  if (!meta) throw new FinanceError('VAULT_NOT_FOUND');
  const [items, credentials] = await Promise.all([
    db.businessItems
      .where('userId')
      .equals(userId)
      .filter((item) => !item.deletedAt)
      .toArray(),
    db.accountCredentials
      .where('userId')
      .equals(userId)
      .filter((row) => !row.deletedAt)
      .toArray(),
  ]);
  const itemsById = new Map(items.map((item) => [item.id, item]));
  return {
    app: 'iPungApps',
    kind: 'vault-backup',
    version: 1,
    exportedAt: now(),
    vault: {
      salt: meta.salt,
      iterations: meta.iterations,
      verifierCiphertext: meta.verifierCiphertext,
      verifierIv: meta.verifierIv,
      encryptionVersion: meta.encryptionVersion,
    },
    credentials: credentials.map((row) => {
      const item = itemsById.get(row.businessItemId);
      return {
        itemName: item?.name ?? '',
        platform: item?.platform ?? '',
        ciphertext: row.ciphertext,
        iv: row.iv,
        encryptionVersion: row.encryptionVersion,
        updatedAt: row.updatedAt,
      };
    }),
  };
}
