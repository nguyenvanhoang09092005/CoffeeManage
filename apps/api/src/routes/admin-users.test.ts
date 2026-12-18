import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import type { ApiEnv } from '../config/env.js';
import {
  extractAalFromVerifiedJwt,
  type AdminUserService,
  type AuditRecordInput,
  type AuthActor,
  type AuthVerifier,
} from '../services/admin-users.js';

const baseConfig: ApiEnv = {
  appEnv: 'development',
  host: '127.0.0.1',
  port: 3001,
  allowedOrigins: ['http://localhost:5173'],
};

const ADMIN_ID = '00000000-0000-0000-0000-0000000000a1';
const MANAGER_ID = '00000000-0000-0000-0000-0000000000b1';
const STAFF_ID = '00000000-0000-0000-0000-0000000000c1';
const BRANCH_1 = '11111111-1111-1111-1111-111111111111';
const BRANCH_2 = '22222222-2222-2222-2222-222222222222';
const NEW_USER_ID = '00000000-0000-0000-0000-0000000000e1';

function createStubAuthVerifier(tokens: Record<string, AuthActor | null>): AuthVerifier {
  return {
    verifyBearerToken: vi.fn(async (token: string) => tokens[token] ?? null),
  };
}

function createStubAdminService() {
  const audits: AuditRecordInput[] = [];
  const createUser = vi.fn(async (actor: AuthActor, input: {
    email: string;
    password: string;
    full_name: string;
    phone?: string;
    role: 'admin' | 'manager' | 'staff';
    branch_id: string;
  }) => {
    audits.push({
      actor: actor.id,
      actor_role: actor.role,
      action: 'ADMIN_CREATE_USER',
      entity: 'profiles',
      entity_id: NEW_USER_ID,
      old_data: null,
      new_data: {
        role: input.role,
        branch_id: input.branch_id,
        is_active: true,
      },
    });
    return {
      id: NEW_USER_ID,
      email: input.email,
      full_name: input.full_name,
      role: input.role,
      branch_id: input.branch_id,
      is_active: true,
    };
  });

  const updateUserAccess = vi.fn(async (
    actor: AuthActor,
    userId: string,
    patch: { role?: 'admin' | 'manager' | 'staff'; branch_id?: string; is_active?: boolean },
  ) => {
    if (userId !== STAFF_ID) {
      return null;
    }
    const updated = {
      id: userId,
      role: patch.role ?? 'staff',
      branch_id: patch.branch_id ?? BRANCH_1,
      is_active: patch.is_active ?? true,
    };
    audits.push({
      actor: actor.id,
      actor_role: actor.role,
      action: 'ADMIN_UPDATE_USER_ACCESS',
      entity: 'profiles',
      entity_id: userId,
      old_data: { role: 'staff', branch_id: BRANCH_1, is_active: true },
      new_data: {
        role: updated.role,
        branch_id: updated.branch_id,
        is_active: updated.is_active,
      },
    });
    return updated;
  });

  const service: AdminUserService = {
    createUser,
    updateUserAccess,
  };

  return { service, audits, createUser, updateUserAccess };
}

describe('extractAalFromVerifiedJwt', () => {
  it('extracts aal claim from JWT payload', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: ADMIN_ID, aal: 'aal2' })).toString('base64url');
    expect(extractAalFromVerifiedJwt(`${header}.${payload}.sig`)).toBe('aal2');
  });

  it('returns null for malformed token', () => {
    expect(extractAalFromVerifiedJwt('not-a-jwt')).toBeNull();
  });
});

