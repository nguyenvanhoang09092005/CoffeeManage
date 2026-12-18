import { afterEach, describe, expect, it } from 'vitest';
import { buildApp, LOG_REDACT_PATHS } from './app.js';
import type { ApiEnv } from './config/env.js';

const baseConfig: ApiEnv = {
  appEnv: 'development',
  host: '127.0.0.1',
  port: 3001,
  allowedOrigins: ['http://localhost:5173'],
};

describe('buildApp', () => {
  const apps: Array<ReturnType<typeof buildApp>> = [];

  afterEach(async () => {
    while (apps.length > 0) {
      const app = apps.pop();
      if (app) {
        await app.close();
      }
    }
  });

  it('returns ok status and UTC ISO serverTime from GET /health', async () => {
    const app = buildApp(baseConfig, { logger: false });
    apps.push(app);

    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);

    const body = res.json() as { status: string; env: string; serverTime: string };
    expect(body.status).toBe('ok');
    expect(body.env).toBe('development');
    expect(Number.isNaN(Date.parse(body.serverTime))).toBe(false);
    expect(body.serverTime.endsWith('Z')).toBe(true);
  });

  it('returns uniform error shape for unknown routes', async () => {
    const app = buildApp(baseConfig, { logger: false });
    apps.push(app);

    const res = await app.inject({ method: 'GET', url: '/does-not-exist' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Resource not found',
      },
    });
  });

  it('masks internal error details on 500 responses', async () => {
    const app = buildApp(baseConfig, { logger: false });
    apps.push(app);

    app.get('/boom', async () => {
      throw new Error('secret database password leaked');
    });

    const res = await app.inject({ method: 'GET', url: '/boom' });
    expect(res.statusCode).toBe(500);
    const body = res.json() as { error: { code: string; message: string } };
    expect(body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });
    expect(res.body).not.toContain('secret database password');
  });

  it('allows configured CORS origin and blocks disallowed origins', async () => {
    const app = buildApp(baseConfig, { logger: false });
    apps.push(app);

    const allowed = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'http://localhost:5173' },
    });
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const blocked = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://evil.example.com' },
    });
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('applies helmet security headers', async () => {
    const app = buildApp(baseConfig, { logger: false });
    apps.push(app);

    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('redacts sensitive headers and personal data in logger config', () => {
    expect(LOG_REDACT_PATHS).toEqual(
      expect.arrayContaining([
        'req.headers.authorization',
        'req.headers.cookie',
        '*.password',
        '*.token',
        '*.cccd',
        '*.bank_account',
      ]),
    );
  });
});
