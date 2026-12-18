import * as z from 'zod/v4-mini';

const AppEnvSchema = z.enum(['development', 'staging', 'production']);

const WebEnvSchema = z.object({
  VITE_APP_ENV: z._default(AppEnvSchema, 'development'),
  VITE_SUPABASE_URL: z._default(z.url(), 'http://127.0.0.1:54321'),
  VITE_SUPABASE_ANON_KEY: z._default(z.string(), ''),
  VITE_API_URL: z._default(z.url(), 'http://127.0.0.1:3001'),
  VITE_ATTENDANCE_SELFIE_ENABLED: z._default(
    z.optional(z.enum(['true', 'false'])),
    'false',
  ),
});

export interface WebEnv {
  appEnv: 'development' | 'staging' | 'production';
  supabaseUrl: string;
  supabaseAnonKey: string;
  apiUrl: string;
  attendanceSelfieEnabled: boolean;
}

export function parseWebEnv(raw: Record<string, unknown>): WebEnv {
  const parsed = WebEnvSchema.parse({
    VITE_APP_ENV: raw.VITE_APP_ENV,
    VITE_SUPABASE_URL: raw.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: raw.VITE_SUPABASE_ANON_KEY,
    VITE_API_URL: raw.VITE_API_URL,
    VITE_ATTENDANCE_SELFIE_ENABLED: raw.VITE_ATTENDANCE_SELFIE_ENABLED,
  });

  return {
    appEnv: parsed.VITE_APP_ENV,
    supabaseUrl: parsed.VITE_SUPABASE_URL,
    supabaseAnonKey: parsed.VITE_SUPABASE_ANON_KEY,
    apiUrl: parsed.VITE_API_URL,
    attendanceSelfieEnabled: parsed.VITE_ATTENDANCE_SELFIE_ENABLED === 'true',
  };
}
