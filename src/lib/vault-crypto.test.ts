import { describe, expect, it } from 'vitest';
import {
  createVaultSalt,
  decryptJson,
  decryptText,
  deriveVaultKey,
  encryptJson,
  encryptText,
} from '@/lib/vault-crypto';
import { generatePassword, PASSWORD_MIN_LENGTH } from '@/lib/password-generator';

const iterations = 10_000;

describe('vault crypto', () => {
  it('round-trips text and JSON with a derived AES-GCM key', async () => {
    const salt = createVaultSalt();
    const key = await deriveVaultKey('vault-pin-123', salt, iterations);
    const encrypted = await encryptText(key, 'rahasia-akun');
    expect(encrypted.ciphertext).not.toContain('rahasia-akun');
    expect(await decryptText(key, encrypted.ciphertext, encrypted.iv)).toBe('rahasia-akun');

    const payload = { email: 'me@example.com', password: 'P@ssw0rd!', customFields: [] };
    const json = await encryptJson(key, payload);
    expect(await decryptJson(key, json.ciphertext, json.iv)).toEqual(payload);
  });

  it('uses a fresh IV for every encryption', async () => {
    const key = await deriveVaultKey('vault-pin-123', createVaultSalt(), iterations);
    const first = await encryptText(key, 'same plaintext');
    const second = await encryptText(key, 'same plaintext');
    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });

  it('fails cleanly with a wrong PIN instead of throwing', async () => {
    const salt = createVaultSalt();
    const key = await deriveVaultKey('correct-pin', salt, iterations);
    const encrypted = await encryptJson(key, { password: 'secret' });
    const wrongKey = await deriveVaultKey('wrong-pin', salt, iterations);
    await expect(decryptJson(wrongKey, encrypted.ciphertext, encrypted.iv)).resolves.toBeNull();
    await expect(decryptText(wrongKey, encrypted.ciphertext, encrypted.iv)).resolves.toBeNull();
  });

  it('rejects tampered ciphertext and malformed input without throwing', async () => {
    const key = await deriveVaultKey('vault-pin-123', createVaultSalt(), iterations);
    const encrypted = await encryptText(key, 'tamper me');
    const tampered = `${encrypted.ciphertext.slice(0, -2)}AA`;
    expect(await decryptText(key, tampered, encrypted.iv)).toBeNull();
    expect(await decryptText(key, 'not-base64', encrypted.iv)).toBeNull();
    expect(await decryptJson(key, encrypted.ciphertext, 'bad-iv')).toBeNull();
  });
});

describe('password generator', () => {
  it('produces the requested length with mixed character classes', () => {
    const password = generatePassword(20);
    expect(password).toHaveLength(20);
    expect(password).toMatch(/[a-z]/);
    expect(password).toMatch(/[A-Z]/);
    expect(password).toMatch(/[0-9]/);
    expect(password).toMatch(/[!@#$%&*?\-_+=]/);
  });

  it('never goes below the minimum length and varies output', () => {
    expect(generatePassword(2)).toHaveLength(PASSWORD_MIN_LENGTH);
    expect(generatePassword()).toHaveLength(16);
    expect(generatePassword()).not.toBe(generatePassword());
  });
});
