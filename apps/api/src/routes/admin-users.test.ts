import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import type { ApiEnv } from '../config/env.js';
import {
  createAdminServicesFromClient,
  extractAalFromVerifiedJwt,
  extractPasswordAuthAtFromVerifiedJwt,
  UpstreamAuthError,
  type AdminUserService,
  type AuditRecordInput,
  type AuthActor,
  type AuthVerifier,
  type SupabaseAdminLikeClient,
} from '../services/admin-users.js';

const baseConfig: ApiEnv = {
  appEnv: 'development',
  host: '127.0.0.1',
  port: 3001,
  allowedOrigins: ['http://localhost:5173'],
  trustProxy: false,
};

const ADMIN_ID = '00000000-0000-0000-0000-0000000000a1';
const MANAGER_ID = '00000000-0000-0000-0000-0000000000b1';
const STAFF_ID = '00000000-0000-0000-0000-0000000000c1';
const BRANCH_1 = '11111111-1111-1111-1111-111111111111';
const BRANCH_2 = '22222222-2222-2222-2222-222222222222';
const NEW_USER_ID = '00000000-0000-0000-0000-0000000000e1';

function recentAuthTs(): number {
  return Math.floor(Date.now() / 1000) - 30;
}

function staleAuthTs(): number {
  return Math.floor(Date.now() / 1000) - 600;
}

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
      source: 'service',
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
      source: 'service',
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

describe('JWT claim extraction helpers', () => {
  it('extracts aal and password amr timestamp from JWT payload', () => {
    const ts = 1734500123;
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: ADMIN_ID,
        aal: 'aal2',
        amr: [
          { method: 'password', timestamp: ts },
          { method: 'totp', timestamp: ts + 10 },
        ],
      }),
    ).toString('base64url');
    const token = `${header}.${payload}.sig`;

    expect(extractAalFromVerifiedJwt(token)).toBe('aal2');
    expect(extractPasswordAuthAtFromVerifiedJwt(token)).toBe(ts);
  });

  it('returns null for malformed token or missing password amr', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: ADMIN_ID, aal: 'aal2', amr: [{ method: 'totp', timestamp: 1734500123 }] }),
    ).toString('base64url');

    expect(extractAalFromVerifiedJwt('not-a-jwt')).toBeNull();
    expect(extractPasswordAuthAtFromVerifiedJwt('not-a-jwt')).toBeNull();
    expect(extractPasswordAuthAtFromVerifiedJwt(`${header}.${payload}.sig`)).toBeNull();
  });
});

