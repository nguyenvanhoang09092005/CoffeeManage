import { describe, expect, it } from 'vitest';
import {
  decryptCccd,
  encryptCccd,
  generateTemporaryPassword,
  maskCccd,
} from './cccd-crypto.js';

describe('cccd-crypto & temporary password', () => {
  it('generates temporary password >= 16 chars with all required character classes', () => {
    for (let i = 0; i < 20; i += 1) {
      const pw = generateTemporaryPassword();
      expect(pw.length).toBeGreaterThanOrEqual(16);
      expect(/[a-z]/.test(pw)).toBe(true);
      expect(/[A-Z]/.test(pw)).toBe(true);
      expect(/[0-9]/.test(pw)).toBe(true);
      expect(/[^A-Za-z0-9]/.test(pw)).toBe(true);
    }
  });

  it('encrypts, decrypts, and masks CCCD without storing plaintext', () => {
    const secret = 'test-secret-material-not-real';
    const { encrypted, last4 } = encryptCccd('079099012345', secret);
    expect(last4).toBe('2345');
    expect(encrypted).not.toContain('079099012345');
    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(decryptCccd(encrypted, secret)).toBe('079099012345');
    expect(decryptCccd(encrypted, 'wrong-secret')).toBeNull();
    expect(maskCccd(last4)).toBe('********2345');
    expect(maskCccd(null)).toBeNull();
  });
});
