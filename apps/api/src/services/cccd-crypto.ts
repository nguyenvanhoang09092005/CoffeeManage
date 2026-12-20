import crypto from 'node:crypto';

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*()-_=+';
const ALL_CHARS = UPPER + LOWER + DIGITS + SYMBOLS;

/**
 * Generates a cryptographically secure temporary password of at least 16 characters,
 * guaranteed to contain uppercase, lowercase, digit, and symbol characters.
 */
export function generateTemporaryPassword(length = 18): string {
  const targetLength = Math.max(16, Math.min(64, length));
  const chars: string[] = [
    UPPER[crypto.randomInt(UPPER.length)]!,
    LOWER[crypto.randomInt(LOWER.length)]!,
    DIGITS[crypto.randomInt(DIGITS.length)]!,
    SYMBOLS[crypto.randomInt(SYMBOLS.length)]!,
  ];

  while (chars.length < targetLength) {
    chars.push(ALL_CHARS[crypto.randomInt(ALL_CHARS.length)]!);
  }

  // Fisher-Yates shuffle using crypto.randomInt
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }

  return chars.join('');
}

function deriveAesKey(secretMaterial: string): Buffer {
  return crypto
    .createHash('sha256')
    .update(`coffeemanage:cccd:v1:${secretMaterial}`)
    .digest();
}

export function encryptCccd(plainCccd: string, secretMaterial: string): {
  encrypted: string;
  last4: string;
} {
  const normalized = plainCccd.replace(/\s+/g, '');
  const key = deriveAesKey(secretMaterial);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    encrypted: `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`,
    last4: normalized.slice(-4),
  };
}

export function decryptCccd(encrypted: string, secretMaterial: string): string | null {
  const parts = encrypted.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  try {
    const key = deriveAesKey(secretMaterial);
    const iv = Buffer.from(parts[1]!, 'base64url');
    const tag = Buffer.from(parts[2]!, 'base64url');
    if (tag.length !== 16) return null;
    const ciphertext = Buffer.from(parts[3]!, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plain.toString('utf8');
  } catch {
    return null;
  }
}

export function maskCccd(last4: string | null | undefined): string | null {
  if (!last4 || !/^\d{4}$/.test(last4)) return null;
  return `********${last4}`;
}