describe('Admin user routes (/admin/users)', () => {
  const apps: Array<ReturnType<typeof buildApp>> = [];

  const tokens: Record<string, AuthActor> = {
    'admin-aal2': { id: ADMIN_ID, role: 'admin', branchId: BRANCH_1, isActive: true, aal: 'aal2' },
    'admin-aal1': { id: ADMIN_ID, role: 'admin', branchId: BRANCH_1, isActive: true, aal: 'aal1' },
    'admin-inactive': { id: ADMIN_ID, role: 'admin', branchId: BRANCH_1, isActive: false, aal: 'aal2' },
    'manager-aal2': { id: MANAGER_ID, role: 'manager', branchId: BRANCH_1, isActive: true, aal: 'aal2' },
    'staff-aal2': { id: STAFF_ID, role: 'staff', branchId: BRANCH_1, isActive: true, aal: 'aal2' },
  };

  afterEach(async () => {
    while (apps.length > 0) {
      const app = apps.pop();
      if (app) await app.close();
    }
  });

  function setupApp(adminRateLimitMax = 10) {
    const authVerifier = createStubAuthVerifier(tokens);
    const stub = createStubAdminService();
    const app = buildApp(baseConfig, {
      logger: false,
      authVerifier,
      adminUserService: stub.service,
      adminRateLimitMax,
    });
    apps.push(app);
    return { app, ...stub };
  }

  const validCreatePayload = {
    email: 'barista@coffee.local',
    password: 'Strong#Password123',
    full_name: 'Nguyễn Văn A',
    phone: '0901234567',
    role: 'staff',
    branch_id: BRANCH_1,
  };

  it('returns 401 when Authorization header is missing or invalid', async () => {
    const { app, createUser } = setupApp();

    const noAuth = await app.inject({
      method: 'POST',
      url: '/admin/users',
      payload: validCreatePayload,
    });
    expect(noAuth.statusCode).toBe(401);

    const badAuth = await app.inject({
      method: 'POST',
      url: '/admin/users',
      headers: { authorization: 'Bearer invalid-token' },
      payload: validCreatePayload,
    });
    expect(badAuth.statusCode).toBe(401);
    expect(createUser).not.toHaveBeenCalled();
  });

  it('returns 403 when staff or manager calls POST /admin/users', async () => {
    const { app, createUser } = setupApp();

    const staffRes = await app.inject({
      method: 'POST',
      url: '/admin/users',
      headers: { authorization: 'Bearer staff-aal2' },
      payload: validCreatePayload,
    });
    expect(staffRes.statusCode).toBe(403);

    const managerRes = await app.inject({
      method: 'POST',
      url: '/admin/users',
      headers: { authorization: 'Bearer manager-aal2' },
      payload: validCreatePayload,
    });
    expect(managerRes.statusCode).toBe(403);
    expect(createUser).not.toHaveBeenCalled();
  });

  it('returns 403 when staff or manager calls PATCH /admin/users/:id', async () => {
    const { app, updateUserAccess } = setupApp();

    for (const token of ['staff-aal2', 'manager-aal2']) {
      const res = await app.inject({
        method: 'PATCH',
        url: `/admin/users/${STAFF_ID}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { role: 'manager' },
      });
      expect(res.statusCode).toBe(403);
    }
    expect(updateUserAccess).not.toHaveBeenCalled();
  });

  it('returns 403 when admin lacks aal2 on POST and PATCH', async () => {
    const { app, createUser, updateUserAccess } = setupApp();

    const postRes = await app.inject({
      method: 'POST',
      url: '/admin/users',
      headers: { authorization: 'Bearer admin-aal1' },
      payload: validCreatePayload,
    });
    expect(postRes.statusCode).toBe(403);
    expect(postRes.json().error.code).toBe('MFA_AAL2_REQUIRED');

    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${STAFF_ID}`,
      headers: { authorization: 'Bearer admin-aal1' },
      payload: { is_active: false },
    });
    expect(patchRes.statusCode).toBe(403);
    expect(patchRes.json().error.code).toBe('MFA_AAL2_REQUIRED');

    expect(createUser).not.toHaveBeenCalled();
    expect(updateUserAccess).not.toHaveBeenCalled();
  });

  it('returns 403 when admin account is deactivated even with aal2', async () => {
    const { app, createUser } = setupApp();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/users',
      headers: { authorization: 'Bearer admin-inactive' },
      payload: validCreatePayload,
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('ACCOUNT_INACTIVE');
    expect(createUser).not.toHaveBeenCalled();
  });

  it('rejects weak password (< 12 chars) and invalid payloads with 400', async () => {
    const { app, createUser } = setupApp();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/users',
      headers: { authorization: 'Bearer admin-aal2' },
      payload: { ...validCreatePayload, password: 'short' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
    expect(createUser).not.toHaveBeenCalled();
  });

  it('creates user and records audit when admin has aal2', async () => {
    const { app, audits, createUser } = setupApp();

    const res = await app.inject({
      method: 'POST',
      url: '/admin/users',
      headers: { authorization: 'Bearer admin-aal2' },
      payload: validCreatePayload,
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as { user: Record<string, unknown> };
    expect(body.user).toEqual({
      id: NEW_USER_ID,
      email: 'barista@coffee.local',
      full_name: 'Nguyễn Văn A',
      role: 'staff',
      branch_id: BRANCH_1,
      is_active: true,
    });
    expect(res.body).not.toContain('Strong#Password123');
    expect(createUser).toHaveBeenCalledTimes(1);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.action).toBe('ADMIN_CREATE_USER');
    expect(audits[0]?.actor).toBe(ADMIN_ID);
  });

  it('updates role/branch/is_active and records audit when admin has aal2', async () => {
    const { app, audits, updateUserAccess } = setupApp();

    const res = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${STAFF_ID}`,
      headers: { authorization: 'Bearer admin-aal2' },
      payload: { role: 'manager', branch_id: BRANCH_2, is_active: false },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      user: {
        id: STAFF_ID,
        role: 'manager',
        branch_id: BRANCH_2,
        is_active: false,
      },
    });
    expect(updateUserAccess).toHaveBeenCalledTimes(1);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.action).toBe('ADMIN_UPDATE_USER_ACCESS');
  });

  it('blocks admin self-lockout or self-demotion with 400', async () => {
    const { app, updateUserAccess } = setupApp();

    const res = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${ADMIN_ID}`,
      headers: { authorization: 'Bearer admin-aal2' },
      payload: { is_active: false },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('SELF_LOCKOUT_FORBIDDEN');
    expect(updateUserAccess).not.toHaveBeenCalled();
  });

  it('returns 404 when patching non-existent user', async () => {
    const { app } = setupApp();

    const res = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${NEW_USER_ID}`,
      headers: { authorization: 'Bearer admin-aal2' },
      payload: { is_active: false },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
  });

  it('enforces strict rate limit on admin routes with 429', async () => {
    const { app } = setupApp(2);

    const r1 = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${STAFF_ID}`,
      headers: { authorization: 'Bearer admin-aal2' },
      payload: { role: 'manager' },
    });
    const r2 = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${STAFF_ID}`,
      headers: { authorization: 'Bearer admin-aal2' },
      payload: { role: 'staff' },
    });
    const r3 = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${STAFF_ID}`,
      headers: { authorization: 'Bearer admin-aal2' },
      payload: { role: 'manager' },
    });

    expect(r1.statusCode).toBe(200);
    expect(r2.statusCode).toBe(200);
    expect(r3.statusCode).toBe(429);
    expect(r3.json().error.code).toBe('RATE_LIMITED');
  });
});