describe('Admin user routes (/admin/users)', () => {
  const apps: Array<ReturnType<typeof buildApp>> = [];

  function buildTokens(): Record<string, AuthActor> {
    const fresh = recentAuthTs();
    return {
      'admin-aal2': {
        id: ADMIN_ID,
        role: 'admin',
        branchId: BRANCH_1,
        isActive: true,
        aal: 'aal2',
        passwordAuthAt: fresh,
      },
      'admin-stale-reauth': {
        id: ADMIN_ID,
        role: 'admin',
        branchId: BRANCH_1,
        isActive: true,
        aal: 'aal2',
        passwordAuthAt: staleAuthTs(),
      },
      'admin-no-password-amr': {
        id: ADMIN_ID,
        role: 'admin',
        branchId: BRANCH_1,
        isActive: true,
        aal: 'aal2',
        passwordAuthAt: null,
      },
      'admin-aal1': {
        id: ADMIN_ID,
        role: 'admin',
        branchId: BRANCH_1,
        isActive: true,
        aal: 'aal1',
        passwordAuthAt: fresh,
      },
      'admin-inactive': {
        id: ADMIN_ID,
        role: 'admin',
        branchId: BRANCH_1,
        isActive: false,
        aal: 'aal2',
        passwordAuthAt: fresh,
      },
      'manager-aal2': {
        id: MANAGER_ID,
        role: 'manager',
        branchId: BRANCH_1,
        isActive: true,
        aal: 'aal2',
        passwordAuthAt: fresh,
      },
      'staff-aal2': {
        id: STAFF_ID,
        role: 'staff',
        branchId: BRANCH_1,
        isActive: true,
        aal: 'aal2',
        passwordAuthAt: fresh,
      },
    };
  }

  afterEach(async () => {
    while (apps.length > 0) {
      const app = apps.pop();
      if (app) await app.close();
    }
  });

  function setupApp(adminRateLimitMax = 10, captureLogs = false) {
    const authVerifier = createStubAuthVerifier(buildTokens());
    const stub = createStubAdminService();
    const logChunks: string[] = [];
    const app = buildApp(baseConfig, {
      logger: captureLogs,
      ...(captureLogs
        ? {
            loggerStream: {
              write(chunk: string) {
                logChunks.push(chunk);
              },
            },
          }
        : {}),
      authVerifier,
      adminUserService: stub.service,
      adminRateLimitMax,
    });
    apps.push(app);
    return { app, logChunks, ...stub };
  }

  const validCreatePayload = {
    email: 'barista@coffee.local',
    password: 'Strong#Password123',
    full_name: 'Nguyễn Văn A',
    phone: '0901234567',
    role: 'staff',
    branch_id: BRANCH_1,
  };

  it('returns 401 and logs warn without token/PII when Authorization header is missing or invalid', async () => {
    const { app, createUser, logChunks } = setupApp(10, true);

    const noAuth = await app.inject({
      method: 'POST',
      url: '/admin/users',
      payload: validCreatePayload,
    });
    expect(noAuth.statusCode).toBe(401);

    const badAuth = await app.inject({
      method: 'POST',
      url: '/admin/users',
      headers: { authorization: 'Bearer invalid-secret-token-xyz' },
      payload: validCreatePayload,
    });
    expect(badAuth.statusCode).toBe(401);
    expect(createUser).not.toHaveBeenCalled();

    const logs = logChunks.join('');
    expect(logs).toContain('"level":40');
    expect(logs).toContain('admin_auth_denied');
    expect(logs).not.toContain('invalid-secret-token-xyz');
    expect(logs).not.toContain('barista@coffee.local');
    expect(logs).not.toContain('Strong#Password123');
  });

  it('returns 403 and logs warn when staff or manager calls POST/PATCH /admin/users', async () => {
    const { app, createUser, updateUserAccess, logChunks } = setupApp(10, true);

    const staffRes = await app.inject({
      method: 'POST',
      url: '/admin/users',
      headers: { authorization: 'Bearer staff-aal2' },
      payload: validCreatePayload,
    });
    expect(staffRes.statusCode).toBe(403);

    const managerRes = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${STAFF_ID}`,
      headers: { authorization: 'Bearer manager-aal2' },
      payload: { role: 'manager' },
    });
    expect(managerRes.statusCode).toBe(403);
    expect(createUser).not.toHaveBeenCalled();
    expect(updateUserAccess).not.toHaveBeenCalled();
    expect(logChunks.join('')).toContain('FORBIDDEN');
  });

  it('returns 403 MFA_AAL2_REQUIRED when admin lacks aal2 on POST and PATCH', async () => {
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

  it('returns 403 REAUTH_REQUIRED when admin aal2 password auth is older than 5 minutes or absent', async () => {
    const { app, createUser, updateUserAccess, logChunks } = setupApp(10, true);

    const stalePost = await app.inject({
      method: 'POST',
      url: '/admin/users',
      headers: { authorization: 'Bearer admin-stale-reauth' },
      payload: validCreatePayload,
    });
    expect(stalePost.statusCode).toBe(403);
    expect(stalePost.json().error.code).toBe('REAUTH_REQUIRED');

    const noAmrPatch = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${STAFF_ID}`,
      headers: { authorization: 'Bearer admin-no-password-amr' },
      payload: { role: 'manager' },
    });
    expect(noAmrPatch.statusCode).toBe(403);
    expect(noAmrPatch.json().error.code).toBe('REAUTH_REQUIRED');

    expect(createUser).not.toHaveBeenCalled();
    expect(updateUserAccess).not.toHaveBeenCalled();
    expect(logChunks.join('')).toContain('REAUTH_REQUIRED');
  });

  it('returns 403 ACCOUNT_INACTIVE when admin account is deactivated even with aal2', async () => {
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

  it('rejects passwords failing length >= 12 or missing any of the 4 character classes', async () => {
    const { app, createUser } = setupApp();

    const weakPasswords = [
      'Short#1a',           // < 12 chars
      'alllowercase123#',   // missing uppercase
      'ALLUPPERCASE123#',   // missing lowercase
      'NoDigitsHere#Abc',   // missing digit
      'NoSymbolsHere123',   // missing symbol
    ];

    for (const password of weakPasswords) {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/users',
        headers: { authorization: 'Bearer admin-aal2' },
        payload: { ...validCreatePayload, password },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    }
    expect(createUser).not.toHaveBeenCalled();
  });

  it('creates user and records audit when admin has aal2 and recent reauth', async () => {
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

  it('updates role/branch/is_active and records audit when admin has aal2 and recent reauth', async () => {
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

  it('returns 502 AUTH_PROVIDER_ERROR when admin service raises UpstreamAuthError', async () => {
    const { app, updateUserAccess } = setupApp();
    updateUserAccess.mockRejectedValueOnce(new UpstreamAuthError('GoTrue ban failed'));

    const res = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${STAFF_ID}`,
      headers: { authorization: 'Bearer admin-aal2' },
      payload: { is_active: false },
    });
    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('AUTH_PROVIDER_ERROR');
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

describe('AdminUserService critical rollback & revocation guarantees (items 10 & 12)', () => {
  const actor: AuthActor = {
    id: ADMIN_ID,
    role: 'admin',
    branchId: BRANCH_1,
    isActive: true,
    aal: 'aal2',
    passwordAuthAt: recentAuthTs(),
  };

  function makeMockClient(overrides: {
    profileInsertError?: { message: string } | null;
    auditInsertError?: { message: string } | null;
    deleteUserError?: { message: string } | null;
    updateUserByIdError?: { message: string } | null;
    revokeSessionsError?: { message: string } | null;
  } = {}) {
    const profileUpdates: Array<Record<string, unknown>> = [];
    const profileDeletes: string[] = [];
    const deleteUser = vi.fn(async () => ({
      data: { user: null },
      error: overrides.deleteUserError ?? null,
    }));
    const updateUserById = vi.fn(async () => ({
      data: { user: null },
      error: overrides.updateUserByIdError ?? null,
    }));
    const createUser = vi.fn(async () => ({
      data: { user: { id: NEW_USER_ID } },
      error: null,
    }));
    const rpc = vi.fn(async () => ({
      data: null,
      error: overrides.revokeSessionsError ?? null,
    }));

    const client: SupabaseAdminLikeClient = {
      auth: {
        getUser: vi.fn(async () => ({ data: { user: null }, error: null })),
        admin: {
          createUser,
          deleteUser,
          updateUserById,
        },
      },
      rpc,
      from: vi.fn((table: string) => {
        if (table === 'profiles') {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({ data: null, error: null }),
                maybeSingle: async () => ({
                  data: { id: STAFF_ID, role: 'staff', branch_id: BRANCH_1, is_active: true },
                  error: null,
                }),
              }),
            }),
            insert: async () => ({ error: overrides.profileInsertError ?? null }),
            update: (fields: Record<string, unknown>) => {
              profileUpdates.push(fields);
              return {
                eq: () => ({
                  select: () => ({
                    single: async () => ({
                      data: {
                        id: STAFF_ID,
                        role: (fields.role as string | undefined) ?? 'staff',
                        branch_id: (fields.branch_id as string | undefined) ?? BRANCH_1,
                        is_active: (fields.is_active as boolean | undefined) ?? true,
                      },
                      error: null,
                    }),
                  }),
                  then: undefined,
                  error: null,
                }),
              };
            },
            delete: () => ({
              eq: async (_col: string, id: string) => {
                profileDeletes.push(id);
                return { error: null };
              },
            }),
          };
        }
        return {
          insert: async () => ({ error: overrides.auditInsertError ?? null }),
        };
      }) as unknown as SupabaseAdminLikeClient['from'],
    };

    return { client, profileUpdates, profileDeletes, deleteUser, updateUserById, rpc };
  }

  it('rolls back profiles.is_active and throws UpstreamAuthError (502) when updateUserById fails', async () => {
    const mock = makeMockClient({ updateUserByIdError: { message: 'GoTrue unavailable' } });
    const { adminUserService } = createAdminServicesFromClient(mock.client);

    await expect(
      adminUserService.updateUserAccess(actor, STAFF_ID, { is_active: false }),
    ).rejects.toBeInstanceOf(UpstreamAuthError);

    expect(mock.profileUpdates).toEqual([
      { is_active: false },
      { role: 'staff', branch_id: BRANCH_1, is_active: true },
    ]);
  });

  it('revokes all user devices and sessions via offboard_employee RPC when is_active is set to false', async () => {
    const mock = makeMockClient();
    const { adminUserService } = createAdminServicesFromClient(mock.client);

    await adminUserService.updateUserAccess(actor, STAFF_ID, { is_active: false });

    expect(mock.updateUserById).toHaveBeenCalledWith(STAFF_ID, { ban_duration: '876000h' });
    expect(mock.rpc).toHaveBeenCalledWith('offboard_employee', {
      p_user_id: STAFF_ID,
      p_reason: 'Admin deactivated account via /admin/users',
    });
  });

  it('checks deleteUser error when profile insert fails during createUser rollback', async () => {
    const mock = makeMockClient({
      profileInsertError: { message: 'FK branch invalid' },
      deleteUserError: { message: 'Auth delete failed' },
    });
    const { adminUserService } = createAdminServicesFromClient(mock.client);

    await expect(
      adminUserService.createUser(actor, {
        email: 'new@coffee.local',
        password: 'Strong#Password123',
        full_name: 'New Staff',
        role: 'staff',
        branch_id: BRANCH_1,
      }),
    ).rejects.toThrow(/rollback failed/i);

    expect(mock.deleteUser).toHaveBeenCalledWith(NEW_USER_ID);
  });

  it('rolls back both profiles and auth user when writeAudit fails in createUser', async () => {
    const mock = makeMockClient({ auditInsertError: { message: 'audit table error' } });
    const { adminUserService } = createAdminServicesFromClient(mock.client);

    await expect(
      adminUserService.createUser(actor, {
        email: 'new@coffee.local',
        password: 'Strong#Password123',
        full_name: 'New Staff',
        role: 'staff',
        branch_id: BRANCH_1,
      }),
    ).rejects.toThrow(/Audit log write failed/i);

    expect(mock.profileDeletes).toEqual([NEW_USER_ID]);
    expect(mock.deleteUser).toHaveBeenCalledWith(NEW_USER_ID);
  });
});
