import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import type { ApiEnv } from '../config/env.js';
import {
  AdminUserDomainError,
  type AuthActor,
  type AuthVerifier,
} from '../services/admin-users.js';
import type { AdminBranchService, BranchItem } from '../services/admin-branches.js';

const baseConfig: ApiEnv = {
  appEnv: 'development',
  host: '127.0.0.1',
  port: 3001,
  allowedOrigins: ['http://localhost:5173'],
  trustProxy: false,
};

const BRANCH_1 = '11111111-1111-1111-1111-111111111111';

const sampleBranch: BranchItem = {
  id: BRANCH_1,
  name: 'Chi nhánh Quận 1',
  address: '123 Lê Lợi, Q.1, TP.HCM',
  wage_region: 1,
  lat: 10.7758,
  lng: 106.7018,
  geofence_m: 150,
  opening_hours: '07:00 - 22:00',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
};

describe('Admin Branches Routes', () => {
  const apps: Array<ReturnType<typeof buildApp>> = [];

  afterEach(async () => {
    while (apps.length > 0) {
      await apps.pop()?.close();
    }
  });

  function setup(overrides: Partial<AdminBranchService> = {}) {
    const actors: Record<string, AuthActor> = {
      admin: {
        id: '00000000-0000-0000-0000-0000000000a1',
        role: 'admin',
        branchId: BRANCH_1,
        isActive: true,
        aal: 'aal2',
        passwordAuthAt: Math.floor(Date.now() / 1000) - 20,
      },
      manager: {
        id: '00000000-0000-0000-0000-0000000000b1',
        role: 'manager',
        branchId: BRANCH_1,
        isActive: true,
        aal: 'aal2',
        passwordAuthAt: Math.floor(Date.now() / 1000) - 20,
      },
      staff: {
        id: '00000000-0000-0000-0000-0000000000c1',
        role: 'staff',
        branchId: BRANCH_1,
        isActive: true,
        aal: 'aal2',
        passwordAuthAt: Math.floor(Date.now() / 1000) - 20,
      },
    };
    const authVerifier: AuthVerifier = {
      verifyBearerToken: vi.fn(async (token) => actors[token] ?? null),
    };
    const adminBranchService: AdminBranchService = {
      listBranches: vi.fn(async () => [sampleBranch]),
      createBranch: vi.fn(async (_actor, input) => ({
        ...sampleBranch,
        name: input.name,
        wage_region: input.wage_region,
        geofence_m: input.geofence_m,
      })),
      updateBranch: vi.fn(async (_actor, _id, patch) => ({
        ...sampleBranch,
        ...patch,
      })),
      deleteBranch: vi.fn(async () => undefined),
      ...overrides,
    };

    const app = buildApp(baseConfig, {
      logger: false,
      authVerifier,
      adminBranchService,
      adminRateLimitMax: 50,
    });
    apps.push(app);
    return { app, adminBranchService };
  }

  it('enforces RBAC: staff 403, manager read-only, admin CRUD', async () => {
    const { app } = setup();

    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/admin/branches',
          headers: { authorization: 'Bearer staff' },
        })
      ).statusCode,
    ).toBe(403);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/admin/branches',
          headers: { authorization: 'Bearer manager' },
        })
      ).statusCode,
    ).toBe(200);

    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/admin/branches',
          headers: { authorization: 'Bearer manager' },
          payload: { name: 'Test', wage_region: 1, geofence_m: 100 },
        })
      ).statusCode,
    ).toBe(403);

    const createRes = await app.inject({
      method: 'POST',
      url: '/admin/branches',
      headers: { authorization: 'Bearer admin' },
      payload: {
        name: 'Chi nhánh Thủ Đức',
        address: '45 Võ Văn Ngân',
        wage_region: 1,
        lat: 10.8506,
        lng: 106.7719,
        geofence_m: 120,
        opening_hours: '06:30 - 22:30',
      },
    });
    expect(createRes.statusCode).toBe(201);
    expect(createRes.json().branch.name).toBe('Chi nhánh Thủ Đức');

    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/admin/branches/${BRANCH_1}`,
      headers: { authorization: 'Bearer admin' },
      payload: { is_active: false },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().branch.is_active).toBe(false);
  });

  it('returns 409 BRANCH_HAS_DEPENDENCIES when deleting a branch with employees/orders', async () => {
    const { app } = setup({
      deleteBranch: vi.fn(async () => {
        throw new AdminUserDomainError(
          409,
          'BRANCH_HAS_DEPENDENCIES',
          'Branch has employees/orders',
        );
      }),
    });

    const res = await app.inject({
      method: 'DELETE',
      url: `/admin/branches/${BRANCH_1}`,
      headers: { authorization: 'Bearer admin' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('BRANCH_HAS_DEPENDENCIES');
  });
});
