import * as z from 'zod/v4-mini';
import type { AppRole, AssuranceLevel } from './types';

export const GENERIC_LOGIN_ERROR = 'Email hoặc mật khẩu không đúng.';
export const GENERIC_MFA_ERROR = 'Mã xác thực không đúng hoặc đã hết hạn. Vui lòng thử lại.';
export const GENERIC_PASSWORD_ERROR = 'Không thể cập nhật mật khẩu. Vui lòng thử lại.';
export const SESSION_EXPIRED_MESSAGE = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';

export const LoginSchema = z.object({
  email: z.pipe(
    z.string().check(z.trim()),
    z.email('Email không hợp lệ.').check(z.maxLength(254)),
  ),
  password: z.string().check(z.minLength(1, 'Vui lòng nhập mật khẩu.'), z.maxLength(128)),
});

export const TotpCodeSchema = z.object({
  code: z
    .string()
    .check(z.trim(), z.regex(/^\d{6}$/, 'Mã xác thực phải gồm đúng 6 chữ số.')),
});

export const ChangePasswordSchema = z
  .object({
    newPassword: z
      .string()
      .check(
        z.minLength(12, 'Mật khẩu phải có ít nhất 12 ký tự.'),
        z.maxLength(128, 'Mật khẩu quá dài.'),
        z.regex(/[A-Z]/, 'Mật khẩu phải có ít nhất 1 chữ hoa.'),
        z.regex(/[a-z]/, 'Mật khẩu phải có ít nhất 1 chữ thường.'),
        z.regex(/[0-9]/, 'Mật khẩu phải có ít nhất 1 chữ số.'),
        z.regex(/[^A-Za-z0-9]/, 'Mật khẩu phải có ít nhất 1 ký tự đặc biệt.'),
      ),
    confirmPassword: z
      .string()
      .check(z.minLength(1, 'Vui lòng xác nhận mật khẩu.'), z.maxLength(128)),
  })
  .check(
    z.refine((data) => data.newPassword === data.confirmPassword, {
      error: 'Mật khẩu xác nhận không khớp.',
      path: ['confirmPassword'],
    }),
  );

export function mapLoginErrorToPublicMessage(_error: unknown): string {
  // Never reveal whether the email exists, is unconfirmed, or is disabled.
  return GENERIC_LOGIN_ERROR;
}

export function requiresMfa(role: AppRole): boolean {
  return role === 'admin' || role === 'manager';
}

export type MfaResolution = 'not_required' | 'needs_enroll' | 'needs_verify' | 'verified';

export function resolveMfaStatus(
  role: AppRole,
  currentLevel: AssuranceLevel,
  verifiedTotpFactorId: string | null,
): MfaResolution {
  if (!requiresMfa(role)) {
    return 'not_required';
  }
  if (!verifiedTotpFactorId) {
    return 'needs_enroll';
  }
  if (currentLevel !== 'aal2') {
    return 'needs_verify';
  }
  return 'verified';
}
