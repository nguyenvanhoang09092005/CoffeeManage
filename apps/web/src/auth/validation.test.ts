import { describe, expect, it } from 'vitest';
import {
  ChangePasswordSchema,
  GENERIC_LOGIN_ERROR,
  LoginSchema,
  TotpCodeSchema,
  mapLoginErrorToPublicMessage,
  requiresMfa,
  resolveMfaStatus,
} from './validation';

describe('auth validation & security policy', () => {
  it('always returns a generic login error without leaking account existence', () => {
    const rawErrors = [
      new Error('User not found'),
      new Error('Invalid login credentials'),
      new Error('Email not confirmed'),
      { message: 'Account disabled for staff@cafe.vn' },
      null,
    ];

    for (const err of rawErrors) {
      const msg = mapLoginErrorToPublicMessage(err);
      expect(msg).toBe(GENERIC_LOGIN_ERROR);
      expect(msg).not.toMatch(/không tồn tại|not found|disabled|confirmed/i);
    }
  });

  it('requires MFA for admin and manager, but not for staff', () => {
    expect(requiresMfa('admin')).toBe(true);
    expect(requiresMfa('manager')).toBe(true);
    expect(requiresMfa('staff')).toBe(false);
  });

  it('resolves MFA status correctly across roles and AAL levels', () => {
    expect(resolveMfaStatus('staff', 'aal1', null)).toBe('not_required');
    expect(resolveMfaStatus('manager', 'aal1', null)).toBe('needs_enroll');
    expect(resolveMfaStatus('admin', 'aal1', null)).toBe('needs_enroll');
    expect(resolveMfaStatus('manager', 'aal1', 'factor-1')).toBe('needs_verify');
    expect(resolveMfaStatus('admin', 'aal1', 'factor-1')).toBe('needs_verify');
    expect(resolveMfaStatus('manager', 'aal2', 'factor-1')).toBe('verified');
    expect(resolveMfaStatus('admin', 'aal2', 'factor-1')).toBe('verified');
  });

  it('enforces P1 password policy (>=12 chars, 4 character classes, matching confirmation)', () => {
    expect(
      ChangePasswordSchema.safeParse({
        newPassword: 'short',
        confirmPassword: 'short',
      }).success,
    ).toBe(false);

    expect(
      ChangePasswordSchema.safeParse({
        newPassword: 'alllowercase123!',
        confirmPassword: 'alllowercase123!',
      }).success,
    ).toBe(false);

    expect(
      ChangePasswordSchema.safeParse({
        newPassword: 'StrongPass123!',
        confirmPassword: 'DifferentPass123!',
      }).success,
    ).toBe(false);

    expect(
      ChangePasswordSchema.safeParse({
        newPassword: 'StrongPass123!',
        confirmPassword: 'StrongPass123!',
      }).success,
    ).toBe(true);
  });

  it('validates login inputs and 6-digit TOTP codes', () => {
    expect(LoginSchema.safeParse({ email: 'a@cafe.vn', password: 'x' }).success).toBe(true);
    expect(LoginSchema.safeParse({ email: 'bad-email', password: 'x' }).success).toBe(false);
    expect(TotpCodeSchema.safeParse({ code: '123456' }).success).toBe(true);
    expect(TotpCodeSchema.safeParse({ code: '12345' }).success).toBe(false);
    expect(TotpCodeSchema.safeParse({ code: 'abcdef' }).success).toBe(false);
  });
});
