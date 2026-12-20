import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import type { ApiEnv } from './config/env.js';

const config: ApiEnv = {
  appEnv: 'development',
  host: '127.0.0.1',
  port: 3001,
  allowedOrigins: ['http://localhost:5173'],
  trustProxy: false,
};

// app.inject() on PATCH alone does not enforce browser CORS preflight.
describe('browser CORS preflight for authenticated API clients', () => {
  const apps: ReturnType<typeof buildApp>[] = [];
  afterEach(async () => {
    await Promise.all(apps.splice(0).map(app => app.close()));
  });

  it.each([
    ['GET', '/admin/users'],
    ['GET', '/admin/users/00000000-0000-4000-8000-000000000001'],
    ['POST', '/admin/users'],
    ['POST', '/admin/users/00000000-0000-4000-8000-000000000001/lock'],
    ['POST', '/admin/users/00000000-0000-4000-8000-000000000001/unlock'],
    ['PATCH', '/admin/users/00000000-0000-4000-8000-000000000001'],
    ['PATCH', '/admin/branches/00000000-0000-4000-8000-000000000001'],
    ['PATCH', '/admin/settings'],
    ['DELETE', '/admin/users/00000000-0000-4000-8000-000000000001'],
  ])('allows browser %s %s with bearer and JSON headers', async (method, url) => {
    const app = buildApp(config, { logger: false });
    apps.push(app);
    const response = await app.inject({
      method: 'OPTIONS', url,
      headers: {
        origin: 'http://localhost:5173',
        'access-control-request-method': method,
        'access-control-request-headers': 'authorization,content-type',
      },
    });
    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(String(response.headers['access-control-allow-methods']).split(/,\s*/)).toContain(method);
    expect(String(response.headers['access-control-allow-headers']).toLowerCase()).toContain('authorization');
    expect(String(response.headers['access-control-allow-headers']).toLowerCase()).toContain('content-type');
  });

  it('does not grant preflight to an untrusted origin', async () => {
    const app = buildApp(config, { logger: false });
    apps.push(app);
    const response = await app.inject({
      method: 'OPTIONS', url: '/admin/users/00000000-0000-4000-8000-000000000001',
      headers: {
        origin: 'https://untrusted.example',
        'access-control-request-method': 'PATCH',
        'access-control-request-headers': 'authorization,content-type',
      },
    });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});
