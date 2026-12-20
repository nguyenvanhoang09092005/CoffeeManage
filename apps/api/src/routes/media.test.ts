import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import type { ApiEnv } from '../config/env.js';
import type { AuthActor, AuthVerifier } from '../services/admin-users.js';

const BRANCH_1 = '11111111-1111-1111-1111-111111111111';
const BRANCH_2 = '22222222-2222-2222-2222-222222222222';
const ADMIN_ID = '00000000-0000-0000-0000-0000000000a1';
const MANAGER_ID = '00000000-0000-0000-0000-0000000000b1';
const STAFF_ID = '00000000-0000-0000-0000-0000000000c1';
const LOCKED_MANAGER_ID = '00000000-0000-0000-0000-0000000000e1';

const cloudinaryConfig: ApiEnv = {
  appEnv: 'development',
  host: '127.0.0.1',
  port: 3001,
  allowedOrigins: ['http://localhost:5173'],
  trustProxy: false,
  cloudinaryCloudName: 'demo-cafe-cloud',
  cloudinaryApiKey: 'test-cloudinary-key',
  cloudinaryApiSecret: 'test-cloudinary-secret-value',
};

function createStubVerifier(): AuthVerifier {
  const actors: Record<string, AuthActor> = {
    'admin-token': {
      id: ADMIN_ID,
      role: 'admin',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal2',
      passwordAuthAt: Math.floor(Date.now() / 1000),
    },
    'manager-token': {
      id: MANAGER_ID,
      role: 'manager',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal1',
      passwordAuthAt: Math.floor(Date.now() / 1000),
    },
    'staff-token': {
      id: STAFF_ID,
      role: 'staff',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal1',
      passwordAuthAt: Math.floor(Date.now() / 1000),
    },
    'locked-manager-token': {
      id: LOCKED_MANAGER_ID,
      role: 'manager',
      branchId: BRANCH_1,
      isActive: false,
      aal: 'aal1',
      passwordAuthAt: Math.floor(Date.now() / 1000),
    },
  };

  return {
    verifyBearerToken: vi.fn(async (token: string) => actors[token] ?? null),
  };
}

