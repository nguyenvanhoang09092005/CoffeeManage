import { describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import type { ApiEnv } from './config/env.js';
import type { AdminUserService, AuthActor, AuthVerifier } from './services/admin-users.js';
import { PayrollError, type PayrollService } from './services/payroll.js';
import type { ReportService } from './services/reports.js';

const TEST_ENV: ApiEnv = {
  appEnv: 'production',
  host: '127.0.0.1',
  port: 4000,
  allowedOrigins: ['https://erp.example.com'],
  trustProxy: false,
  supabaseUrl: 'https://demo.supabase.co',
  supabaseServiceRoleKey: 'test-service-role-key',
  cloudinaryCloudName: 'demo-cloud',
  cloudinaryApiKey: 'demo-key',
  cloudinaryApiSecret: 'demo-secret',
};

const BRANCH_1 = '11111111-1111-4111-8111-111111111111';
const BRANCH_2 = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '00000000-0000-4000-8000-0000000000a1';
const MANAGER_1_ID = '00000000-0000-4000-8000-0000000000b1';
const STAFF_1_ID = '00000000-0000-4000-8000-0000000000c1';
const STAFF_2_ID = '00000000-0000-4000-8000-0000000000c2';
const STAFF_2_PAYSLIP_ID = '33333333-3333-4333-8333-333333333333';

function nowSec(): number {
  return Math.floor(Date.now() / 1000);
}

function createVerifier(actors: Record<string, AuthActor>): AuthVerifier {
  return {
    async verifyBearerToken(token: string) {
      return actors[token] ?? null;
    },
  };
}

describe('P9 API IDOR & HTTP Hardening', () => {
  const actors: Record<string, AuthActor> = {
    'admin-aal2': {
      id: ADMIN_ID,
      role: 'admin',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal2',
      passwordAuthAt: nowSec(),
    },
    'manager-b1': {
      id: MANAGER_1_ID,
      role: 'manager',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal2',
      passwordAuthAt: nowSec(),
    },
    'staff-b1': {
      id: STAFF_1_ID,
      role: 'staff',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal1',
      passwordAuthAt: nowSec(),
    },
    'inactive-staff': {
      id: STAFF_2_ID,
      role: 'staff',
      branchId: BRANCH_2,
      isActive: false,
      aal: 'aal1',
      passwordAuthAt: nowSec(),
    },
  };

  function setupHardenedApp(opts?: {
    adminRateLimitMax?: number;
    reportExportRateLimitMax?: number;
    throwOnAdminCreate?: boolean;
  }) {
    const reportSummarySpy = vi.fn(
      async (
        _actor: AuthActor,
        _token: string,
        filters: { from: string; to: string; branchId: string | null },
      ) => ({
        filters,
        lastRefreshedAt: new Date().toISOString(),
        revenueDaily: [],
        revenueHourly: [],
        revenueByCategory: [],
        topItems: [],
        cogsMargin: [],
        laborCost: [],
        inventoryVariance: [],
        attendanceSummary: [],
        reconciliation: [],
      }),
    );

    const reportService: ReportService = {
      getDashboardSummary: reportSummarySpy,
      refreshReports: vi.fn(async () => ({
        refreshedAt: new Date().toISOString(),
        triggerSource: 'manual',
        durationMs: 12,
      })),
      recordExportAudit: vi.fn(async () => undefined),
    };

    const payrollService = {
      getPayslipDetail: vi.fn(async (actor: AuthActor, id: string) => {
        if (id === STAFF_2_PAYSLIP_ID && actor.id !== STAFF_2_ID && actor.role !== 'admin') {
          throw new PayrollError(403, 'FORBIDDEN', 'Cannot access another user payslip');
        }
        return { id, userId: STAFF_2_ID };
      }),
      exportPayslipPdf: vi.fn(async (actor: AuthActor, id: string) => {
        if (id === STAFF_2_PAYSLIP_ID && actor.id !== STAFF_2_ID && actor.role !== 'admin') {
          throw new PayrollError(403, 'FORBIDDEN', 'Cannot export another user payslip');
        }
        return { filename: 'payslip.pdf', pdf: Buffer.from('%PDF-1.4') };
      }),
      listPeriods: vi.fn(async () => []),
      createPeriod: vi.fn(),
      calculatePeriod: vi.fn(),
      reviewPeriod: vi.fn(),
      approvePeriod: vi.fn(),
      lockPeriod: vi.fn(),
      listPeriodPayslips: vi.fn(async () => []),
      listMyPayslips: vi.fn(async () => []),
      listContracts: vi.fn(async () => []),
      createContract: vi.fn(),
      addAdvance: vi.fn(),
      addDeduction: vi.fn(),
    } as unknown as PayrollService;

    const adminUserService: AdminUserService = {
      createUser: vi.fn(async () => {
        if (opts?.throwOnAdminCreate) {
          throw new Error('SECRET_DB_CONNECTION_STRING=postgres://leak');
        }
        return {
          id: STAFF_2_ID,
          email: 'new@example.com',
          full_name: 'New Staff',
          role: 'staff' as const,
          branch_id: BRANCH_1,
          is_active: true,
        };
      }),
      updateUserAccess: vi.fn(async (_actor, userId, patch) => ({
        id: userId,
        role: patch.role ?? 'staff',
        branch_id: patch.branch_id ?? BRANCH_1,
        is_active: patch.is_active ?? true,
      })),
    };

    const app = buildApp(TEST_ENV, {
      logger: false,
      authVerifier: createVerifier(actors),
      adminUserService,
      payrollService,
      reportService,
      adminRateLimitMax: opts?.adminRateLimitMax ?? 3,
      reportExportRateLimitMax: opts?.reportExportRateLimitMax ?? 2,
    });

    return { app, reportSummarySpy, payrollService };
  }

  it('blocks IDOR when staff requests another user payslip or PDF', async () => {
    const { app } = setupHardenedApp();
    const res = await app.inject({
      method: 'GET',
      url: `/payroll/payslips/${STAFF_2_PAYSLIP_ID}`,
      headers: { authorization: 'Bearer staff-b1' },
    });
    expect(res.statusCode).toBe(403);

    const pdfRes = await app.inject({
      method: 'GET',
      url: `/payroll/payslips/${STAFF_2_PAYSLIP_ID}/pdf`,
      headers: { authorization: 'Bearer staff-b1' },
    });
    expect(pdfRes.statusCode).toBe(403);
    await app.close();
  });

  it('blocks IDOR when manager CN1 requests CN2 payslip or CN2 report summary', async () => {
    const { app, reportSummarySpy } = setupHardenedApp();

    const payslipRes = await app.inject({
      method: 'GET',
      url: `/payroll/payslips/${STAFF_2_PAYSLIP_ID}`,
      headers: { authorization: 'Bearer manager-b1' },
    });
    expect(payslipRes.statusCode).toBe(403);

    const reportRes = await app.inject({
      method: 'GET',
      url: `/reports/summary?from=2026-12-01&to=2026-12-18&branch_id=${BRANCH_2}`,
      headers: { authorization: 'Bearer manager-b1' },
    });
    expect(reportRes.statusCode).toBe(403);
    expect(reportSummarySpy).not.toHaveBeenCalled();

    const ownReportRes = await app.inject({
      method: 'GET',
      url: `/reports/summary?from=2026-12-01&to=2026-12-18&branch_id=${BRANCH_1}`,
      headers: { authorization: 'Bearer manager-b1' },
    });
    expect(ownReportRes.statusCode).toBe(200);
    await app.close();
  });

  it('blocks deactivated accounts and non-admin callers on admin and media routes', async () => {
    const { app } = setupHardenedApp();

    const adminRes = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${STAFF_2_ID}`,
      headers: { authorization: 'Bearer manager-b1' },
      payload: { is_active: false },
    });
    expect(adminRes.statusCode).toBe(403);

    const inactiveRes = await app.inject({
      method: 'GET',
      url: `/payroll/payslips/${STAFF_2_PAYSLIP_ID}`,
      headers: { authorization: 'Bearer inactive-staff' },
    });
    expect(inactiveRes.statusCode).toBe(403);

    const mediaRes = await app.inject({
      method: 'POST',
      url: '/media/cloudinary-signature',
      headers: { authorization: 'Bearer staff-b1' },
      payload: { branch_id: BRANCH_1, format: 'jpg', file_size: 1024 },
    });
    expect(mediaRes.statusCode).toBe(403);
    await app.close();
  });

  it('enforces payload size limit (413), strict rate limits (429), security headers, and hides stack traces in production', async () => {
    const { app } = setupHardenedApp({
      adminRateLimitMax: 2,
      reportExportRateLimitMax: 1,
      throwOnAdminCreate: true,
    });

    // Security headers from hardened helmet config
    const healthRes = await app.inject({ method: 'GET', url: '/health' });
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.headers['x-content-type-options']).toBe('nosniff');
    expect(healthRes.headers['x-frame-options']).toBe('DENY');
    expect(healthRes.headers['strict-transport-security']).toContain('max-age=31536000');
    expect(healthRes.headers['content-security-policy']).toContain("frame-ancestors 'none'");

    // Oversized payload > 100 KB -> 413 without stack trace
    const hugeBody = JSON.stringify({ padding: 'x'.repeat(120_000) });
    const bigRes = await app.inject({
      method: 'POST',
      url: '/admin/users',
      headers: {
        authorization: 'Bearer admin-aal2',
        'content-type': 'application/json',
      },
      payload: hugeBody,
    });
    expect(bigRes.statusCode).toBe(413);
    expect(bigRes.json()).toEqual({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Payload exceeds maximum allowed size',
      },
    });

    // Production unhandled error hides stack trace and secret message
    const errRes = await app.inject({
      method: 'POST',
      url: '/admin/users',
      headers: { authorization: 'Bearer admin-aal2' },
      payload: {
        email: 'staff@example.com',
        password: 'StrongPassword123!',
        full_name: 'Staff',
        role: 'staff',
        branch_id: BRANCH_1,
      },
    });
    expect(errRes.statusCode).toBe(500);
    expect(errRes.body).not.toContain('SECRET_DB_CONNECTION_STRING');
    expect(errRes.body).not.toContain('at ');
    expect(errRes.json()).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });

    // Rate limit on report export (max=1)
    const exp1 = await app.inject({
      method: 'GET',
      url: '/reports/export?format=csv&from=2026-12-01&to=2026-12-18',
      headers: { authorization: 'Bearer admin-aal2' },
    });
    expect(exp1.statusCode).toBe(200);

    const exp2 = await app.inject({
      method: 'GET',
      url: '/reports/export?format=csv&from=2026-12-01&to=2026-12-18',
      headers: { authorization: 'Bearer admin-aal2' },
    });
    expect(exp2.statusCode).toBe(429);
    expect(exp2.json().error.code).toBe('RATE_LIMITED');

    await app.close();
  });

  it('temporarily locks out repeated failed admin authentication attempts (429 ACCOUNT_TEMP_LOCKED)', async () => {
    const { app } = setupHardenedApp({ adminRateLimitMax: 20 });

    for (let i = 0; i < 5; i += 1) {
      const res = await app.inject({
        method: 'PATCH',
        url: `/admin/users/${STAFF_2_ID}`,
        headers: { authorization: 'Bearer manager-b1' },
        payload: { is_active: false },
      });
      expect(res.statusCode).toBe(403);
    }

    const lockedRes = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${STAFF_2_ID}`,
      headers: { authorization: 'Bearer manager-b1' },
      payload: { is_active: false },
    });
    expect(lockedRes.statusCode).toBe(429);
    expect(lockedRes.json().error.code).toBe('ACCOUNT_TEMP_LOCKED');

    await app.close();
  });
});
