import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import type { ApiEnv } from '../config/env.js';
import type { AuthActor, AuthVerifier } from '../services/admin-users.js';
import type { AppSettingsService, AppSettingsSnapshot } from '../services/app-settings.js';

const baseConfig: ApiEnv = {
  appEnv: 'development',
  host: '127.0.0.1',
  port: 3001,
  allowedOrigins: ['http://localhost:5173'],
  trustProxy: false,
};

const defaultSnapshot: AppSettingsSnapshot = {
  manager_create_requires_approval: true,
  manager_daily_create_limit: 10,
  manager_monthly_create_limit: 30,
  manager_invite_daily_limit: 5,
  initial_password_expiry_days: 7,
  print_guide_include_password: false,
  has_default_password: true,
};

describe('Admin Settings, Default Password & Audit Routes (G2 + G6.8)', () => {
  const apps: Array<ReturnType<typeof buildApp>> = [];

  afterEach(async () => {
    while (apps.length > 0) {
      await apps.pop()?.close();
    }
  });

  function setup() {
    let currentDefault = 'Default!Pass1234';
    const branchKds = new Map<string, boolean>([
      ['11111111-1111-1111-1111-111111111111', true],
      ['22222222-2222-2222-2222-222222222222', true],
    ]);
    const actors: Record<string, AuthActor> = {
      admin: {
        id: '00000000-0000-0000-0000-0000000000a1',
        role: 'admin',
        branchId: '11111111-1111-1111-1111-111111111111',
        isActive: true,
        aal: 'aal2',
        passwordAuthAt: Math.floor(Date.now() / 1000),
      },
      manager: {
        id: '00000000-0000-0000-0000-0000000000b1',
        role: 'manager',
        branchId: '11111111-1111-1111-1111-111111111111',
        isActive: true,
        aal: 'aal2',
        passwordAuthAt: Math.floor(Date.now() / 1000),
      },
      staff: {
        id: '00000000-0000-0000-0000-0000000000c1',
        role: 'staff',
        branchId: '11111111-1111-1111-1111-111111111111',
        isActive: true,
        aal: 'aal1',
        passwordAuthAt: Math.floor(Date.now() / 1000),
      },
    };
    const authVerifier: AuthVerifier = {
      verifyBearerToken: vi.fn(async (t) => actors[t] ?? null),
    };
    const appSettingsService: AppSettingsService = {
      getSettings: vi.fn(async () => defaultSnapshot),
      getEffectiveDefaultPassword: vi.fn(async () => currentDefault),
      updateSettings: vi.fn(async (_actor, input) => {
        if (input.default_new_user_password) currentDefault = input.default_new_user_password;
        const { default_new_user_password: _pw, ...safeFields } = input;
        void _pw;
        return { ...defaultSnapshot, ...safeFields, has_default_password: true };
      }),
      revealDefaultPassword: vi.fn(async () => currentDefault),
      isPasswordSameAsDefault: vi.fn(async (candidate) => candidate === currentDefault),
      listAuditLogs: vi.fn(async () => [
        {
          id: 1,
          at: '2026-12-19T00:00:00Z',
          actor: actors.admin!.id,
          actor_role: 'admin',
          source: 'service',
          action: 'ADMIN_UPDATE_SETTINGS',
          entity: 'app_settings',
          entity_id: 'system',
          old_data: null,
          new_data: { updated_keys: ['manager_create_requires_approval'] },
        },
      ]),
      writeAuditExportLog: vi.fn(async () => undefined),
      getBranchKdsSetting: vi.fn(async (branchId) => ({
        branch_id: branchId,
        kds_enabled: branchKds.get(branchId) ?? true,
      })),
      setBranchKdsSetting: vi.fn(async (_actor, branchId, enabled) => {
        branchKds.set(branchId, enabled);
        return {
          branch_id: branchId,
          kds_enabled: enabled,
          transitioned_order_count: enabled ? 0 : 2,
        };
      }),
    };

    const app = buildApp(baseConfig, {
      logger: false,
      authVerifier,
      appSettingsService,
    });
    apps.push(app);
    return { app, appSettingsService };
  }

  it('blocks manager/staff from /admin/settings and enforces strong password policy on update', async () => {
    const { app } = setup();

    expect(
      (await app.inject({ method: 'GET', url: '/admin/settings', headers: { authorization: 'Bearer manager' } }))
        .statusCode,
    ).toBe(403);

    // Weak default password rejected (never lowers Auth policy)
    const weakRes = await app.inject({
      method: 'PATCH',
      url: '/admin/settings',
      headers: { authorization: 'Bearer admin' },
      payload: { default_new_user_password: 'short' },
    });
    expect(weakRes.statusCode).toBe(400);

    // Valid default password accepted
    const okRes = await app.inject({
      method: 'PATCH',
      url: '/admin/settings',
      headers: { authorization: 'Bearer admin' },
      payload: { default_new_user_password: 'NewStrong!Pass99', manager_daily_create_limit: 12 },
    });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.body).not.toContain('NewStrong!Pass99');

    // Reveal returns current default password (admin + aal2)
    const revealRes = await app.inject({
      method: 'POST',
      url: '/admin/settings/reveal-default-password',
      headers: { authorization: 'Bearer admin' },
    });
    expect(revealRes.statusCode).toBe(200);
    expect(revealRes.json().default_new_user_password).toBe('NewStrong!Pass99');
  });

  it('rejects new user password matching system default via /auth/check-new-password', async () => {
    const { app } = setup();

    const sameRes = await app.inject({
      method: 'POST',
      url: '/auth/check-new-password',
      headers: { authorization: 'Bearer staff' },
      payload: { new_password: 'Default!Pass1234' },
    });
    expect(sameRes.statusCode).toBe(400);
    expect(sameRes.json().error.code).toBe('PASSWORD_MATCHES_DEFAULT');

    const diffRes = await app.inject({
      method: 'POST',
      url: '/auth/check-new-password',
      headers: { authorization: 'Bearer staff' },
      payload: { new_password: 'BrandNew!Pass5678' },
    });
    expect(diffRes.statusCode).toBe(200);
    expect(diffRes.json().allowed).toBe(true);
  });

  it('exports audit log CSV for admin+aal2 and logs the export', async () => {
    const { app, appSettingsService } = setup();
    const res = await app.inject({
      method: 'GET',
      url: '/admin/audit?format=csv',
      headers: { authorization: 'Bearer admin' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.body).toContain('ADMIN_UPDATE_SETTINGS');
    expect(appSettingsService.writeAuditExportLog).toHaveBeenCalledTimes(1);
  });

  it('serves cached ETag KDS setting and enforces RBAC + branch isolation on PATCH /ops/kds-setting', async () => {
    const { app, appSettingsService } = setup();

    // Staff can read own branch KDS setting and receives ETag
    const getRes = await app.inject({
      method: 'GET',
      url: '/ops/kds-setting',
      headers: { authorization: 'Bearer staff' },
    });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json()).toEqual({
      branch_id: '11111111-1111-1111-1111-111111111111',
      kds_enabled: true,
    });
    const etag = getRes.headers.etag as string;
    expect(etag).toBeTruthy();

    // Matching If-None-Match returns 304
    const notModifiedRes = await app.inject({
      method: 'GET',
      url: '/ops/kds-setting',
      headers: { authorization: 'Bearer staff', 'if-none-match': etag },
    });
    expect(notModifiedRes.statusCode).toBe(304);

    // Staff cannot update KDS setting
    const staffPatch = await app.inject({
      method: 'PATCH',
      url: '/ops/kds-setting',
      headers: { authorization: 'Bearer staff' },
      payload: { kds_enabled: false },
    });
    expect(staffPatch.statusCode).toBe(403);

    // Manager cannot update another branch
    const crossBranchPatch = await app.inject({
      method: 'PATCH',
      url: '/ops/kds-setting',
      headers: { authorization: 'Bearer manager' },
      payload: { branch_id: '22222222-2222-2222-2222-222222222222', kds_enabled: false },
    });
    expect(crossBranchPatch.statusCode).toBe(403);

    // Manager updates own branch KDS setting -> returns transitioned count
    const mgrPatch = await app.inject({
      method: 'PATCH',
      url: '/ops/kds-setting',
      headers: { authorization: 'Bearer manager' },
      payload: { kds_enabled: false },
    });
    expect(mgrPatch.statusCode).toBe(200);
    expect(mgrPatch.json()).toEqual({
      branch_id: '11111111-1111-1111-1111-111111111111',
      kds_enabled: false,
      transitioned_order_count: 2,
    });
    expect(appSettingsService.setBranchKdsSetting).toHaveBeenCalledTimes(1);
  });
});
