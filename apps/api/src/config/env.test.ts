import { describe, expect, it } from 'vitest';
import { parseApiEnv } from './env.js';

describe('parseApiEnv', () => {
  it('parses valid env with defaults', () => {
    const config = parseApiEnv({});

    expect(config).toEqual({
      appEnv: 'development',
      host: '127.0.0.1',
      port: 3001,
      allowedOrigins: ['http://localhost:5173'],
    });
  });

  it('parses comma-separated ALLOWED_ORIGINS', () => {
    const config = parseApiEnv({
      APP_ENV: 'staging',
      API_HOST: '0.0.0.0',
      API_PORT: '4000',
      ALLOWED_ORIGINS: ' https://app.example.com , http://localhost:5173 ',
    });

    expect(config).toEqual({
      appEnv: 'staging',
      host: '0.0.0.0',
      port: 4000,
      allowedOrigins: ['https://app.example.com', 'http://localhost:5173'],
    });
  });

  it('rejects invalid API_PORT', () => {
    expect(() => parseApiEnv({ API_PORT: '99999' })).toThrow();
    expect(() => parseApiEnv({ API_PORT: 'abc' })).toThrow();
  });

  it('rejects invalid APP_ENV', () => {
    expect(() => parseApiEnv({ APP_ENV: 'invalid' })).toThrow();
  });

  it('rejects malformed origin URL in ALLOWED_ORIGINS', () => {
    expect(() => parseApiEnv({ ALLOWED_ORIGINS: 'not-a-url' })).toThrow();
  });
});
