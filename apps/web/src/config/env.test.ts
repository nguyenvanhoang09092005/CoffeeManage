import { describe, expect, it } from 'vitest';
import { parseWebEnv } from './env';

describe('parseWebEnv', () => {
  it('parses valid public VITE_ env vars with development defaults', () => {
    const env = parseWebEnv({});
    expect(env).toEqual({
      appEnv: 'development',
      supabaseUrl: 'http://127.0.0.1:54321',
      supabaseAnonKey: '',
      apiUrl: 'http://127.0.0.1:3001',
      attendanceSelfieEnabled: false,
    });
  });

  it('enables attendance selfie only when VITE_ATTENDANCE_SELFIE_ENABLED is explicitly true', () => {
    expect(
      parseWebEnv({ VITE_ATTENDANCE_SELFIE_ENABLED: 'true' }).attendanceSelfieEnabled,
    ).toBe(true);
    expect(
      parseWebEnv({ VITE_ATTENDANCE_SELFIE_ENABLED: 'false' }).attendanceSelfieEnabled,
    ).toBe(false);
  });

  it('rejects invalid URLs', () => {
    expect(() => parseWebEnv({ VITE_SUPABASE_URL: 'invalid-url' })).toThrow();
    expect(() => parseWebEnv({ VITE_API_URL: 'invalid-url' })).toThrow();
  });

  it('never exposes non-VITE server secrets', () => {
    const env = parseWebEnv({
      VITE_APP_ENV: 'production',
      VITE_SUPABASE_URL: 'https://supabase.example.com',
      VITE_SUPABASE_ANON_KEY: 'public-anon-key',
      VITE_API_URL: 'https://api.example.com',
      SUPABASE_SERVICE_ROLE_KEY: 'top-secret-service-key',
      CLOUDINARY_API_SECRET: 'top-secret-cloudinary',
    });

    expect(env).toEqual({
      appEnv: 'production',
      supabaseUrl: 'https://supabase.example.com',
      supabaseAnonKey: 'public-anon-key',
      apiUrl: 'https://api.example.com',
      attendanceSelfieEnabled: false,
    });
    expect(JSON.stringify(env)).not.toContain('top-secret');
  });
});
