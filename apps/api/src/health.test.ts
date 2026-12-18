import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import type { ApiEnv } from './config/env.js';

const baseConfig: ApiEnv = {
  appEnv: 'development',
  host: '127.0.0.1',
  port: 4000,
  allowedOrigins: ['http://localhost:5173'],
  trustProxy: false,
};

describe('Health endpoints (/health and /healthz)', () => {
  it('returns 200 ok with uptime and checks on /health and /healthz', async () => {
    const app = buildApp(baseConfig, {
      logger: false,
      healthCheck: async () => ({ database: 'ok' }),
    });

    for (const path of ['/health', '/healthz']) {
      const res = await app.inject({ method: 'GET', url: path });
      expect(res.statusCode).toBe(200);
      const body = res.json() as {
        status: string;
        env: string;
        serverTime: string;
        uptimeSeconds: number;
        checks: Record<string, string>;
      };
      expect(body.status).toBe('ok');
      expect(body.env).toBe('development');
      expect(typeof body.serverTime).toBe('string');
      expect(typeof body.uptimeSeconds).toBe('number');
      expect(body.checks.database).toBe('ok');
    }

    await app.close();
  });

  it('returns 503 degraded without leaking internal error details when healthCheck fails', async () => {
    const app = buildApp(baseConfig, {
      logger: false,
      healthCheck: async () => {
        throw new Error('FATAL: password authentication failed for user postgres');
      },
    });

    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(503);
    const body = res.json() as {
      status: string;
      checks: Record<string, string>;
    };
    expect(body.status).toBe('degraded');
    expect(body.checks.database).toBe('error');
    expect(JSON.stringify(body)).not.toContain('password');
    expect(JSON.stringify(body)).not.toContain('FATAL');

    await app.close();
  });
});
