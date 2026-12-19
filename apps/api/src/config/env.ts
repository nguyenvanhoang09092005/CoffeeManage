import { isIP } from 'node:net';
import { z } from 'zod';

const AppEnvSchema = z.enum(['development', 'staging', 'production']);

const TRUSTED_PROXY_KEYWORDS = new Set(['loopback', 'linklocal', 'uniquelocal']);

function isValidOrigin(value: string, requireHttps: boolean): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.origin !== value) {
      return false;
    }
    if (requireHttps) {
      return parsed.protocol === 'https:';
    }
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidTrustedProxyEntry(entry: string): boolean {
  if (TRUSTED_PROXY_KEYWORDS.has(entry)) {
    return true;
  }
  const slashIdx = entry.indexOf('/');
  if (slashIdx === -1) {
    return isIP(entry) !== 0;
  }
  const ip = entry.slice(0, slashIdx);
  const prefixRaw = entry.slice(slashIdx + 1);
  if (!/^\d+$/.test(prefixRaw)) {
    return false;
  }
  const ipVersion = isIP(ip);
  const prefix = Number(prefixRaw);
  if (ipVersion === 4) {
    return prefix >= 0 && prefix <= 32;
  }
  if (ipVersion === 6) {
    return prefix >= 0 && prefix <= 128;
  }
  return false;
}

function parseTrustProxy(rawValue: string | undefined): false | string[] {
  if (rawValue === undefined) {
    return false;
  }
  const trimmed = rawValue.trim();
  if (trimmed.length === 0 || trimmed.toLowerCase() === 'false') {
    return false;
  }
  const entries = trimmed
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  if (entries.length === 0) {
    return false;
  }
  for (const entry of entries) {
    if (!isValidTrustedProxyEntry(entry)) {
      throw new Error(`Invalid TRUST_PROXY entry: ${entry}`);
    }
  }
  return entries;
}

const RawApiEnvSchema = z.object({
  APP_ENV: AppEnvSchema.default('development'),
  API_HOST: z.string().min(1).default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  ALLOWED_ORIGINS: z.string().optional(),
  TRUST_PROXY: z.string().optional(),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  CLOUDINARY_CLOUD_NAME: z.string().trim().min(1).max(120).optional(),
  CLOUDINARY_API_KEY: z.string().trim().min(1).max(120).optional(),
  CLOUDINARY_API_SECRET: z.string().trim().min(1).max(200).optional(),
  DEFAULT_NEW_USER_PASSWORD: z.string().min(12).max(128).optional(),
  WEB_BASE_URL: z.string().url().optional(),
  APP_DOWNLOAD_URL: z.string().url().optional(),
  SMTP_HOST: z.string().trim().min(1).max(200).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  SMTP_USER: z.string().trim().min(1).max(200).optional(),
  SMTP_PASS: z.string().min(1).max(300).optional(),
  SMTP_FROM: z.string().trim().min(3).max(200).optional(),
});

export interface ApiEnv {
  appEnv: 'development' | 'staging' | 'production';
  host: string;
  port: number;
  allowedOrigins: string[];
  trustProxy: false | string[];
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseServiceRoleKey?: string;
  cloudinaryCloudName?: string;
  cloudinaryApiKey?: string;
  cloudinaryApiSecret?: string;
  defaultNewUserPassword?: string;
  webBaseUrl?: string;
  appDownloadUrl?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpFrom?: string;
}

export function parseApiEnv(raw: Record<string, string | undefined>): ApiEnv {
  const parsed = RawApiEnvSchema.parse(raw);
  const isProd = parsed.APP_ENV === 'production';

  const rawOrigins = parsed.ALLOWED_ORIGINS;
  if (isProd && (!rawOrigins || rawOrigins.trim().length === 0)) {
    throw new Error('ALLOWED_ORIGINS must be explicitly configured in production');
  }

  const originsSource = rawOrigins ?? 'http://localhost:5173';
  const origins = originsSource
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (origins.length === 0) {
    throw new Error('ALLOWED_ORIGINS must include at least one valid origin');
  }

  const allowedOrigins = origins.map((origin) => {
    if (!isValidOrigin(origin, isProd)) {
      throw new Error(
        isProd
          ? `Production origin must be exact https:// origin without path/slash: ${origin}`
          : `Origin must be exact http(s):// origin without path/slash: ${origin}`,
      );
    }
    return origin;
  });

  if (isProd) {
    if (!parsed.SUPABASE_URL || !parsed.SUPABASE_URL.startsWith('https://')) {
      throw new Error('SUPABASE_URL (https://) is required in production');
    }
    if (!parsed.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error('SUPABASE_SERVICE_ROLE_KEY is required in production');
    }
  }

  const trustProxy = parseTrustProxy(parsed.TRUST_PROXY);

  return {
    appEnv: parsed.APP_ENV,
    host: parsed.API_HOST,
    port: parsed.API_PORT,
    allowedOrigins,
    trustProxy,
    ...(parsed.SUPABASE_URL ? { supabaseUrl: parsed.SUPABASE_URL } : {}),
    ...(parsed.SUPABASE_ANON_KEY ? { supabaseAnonKey: parsed.SUPABASE_ANON_KEY } : {}),
    ...(parsed.SUPABASE_SERVICE_ROLE_KEY
      ? { supabaseServiceRoleKey: parsed.SUPABASE_SERVICE_ROLE_KEY }
      : {}),
    ...(parsed.CLOUDINARY_CLOUD_NAME
      ? { cloudinaryCloudName: parsed.CLOUDINARY_CLOUD_NAME }
      : {}),
    ...(parsed.CLOUDINARY_API_KEY
      ? { cloudinaryApiKey: parsed.CLOUDINARY_API_KEY }
      : {}),
    ...(parsed.CLOUDINARY_API_SECRET
      ? { cloudinaryApiSecret: parsed.CLOUDINARY_API_SECRET }
      : {}),
    ...(parsed.DEFAULT_NEW_USER_PASSWORD
      ? { defaultNewUserPassword: parsed.DEFAULT_NEW_USER_PASSWORD }
      : {}),
    ...(parsed.WEB_BASE_URL ? { webBaseUrl: parsed.WEB_BASE_URL } : {}),
    ...(parsed.APP_DOWNLOAD_URL ? { appDownloadUrl: parsed.APP_DOWNLOAD_URL } : {}),
    ...(parsed.SMTP_HOST ? { smtpHost: parsed.SMTP_HOST } : {}),
    ...(parsed.SMTP_PORT ? { smtpPort: parsed.SMTP_PORT } : {}),
    ...(parsed.SMTP_USER ? { smtpUser: parsed.SMTP_USER } : {}),
    ...(parsed.SMTP_PASS ? { smtpPass: parsed.SMTP_PASS } : {}),
    ...(parsed.SMTP_FROM ? { smtpFrom: parsed.SMTP_FROM } : {}),
  };
}
