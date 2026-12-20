import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import type { ApiEnv } from '../config/env.js';
import {
  AdminUserDomainError,
  computeAccountStatus,
  type AdminUserService,
  type AuthActor,
  type AuthVerifier,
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
const OTHER_USER_ID = '00000000-0000-0000-0000-0000000000d1';
const BRANCH_1 = '11111111-1111-1111-1111-111111111111';
const BRANCH_2 = '22222222-2222-2222-2222-222222222222';

function recentTs(): number {
  return Math.floor(Date.now() / 1000) - 30;
}

function makeActors(): Record<string, AuthActor> {
  return {
    admin: {
      id: ADMIN_ID,
      email: 'admin@quan.vn',
      role: 'admin',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal2',
      passwordAuthAt: recentTs(),
    },
    adminAal1: {
      id: ADMIN_ID,
      email: 'admin@quan.vn',
      role: 'admin',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal1',
      passwordAuthAt: recentTs(),
    },
    manager: {
      id: MANAGER_ID,
      email: 'mgr@quan.vn',
      role: 'manager',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal2',
      passwordAuthAt: recentTs(),
    },
    staff: {
      id: STAFF_ID,
      email: 'staff@quan.vn',
      role: 'staff',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal2',
      passwordAuthAt: recentTs(),
    },
  };
}

describe('Admin Users Lifecycle, RBAC, IDOR & Last-Admin Guard', () => {
  const apps: Array<ReturnType<typeof buildApp>> = [];

  afterEach(async () => {
    while (apps.length > 0) {
      await apps.pop()?.close();
    }
  });

  function setup(overrides: Partial<AdminUserService> = {}, passwordOk = true) {
    const actors = makeActors();
    const authVerifier: AuthVerifier = {
      verifyBearerToken: vi.fn(async (token: string) => actors[token] ?? null),
      verifyPassword: vi.fn(async (_email: string, pw: string) => passwordOk && pw === 'CorrectPass!123'),
    };
    const service: AdminUserService = {
      listUsers: vi.fn(async (actor?: AuthActor) => ({
        users: [
          {
            id: OTHER_USER_ID,
            email: 'nv@quan.vn',
            full_name: 'Nhân viên 1',
            phone: '0901234567',
            cccd_masked: actor?.role === 'manager' ? null : '********1234',
            role: 'staff' as const,
            branch_id: BRANCH_1,
            branch_name: 'Chi nhánh 1',
            is_active: true,
            status: 'active' as const,
            contract:
              actor?.role === 'manager'
                ? null
                : {
                    id: '33333333-3333-3333-3333-333333333333',
                    contract_type: 'full_time' as const,
                    pay_type: 'monthly' as const,
                    base_rate_vnd: 8_000_000,
                    effective_from: '2026-01-01',
                    effective_to: null,
                  },
            created_at: '2026-01-01T00:00:00Z',
          },
        ],
        total: 1,
        page: 1,
        page_size: 20,
      })),
      getUserDetail: vi.fn(async (actor: AuthActor, userId: string) => {
        if (actor.role === 'manager' && userId === OTHER_USER_ID) {
          throw new AdminUserDomainError(403, 'FORBIDDEN', 'Cross-branch IDOR blocked');
        }
        return {
          id: userId,
          email: 'nv@quan.vn',
          full_name: 'Nhân viên 1',
          phone: '0901234567',
          cccd_masked: '********1234',
          role: 'staff' as const,
          branch_id: BRANCH_2,
          branch_name: 'Chi nhánh 2',
          is_active: true,
          status: 'active' as const,
          created_at: '2026-01-01T00:00:00Z',
          audit_history: [
            {
              id: 1,
              at: '2026-01-01T00:00:00Z',
              actor: ADMIN_ID,
              actor_role: 'admin' as const,
              action: 'ADMIN_CREATE_USER',
              entity: 'profiles',
              entity_id: userId,
              old_data: null,
              new_data: { role: 'staff' },
            },
          ],
        };
      }),
      createUser: vi.fn(async (_actor, input) => ({
        id: OTHER_USER_ID,
        email: input.email,
        full_name: input.full_name,
        role: input.role,
        branch_id: input.branch_id,
        is_active: true,
        must_change_password: true,
        temporary_password: input.password ? undefined : 'Abcd1234!@#$567890',
      })),
      updateUserAccess: vi.fn(async (_actor, userId, patch) => ({
        id: userId,
        role: patch.role ?? 'staff',
        branch_id: patch.branch_id ?? BRANCH_1,
        is_active: patch.is_active ?? true,
      })),
      suspendUser: vi.fn(async () => undefined),
      lockUser: vi.fn(async () => undefined),
      unlockUser: vi.fn(async () => undefined),
      resetPassword: vi.fn(async (_actor, _id, mode) =>
        mode === 'temp_password'
          ? { mode: 'temp_password' as const, temporary_password: 'TempPass1234!@#$56' }
          : { mode: 'email' as const, sent: true },
      ),
      forceLogout: vi.fn(async () => undefined),
      resetMfa: vi.fn(async () => ({ deleted_factors: 1 })),
      offboardUser: vi.fn(async () => undefined),
      softDeleteUser: vi.fn(async () => undefined),
      hardDeleteUser: vi.fn(async () => undefined),
      ...overrides,
    };

    const app = buildApp(baseConfig, {
      logger: false,
      authVerifier,
      adminUserService: service,
      adminRateLimitMax: 50,
    });
    apps.push(app);
    return { app, service, authVerifier, actors };
  }

  it('records employee CSV export metadata before returning CSV and fails closed on audit failure', async () => {
    const writeUserExportAudit = vi.fn(async () => undefined);
    const { app } = setup({ writeUserExportAudit });
    const res = await app.inject({ method: 'GET', url: '/admin/users/export?include_sensitive=true', headers: { authorization: 'Bearer admin' } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(writeUserExportAudit).toHaveBeenCalledWith(expect.objectContaining({ id: ADMIN_ID }), { row_count: 1, include_sensitive: true, total: 1, truncated: false });
    expect(JSON.stringify(writeUserExportAudit.mock.calls)).not.toContain('nv@quan.vn');
    writeUserExportAudit.mockRejectedValueOnce(new Error('audit unavailable'));
    const failed = await app.inject({ method: 'GET', url: '/admin/users/export', headers: { authorization: 'Bearer admin' } });
    expect(failed.statusCode).toBe(500);
    expect(failed.headers['content-type']).not.toContain('text/csv');
  });

  it('allows stale-session manager permitted writes while retaining branch, role and AAL2 guards', async () => {
    const getTargetAccessMeta = vi.fn(async () => ({ id: OTHER_USER_ID, role: 'staff' as const, branch_id: BRANCH_1, created_by: MANAGER_ID }));
    const { app, actors } = setup({ getTargetAccessMeta });
    actors.manager!.passwordAuthAt = Math.floor(Date.now() / 1000) - 3600;
    const headers = { authorization: 'Bearer manager' };
    expect((await app.inject({ method: 'POST', url: '/admin/users', headers, payload: { email: 'fixture@example.invalid', full_name: 'Fixture', role: 'staff', branch_id: BRANCH_1 } })).statusCode).toBe(201);
    expect((await app.inject({ method: 'PATCH', url: `/admin/users/${OTHER_USER_ID}`, headers, payload: { job_title: 'Barista' } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'PATCH', url: `/admin/users/${OTHER_USER_ID}`, headers, payload: { role: 'admin' } })).statusCode).toBe(403);
    getTargetAccessMeta.mockResolvedValueOnce({ id: OTHER_USER_ID, role: 'staff', branch_id: BRANCH_2, created_by: MANAGER_ID });
    expect((await app.inject({ method: 'PATCH', url: `/admin/users/${OTHER_USER_ID}`, headers, payload: { job_title: 'Barista' } })).statusCode).toBe(403);
    actors.manager!.aal = 'aal1';
    expect((await app.inject({ method: 'PATCH', url: `/admin/users/${OTHER_USER_ID}`, headers, payload: { job_title: 'Barista' } })).statusCode).toBe(403);
  });

  it('allows manager read-only list on own branch without CCCD/salary, blocks staff with 403', async () => {
    const { app } = setup();

    const staffRes = await app.inject({
      method: 'GET',
      url: '/admin/users',
      headers: { authorization: 'Bearer staff' },
    });
    expect(staffRes.statusCode).toBe(403);

    const mgrRes = await app.inject({
      method: 'GET',
      url: '/admin/users',
      headers: { authorization: 'Bearer manager' },
    });
    expect(mgrRes.statusCode).toBe(200);
    const body = mgrRes.json();
    expect(body.users[0].cccd_masked).toBeNull();
    expect(body.users[0].contract).toBeNull();

    // Manager cannot mutate
    const mgrPost = await app.inject({
      method: 'POST',
      url: `/admin/users/${OTHER_USER_ID}/lock`,
      headers: { authorization: 'Bearer manager' },
      payload: { reason: 'test' },
    });
    expect(mgrPost.statusCode).toBe(403);
  });

  it('blocks cross-branch IDOR on GET /admin/users/:id for manager and blocks AAL1', async () => {
    const { app } = setup();

    const idorRes = await app.inject({
      method: 'GET',
      url: `/admin/users/${OTHER_USER_ID}`,
      headers: { authorization: 'Bearer manager' },
    });
    expect(idorRes.statusCode).toBe(403);

    const aal1Res = await app.inject({
      method: 'GET',
      url: `/admin/users/${OTHER_USER_ID}`,
      headers: { authorization: 'Bearer adminAal1' },
    });
    expect(aal1Res.statusCode).toBe(403);
    expect(aal1Res.json().error.code).toBe('MFA_AAL2_REQUIRED');
  });

  it('creates user without explicit password and returns one-time temporary_password >= 16 chars', async () => {
    const { app } = setup();
    const res = await app.inject({
      method: 'POST',
      url: '/admin/users',
      headers: { authorization: 'Bearer admin' },
      payload: {
        email: 'newstaff@quan.vn',
        full_name: 'Trần Văn Mới',
        phone: '0901234567',
        cccd: '079099012345',
        role: 'staff',
        branch_id: BRANCH_1,
        contract: {
          contract_type: 'full_time',
          pay_type: 'monthly',
          base_rate_vnd: 8_500_000,
        },
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.temporary_password.length).toBeGreaterThanOrEqual(16);
    expect(body.user.must_change_password).toBe(true);
  });

  it('allows admin to promote user to admin without re-entering password (G1) while enforcing AAL2', async () => {
    const { app } = setup();

    const aal1Res = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${OTHER_USER_ID}`,
      headers: { authorization: 'Bearer adminAal1' },
      payload: { role: 'admin' },
    });
    expect(aal1Res.statusCode).toBe(403);
    expect(aal1Res.json().error.code).toBe('MFA_AAL2_REQUIRED');

    const okRes = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${OTHER_USER_ID}`,
      headers: { authorization: 'Bearer admin' },
      payload: { role: 'admin' },
    });
    expect(okRes.statusCode).toBe(200);
  });

  it('enforces G1 permission matrix for manager create/import/lifecycle endpoints', async () => {
    const bulkImportUsers = vi.fn(async (_actor, rows) => ({
      total: rows.length,
      valid_count: rows.length,
      created_count: rows.length,
      dry_run: false,
      errors: [],
    }));
    const { app } = setup({ bulkImportUsers });

    // Manager creating manager role -> 403
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/admin/users',
          headers: { authorization: 'Bearer manager' },
          payload: {
            email: 'badrole@quan.vn',
            full_name: 'Bad Role',
            role: 'manager',
            branch_id: BRANCH_1,
          },
        })
      ).statusCode,
    ).toBe(403);

    // Manager creating in another branch -> 403
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/admin/users',
          headers: { authorization: 'Bearer manager' },
          payload: {
            email: 'badbranch@quan.vn',
            full_name: 'Bad Branch',
            role: 'staff',
            branch_id: BRANCH_2,
          },
        })
      ).statusCode,
    ).toBe(403);

    // Manager sending CCCD -> 403 FIELD_OUT_OF_SCOPE
    const cccdRes = await app.inject({
      method: 'POST',
      url: '/admin/users',
      headers: { authorization: 'Bearer manager' },
      payload: {
        email: 'badcccd@quan.vn',
        full_name: 'Bad CCCD',
        role: 'staff',
        branch_id: BRANCH_1,
        cccd: '079099012345',
      },
    });
    expect(cccdRes.statusCode).toBe(403);
    expect(cccdRes.json().error.code).toBe('FIELD_OUT_OF_SCOPE');

    // Manager CSV > 20 rows -> 400 IMPORT_LIMIT_EXCEEDED
    const rows21 = Array.from({ length: 21 }, (_, i) => ({
      email: `nv${i}@quan.vn`,
      full_name: `NV ${i}`,
    }));
    const mgrBulk = await app.inject({
      method: 'POST',
      url: '/admin/users/import',
      headers: { authorization: 'Bearer manager' },
      payload: { rows: rows21, dry_run: true },
    });
    expect(mgrBulk.statusCode).toBe(400);
    expect(mgrBulk.json().error.code).toBe('IMPORT_LIMIT_EXCEEDED');

    // Admin CSV 500 rows -> 200 OK
    const rows500 = Array.from({ length: 500 }, (_, i) => ({
      email: `a${i}@quan.vn`,
      full_name: `A ${i}`,
    }));
    const adminBulk = await app.inject({
      method: 'POST',
      url: '/admin/users/import',
      headers: { authorization: 'Bearer admin' },
      payload: { rows: rows500, dry_run: false },
    });
    expect(adminBulk.statusCode).toBe(200);
    expect(adminBulk.json().created_count).toBe(500);
  });

  it('handles full account lifecycle endpoints and blocks self/last-admin actions', async () => {
    const { app, service } = setup({
      lockUser: vi.fn(async (_actor, userId) => {
        if (userId === OTHER_USER_ID) {
          throw new AdminUserDomainError(409, 'LAST_ADMIN_FORBIDDEN', 'Last active admin');
        }
      }),
    });

    // Self-suspend blocked
    const selfSuspend = await app.inject({
      method: 'POST',
      url: `/admin/users/${ADMIN_ID}/suspend`,
      headers: { authorization: 'Bearer admin' },
      payload: { reason: 'Self test' },
    });
    expect(selfSuspend.statusCode).toBe(400);
    expect(selfSuspend.json().error.code).toBe('SELF_LOCKOUT_FORBIDDEN');

    // Last-admin lock returns 409
    const lastAdminLock = await app.inject({
      method: 'POST',
      url: `/admin/users/${OTHER_USER_ID}/lock`,
      headers: { authorization: 'Bearer admin' },
      payload: { reason: 'Test' },
    });
    expect(lastAdminLock.statusCode).toBe(409);
    expect(lastAdminLock.json().error.code).toBe('LAST_ADMIN_FORBIDDEN');

    // Suspend, unlock, reset-password, force-logout, reset-mfa, offboard, soft-delete, hard-delete
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/admin/users/${OTHER_USER_ID}/suspend`,
          headers: { authorization: 'Bearer admin' },
          payload: { reason: 'Tạm nghỉ 3 ngày', suspended_until: '2026-12-25T00:00:00Z' },
        })
      ).statusCode,
    ).toBe(200);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/admin/users/${OTHER_USER_ID}/unlock`,
          headers: { authorization: 'Bearer admin' },
        })
      ).statusCode,
    ).toBe(200);

    const resetRes = await app.inject({
      method: 'POST',
      url: `/admin/users/${OTHER_USER_ID}/reset-password`,
      headers: { authorization: 'Bearer admin' },
      payload: { mode: 'temp_password' },
    });
    expect(resetRes.statusCode).toBe(200);
    expect(resetRes.json().temporary_password.length).toBeGreaterThanOrEqual(16);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/admin/users/${OTHER_USER_ID}/force-logout`,
          headers: { authorization: 'Bearer admin' },
        })
      ).statusCode,
    ).toBe(200);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/admin/users/${OTHER_USER_ID}/reset-mfa`,
          headers: { authorization: 'Bearer admin' },
        })
      ).statusCode,
    ).toBe(200);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/admin/users/${OTHER_USER_ID}/offboard`,
          headers: { authorization: 'Bearer admin' },
          payload: { reason: 'Nghỉ việc theo đơn' },
        })
      ).statusCode,
    ).toBe(200);

    const softDel = await app.inject({
      method: 'DELETE',
      url: `/admin/users/${OTHER_USER_ID}`,
      headers: { authorization: 'Bearer admin' },
      payload: { reason: 'Xóa mềm' },
    });
    expect(softDel.statusCode).toBe(200);
    expect(softDel.json().mode).toBe('soft');

    // Hard delete requires confirm_email
    const hardNoEmail = await app.inject({
      method: 'DELETE',
      url: `/admin/users/${OTHER_USER_ID}?hard=true`,
      headers: { authorization: 'Bearer admin' },
      payload: {},
    });
    expect(hardNoEmail.statusCode).toBe(400);

    const hardOk = await app.inject({
      method: 'DELETE',
      url: `/admin/users/${OTHER_USER_ID}?hard=true`,
      headers: { authorization: 'Bearer admin' },
      payload: { confirm_email: 'nv@quan.vn' },
    });
    expect(hardOk.statusCode).toBe(200);
    expect(service.hardDeleteUser).toHaveBeenCalledTimes(1);
  });

  it('computes all 5 Vietnamese account lifecycle statuses accurately', () => {
    expect(computeAccountStatus({ is_active: true, must_change_password: false })).toBe('active');
    expect(
      computeAccountStatus({ is_active: true, must_change_password: true, last_sign_in_at: null }),
    ).toBe('pending_activation');
    expect(
      computeAccountStatus({ is_active: false, suspend_reason: 'Nghỉ phép dài' }),
    ).toBe('suspended');
    expect(
      computeAccountStatus({ is_active: false, locked_at: '2026-12-19T00:00:00Z' }),
    ).toBe('locked');
    expect(
      computeAccountStatus({ is_active: false, offboarded_at: '2026-12-19T00:00:00Z' }),
    ).toBe('offboarded');
  });
});
