import { z } from 'zod';

const AppEnvSchema = z.enum(['development', 'staging', 'production']);

const OriginSchema = z
  .string()
  .url()
  .refine(
    (value) => value.startsWith('http://') || value.startsWith('https://'),
    'Origin must use http or https protocol',
  );

const RawApiEnvSchema = z.object({
  APP_ENV: AppEnvSchema.default('development'),
  API_HOST: z.string().min(1).default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  ALLOWED_ORIGINS: z.string().default('http://localhost:5173'),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
});

export interface ApiEnv {
  appEnv: 'development' | 'staging' | 'production';
  host: string;
  port: number;
  allowedOrigins: string[];
  supabaseUrl?: string;
  supabaseServiceRoleKey?: string;
}

export function parseApiEnv(raw: Record<string, string | undefined>): ApiEnv {
  const parsed = RawApiEnvSchema.parse(raw);

  const origins = parsed.ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (origins.length === 0) {
    throw new Error('ALLOWED_ORIGINS must include at least one valid origin');
  }

  const allowedOrigins = origins.map((origin) => OriginSchema.parse(origin));

  return {
    appEnv: parsed.APP_ENV,
    host: parsed.API_HOST,
    port: parsed.API_PORT,
    allowedOrigins,
    ...(parsed.SUPABASE_URL ? { supabaseUrl: parsed.SUPABASE_URL } : {}),
    ...(parsed.SUPABASE_SERVICE_ROLE_KEY
      ? { supabaseServiceRoleKey: parsed.SUPABASE_SERVICE_ROLE_KEY }
      : {}),
  };
}
