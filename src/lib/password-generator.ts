const LOWERCASE = 'abcdefghijkmnopqrstuvwxyz';
const UPPERCASE = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%&*?-_+=';
const POOLS = [LOWERCASE, UPPERCASE, DIGITS, SYMBOLS] as const;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_DEFAULT_LENGTH = 16;

function randomIndex(max: number): number {
  const buffer = crypto.getRandomValues(new Uint32Array(1));
  return buffer[0]! % max;
}

export function generatePassword(length: number = PASSWORD_DEFAULT_LENGTH): string {
  const size = Math.min(64, Math.max(PASSWORD_MIN_LENGTH, Math.floor(length)));
  const characters = POOLS.map((pool) => pool[randomIndex(pool.length)]!);
  const combined = POOLS.join('');
  while (characters.length < size) {
    characters.push(combined[randomIndex(combined.length)]!);
  }
  for (let index = characters.length - 1; index > 0; index -= 1) {
    const swap = randomIndex(index + 1);
    const current = characters[index]!;
    characters[index] = characters[swap]!;
    characters[swap] = current;
  }
  return characters.join('');
}
