import { describe, expect, it } from 'vitest';
import { getInternalReturnPath } from './navigation';

describe('internal return paths', () => {
  it('keeps local paths and query strings', () => {
    expect(getInternalReturnPath('/wallets?filter=cash')).toBe('/wallets?filter=cash');
  });

  it('rejects external, protocol-relative, backslash, and encoded backslash paths', () => {
    expect(getInternalReturnPath('https://example.com')).toBe('/');
    expect(getInternalReturnPath('//example.com')).toBe('/');
    expect(getInternalReturnPath('/\\example.com')).toBe('/');
    expect(getInternalReturnPath('/%5Cexample.com')).toBe('/');
    expect(getInternalReturnPath(undefined)).toBe('/');
  });
});
