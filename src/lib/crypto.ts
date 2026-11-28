const textEncoder = new TextEncoder();
const PBKDF2_ITERATIONS = 210_000;
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function createSalt(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(16));
}

async function deriveBits(secret: string, salt: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', textEncoder.encode(secret), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: Uint8Array.from(salt).buffer,
      iterations: PBKDF2_ITERATIONS,
    },
    key,
    256,
  );
  return new Uint8Array(bits);
}

export async function hashSecret(
  secret: string,
  existingSalt?: string,
): Promise<{ hash: string; salt: string }> {
  const salt = existingSalt ? base64ToBytes(existingSalt) : createSalt();
  const hash = await deriveBits(secret, salt);
  return { hash: bytesToBase64(hash), salt: bytesToBase64(salt) };
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index]! ^ right[index]!;
  }
  return difference === 0;
}

export async function verifySecret(
  secret: string,
  expectedHash: string,
  salt: string,
): Promise<boolean> {
  const result = await hashSecret(secret, salt);
  return constantTimeEqual(base64ToBytes(result.hash), base64ToBytes(expectedHash));
}

export function normalizeRecoveryCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function generateRecoveryCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const characters = Array.from(
    bytes,
    (byte) => RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length],
  ).join('');
  return `IP-${characters.slice(0, 4)}-${characters.slice(4, 8)}-${characters.slice(8)}`;
}

export async function hashRecoveryCode(
  code: string,
  existingSalt?: string,
): Promise<{ hash: string; salt: string }> {
  return hashSecret(normalizeRecoveryCode(code), existingSalt);
}
