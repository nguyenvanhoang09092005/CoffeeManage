import { afterEach, describe, expect, it } from 'vitest';
import { buildApp, LOG_REDACT_PATHS } from './app.js';
import type { ApiEnv } from './config/env.js';

const baseConfig: ApiEnv = {
  appEnv: 'development',
  host: '127.0.0.1',
  port: 3001,
  allowedOrigins: ['http://localhost:5173'],
  trustProxy: false,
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

  it('returns 413 PAYLOAD_TOO_LARGE for bodies exceeding 100 KB and 400 BAD_REQUEST for invalid JSON', async () => {
    const app = buildApp(baseConfig, { logger: false });
    apps.push(app);

    app.post('/echo', async (request) => ({ ok: Boolean(request.body) }));

    const huge = JSON.stringify({ data: 'x'.repeat(110_000) });
    const res413 = await app.inject({
      method: 'POST',
      url: '/echo',
      headers: { 'content-type': 'application/json' },
      payload: huge,
    });
    expect(res413.statusCode).toBe(413);
    expect(res413.json().error.code).toBe('PAYLOAD_TOO_LARGE');

    const res400 = await app.inject({
      method: 'POST',
      url: '/echo',
      headers: { 'content-type': 'application/json' },
      payload: '{bad-json',
    });
    expect(res400.statusCode).toBe(400);
    expect(res400.json().error.code).toBe('BAD_REQUEST');
  });

  it('sets requestTimeout to 15000ms on underlying HTTP server', () => {
    const app = buildApp(baseConfig, { logger: false });
    apps.push(app);

    expect(app.server.requestTimeout).toBe(15_000);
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

  it('redacts deeply nested secrets, tokens, PII, and salary fields in real pino log output', () => {
    expect(LOG_REDACT_PATHS).toEqual(
      expect.arrayContaining([
        'req.headers.authorization',
        'req.headers.cookie',
        'req.body.password',
        '*.password',
        '*.*.password',
        '*.token',
        '*.*.token',
        '*.access_token',
        '*.refresh_token',
        '*.cccd',
        '*.bank_account',
        '*.phone',
        '*.email',
        '*.full_name',
        '*.salary',
        '*.net_pay',
        '*.gross_pay',
      ]),
    );

    const chunks: string[] = [];
    const app = buildApp(baseConfig, {
      logger: true,
      loggerStream: {
        write(chunk: string) {
          chunks.push(chunk);
        },
      },
    });
    apps.push(app);

    app.log.info(
      {
        req: {
          headers: { authorization: 'Bearer secret-bearer-999' },
          body: { password: 'Body#Password123' },
        },
        nested: {
          inner: { password: 'Deep#Password123', token: 'deep-token-888' },
        },
        auth: {
          access_token: 'acc-tok-777',
          refresh_token: 'ref-tok-666',
        },
        employee: {
          phone: '0901234567',
          email: 'staff@coffee.vn',
          full_name: 'Nguyen Van Secret',
          salary: 12000000,
          net_pay: 10500000,
          gross_pay: 12500000,
          cccd: '079099001122',
        },
      },
      'redaction verification',
    );

    const output = chunks.join('');
    expect(output).toContain('[REDACTED]');
    for (const secret of [
      'secret-bearer-999',
      'Body#Password123',
      'Deep#Password123',
      'deep-token-888',
      'acc-tok-777',
      'ref-tok-666',
      '0901234567',
      'staff@coffee.vn',
      'Nguyen Van Secret',
      '12000000',
      '10500000',
      '12500000',
      '079099001122',
    ]) {
      expect(output).not.toContain(secret);
    }
  });
});