describe('POST /media/cloudinary-signature', () => {
  const apps: Array<ReturnType<typeof buildApp>> = [];

  afterEach(async () => {
    while (apps.length > 0) {
      const app = apps.pop();
      if (app) await app.close();
    }
  });

  function createTestApp(config: ApiEnv = cloudinaryConfig, mediaRateLimitMax = 20) {
    const app = buildApp(config, {
      logger: false,
      authVerifier: createStubVerifier(),
      mediaRateLimitMax,
    });
    apps.push(app);
    return app;
  }

  it('signs upload params with fixed branch folder, allowed_formats, and SHA-1 signature for manager', async () => {
    const app = createTestApp();
    const res = await app.inject({
      method: 'POST',
      url: '/media/cloudinary-signature',
      headers: { authorization: 'Bearer manager-token' },
      payload: {
        file_size: 420_000,
        format: 'webp',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.cloudName).toBe('demo-cafe-cloud');
    expect(body.apiKey).toBe('test-cloudinary-key');
    expect(body.folder).toBe(`cafe-erp/menu/${BRANCH_1}`);
    expect(body.allowedFormats).toEqual(['jpg', 'jpeg', 'png', 'webp']);
    expect(body.maxFileSize).toBe(20_971_520);
    expect(body.uploadUrl).toBe('https://api.cloudinary.com/v1_1/demo-cafe-cloud/image/upload');
    expect(typeof body.timestamp).toBe('number');

    const expectedStringToSign = `allowed_formats=jpg,jpeg,png,webp&folder=cafe-erp/menu/${BRANCH_1}&timestamp=${body.timestamp}${cloudinaryConfig.cloudinaryApiSecret}`;
    const expectedSig = createHash('sha1').update(expectedStringToSign).digest('hex');
    expect(body.signature).toBe(expectedSig);
  });

  it('allows admin to sign upload for a specified branch_id', async () => {
    const app = createTestApp();
    const res = await app.inject({
      method: 'POST',
      url: '/media/cloudinary-signature',
      headers: { authorization: 'Bearer admin-token' },
      payload: {
        file_size: 120_000,
        format: 'png',
        branch_id: BRANCH_2,
      },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().folder).toBe(`cafe-erp/menu/${BRANCH_2}`);
  });

  it('forbids manager from requesting upload signature for another branch', async () => {
    const app = createTestApp();
    const res = await app.inject({
      method: 'POST',
      url: '/media/cloudinary-signature',
      headers: { authorization: 'Bearer manager-token' },
      payload: {
        file_size: 120_000,
        format: 'jpg',
        branch_id: BRANCH_2,
      },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
  });

  it('forbids staff, locked manager, and unauthenticated callers', async () => {
    const app = createTestApp();

    const noAuth = await app.inject({
      method: 'POST',
      url: '/media/cloudinary-signature',
      payload: { file_size: 1000, format: 'jpg' },
    });
    expect(noAuth.statusCode).toBe(401);

    const staffRes = await app.inject({
      method: 'POST',
      url: '/media/cloudinary-signature',
      headers: { authorization: 'Bearer staff-token' },
      payload: { file_size: 1000, format: 'jpg' },
    });
    expect(staffRes.statusCode).toBe(403);

    const lockedRes = await app.inject({
      method: 'POST',
      url: '/media/cloudinary-signature',
      headers: { authorization: 'Bearer locked-manager-token' },
      payload: { file_size: 1000, format: 'jpg' },
    });
    expect(lockedRes.statusCode).toBe(403);
    expect(lockedRes.json().error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('rejects oversized files, disallowed formats, and client-supplied folder injection', async () => {
    const app = createTestApp();

    const tooBig = await app.inject({
      method: 'POST',
      url: '/media/cloudinary-signature',
      headers: { authorization: 'Bearer manager-token' },
      payload: { file_size: 21_000_000, format: 'jpg' },
    });
    expect(tooBig.statusCode).toBe(400);

    const badFormat = await app.inject({
      method: 'POST',
      url: '/media/cloudinary-signature',
      headers: { authorization: 'Bearer manager-token' },
      payload: { file_size: 10_000, format: 'svg' },
    });
    expect(badFormat.statusCode).toBe(400);

    const extraField = await app.inject({
      method: 'POST',
      url: '/media/cloudinary-signature',
      headers: { authorization: 'Bearer manager-token' },
      payload: { file_size: 10_000, format: 'png', folder: 'hacked/path' },
    });
    expect(extraField.statusCode).toBe(400);
  });

  it('returns 503 when Cloudinary credentials are not configured', async () => {
    const app = createTestApp({
      appEnv: 'development',
      host: '127.0.0.1',
      port: 3001,
      allowedOrigins: ['http://localhost:5173'],
      trustProxy: false,
    });

    const res = await app.inject({
      method: 'POST',
      url: '/media/cloudinary-signature',
      headers: { authorization: 'Bearer manager-token' },
      payload: { file_size: 10_000, format: 'jpg' },
    });

    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe('MEDIA_NOT_CONFIGURED');
  });

  it('enforces route rate limit', async () => {
    const app = createTestApp(cloudinaryConfig, 2);

    const r1 = await app.inject({
      method: 'POST',
      url: '/media/cloudinary-signature',
      headers: { authorization: 'Bearer manager-token' },
      payload: { file_size: 10_000, format: 'jpg' },
    });
    const r2 = await app.inject({
      method: 'POST',
      url: '/media/cloudinary-signature',
      headers: { authorization: 'Bearer manager-token' },
      payload: { file_size: 10_000, format: 'jpg' },
    });
    const r3 = await app.inject({
      method: 'POST',
      url: '/media/cloudinary-signature',
      headers: { authorization: 'Bearer manager-token' },
      payload: { file_size: 10_000, format: 'jpg' },
    });

    expect(r1.statusCode).toBe(200);
    expect(r2.statusCode).toBe(200);
    expect(r3.statusCode).toBe(429);
  });
});
