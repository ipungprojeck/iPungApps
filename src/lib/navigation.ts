export function getInternalReturnPath(value: unknown): string {
  if (typeof value !== 'string') return '/';
  if (!value.startsWith('/') || value.startsWith('//')) return '/';
  if (value.includes('\\') || /%5c/i.test(value)) return '/';
  if ([...value].some((character) => character.charCodeAt(0) < 32)) return '/';
  return value;
}
