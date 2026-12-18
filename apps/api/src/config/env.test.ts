import { describe, expect, it } from 'vitest';
import { parseApiEnv } from './env.js';

describe('parseApiEnv', () => {
  it('parses valid development env with defaults', () => {
    const config = parseApiEnv({});

    expect(config).toEqual({
      appEnv: 'development',
      host: '127.0.0.1',
      port: 3001,
      allowedOrigins: ['http://localhost:5173'],
      trustProxy: false,
    });
  });

  it('parses comma-separated ALLOWED_ORIGINS and TRUST_PROXY CIDRs', () => {
    const config = parseApiEnv({
      APP_ENV: 'staging',
      API_HOST: '0.0.0.0',
      API_PORT: '4000',
      ALLOWED_ORIGINS: ' https://app.example.com , http://localhost:5173 ',
      TRUST_PROXY: '127.0.0.1, 172.18.0.0/16',
    });

    expect(config).toEqual({
      appEnv: 'staging',
      host: '0.0.0.0',
      port: 4000,
      allowedOrigins: ['https://app.example.com', 'http://localhost:5173'],
      trustProxy: ['127.0.0.1', '172.18.0.0/16'],
    });
  });

  it('rejects wildcard or invalid TRUST_PROXY values', () => {
    expect(() => parseApiEnv({ TRUST_PROXY: 'true' })).toThrow();
    expect(() => parseApiEnv({ TRUST_PROXY: 'not-an-ip' })).toThrow();
  });

  it('rejects invalid API_PORT and APP_ENV', () => {
    expect(() => parseApiEnv({ API_PORT: '99999' })).toThrow();
    expect(() => parseApiEnv({ API_PORT: 'abc' })).toThrow();
    expect(() => parseApiEnv({ APP_ENV: 'invalid' })).toThrow();
  });

  it('rejects malformed origin URL or origin with path/trailing slash', () => {
    expect(() => parseApiEnv({ ALLOWED_ORIGINS: 'not-a-url' })).toThrow();
    expect(() => parseApiEnv({ ALLOWED_ORIGINS: 'https://app.example.com/' })).toThrow();
    expect(() => parseApiEnv({ ALLOWED_ORIGINS: 'https://app.example.com/path' })).toThrow();
  });

  it('fails fast in production when SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or explicit https ALLOWED_ORIGINS are missing', () => {
    expect(() =>
      parseApiEnv({
        APP_ENV: 'production',
      }),
    ).toThrow();

    expect(() =>
      parseApiEnv({
        APP_ENV: 'production',
        SUPABASE_URL: 'https://db.example.com',
        SUPABASE_SERVICE_ROLE_KEY: 'srv-key-123',
      }),
    ).toThrow();

    expect(() =>
      parseApiEnv({
        APP_ENV: 'production',
        SUPABASE_URL: 'https://db.example.com',
        SUPABASE_SERVICE_ROLE_KEY: 'srv-key-123',
        ALLOWED_ORIGINS: 'http://app.example.com',
      }),
    ).toThrow();

    expect(() =>
      parseApiEnv({
        APP_ENV: 'production',
        SUPABASE_URL: 'http://db.example.com',
        SUPABASE_SERVICE_ROLE_KEY: 'srv-key-123',
        ALLOWED_ORIGINS: 'https://app.example.com',
      }),
    ).toThrow();
  });

  it('accepts complete strict production env', () => {
    const config = parseApiEnv({
      APP_ENV: 'production',
      SUPABASE_URL: 'https://db.example.com',
      SUPABASE_SERVICE_ROLE_KEY: 'srv-key-123',
      ALLOWED_ORIGINS: 'https://cafe.example.com',
      TRUST_PROXY: '172.18.0.0/16',
    });

    expect(config).toEqual({
      appEnv: 'production',
      host: '127.0.0.1',
      port: 3001,
      allowedOrigins: ['https://cafe.example.com'],
      trustProxy: ['172.18.0.0/16'],
      supabaseUrl: 'https://db.example.com',
      supabaseServiceRoleKey: 'srv-key-123',
    });
  });
});
