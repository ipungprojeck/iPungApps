const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const VAULT_ITERATIONS = 600_000;
export const VAULT_ENCRYPTION_VERSION = 1;
export const VAULT_PIN_MIN_LENGTH = 6;
export const VAULT_VERIFIER_TEXT = 'ipungapps-vault-verifier-v1';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function createVaultSalt(): string {
  return bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
}

export async function deriveVaultKey(
  pin: string,
  salt: string,
  iterations: number = VAULT_ITERATIONS,
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', textEncoder.encode(pin), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: Uint8Array.from(base64ToBytes(salt)).buffer,
      iterations,
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  encryptionVersion: number;
}

export async function encryptText(key: CryptoKey, plaintext: string): Promise<EncryptedPayload> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    textEncoder.encode(plaintext),
  );
  return {
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
    iv: bytesToBase64(iv),
    encryptionVersion: VAULT_ENCRYPTION_VERSION,
  };
}

/** Returns null instead of throwing when the key is wrong or the payload was tampered with. */
export async function decryptText(
  key: CryptoKey,
  ciphertext: string,
  iv: string,
): Promise<string | null> {
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: Uint8Array.from(base64ToBytes(iv)) },
      key,
      Uint8Array.from(base64ToBytes(ciphertext)),
    );
    return textDecoder.decode(plaintext);
  } catch {
    return null;
  }
}

export async function encryptJson(key: CryptoKey, value: unknown): Promise<EncryptedPayload> {
  return encryptText(key, JSON.stringify(value));
}

export async function decryptJson<Value>(
  key: CryptoKey,
  ciphertext: string,
  iv: string,
): Promise<Value | null> {
  const plaintext = await decryptText(key, ciphertext, iv);
  if (plaintext == null) return null;
  try {
    return JSON.parse(plaintext) as Value;
  } catch {
    return null;
  }
}
