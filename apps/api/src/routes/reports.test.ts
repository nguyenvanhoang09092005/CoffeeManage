import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import type { ApiEnv } from '../config/env.js';
import type { AuthActor, AuthVerifier } from '../services/admin-users.js';
import type {
  ReportDashboardData,
  ReportExportAuditMeta,
  ReportService,
} from '../services/reports.js';

const TEST_ENV: ApiEnv = {
  appEnv: 'development',
  port: 3001,
  host: '127.0.0.1',
  trustProxy: false,
  allowedOrigins: ['http://localhost:5173'],
};

const BRANCH_1 = '11111111-1111-1111-1111-111111111111';
const BRANCH_2 = '22222222-2222-2222-2222-222222222222';

function makeActors(nowSec: number): Record<string, AuthActor> {
  return {
    'admin-aal2': {
      id: '00000000-0000-0000-0000-0000000000a1',
      role: 'admin',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal2',
      passwordAuthAt: nowSec - 30,
    },
    'admin-aal1': {
      id: '00000000-0000-0000-0000-0000000000a1',
      role: 'admin',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal1',
      passwordAuthAt: nowSec - 30,
    },
    'manager-cn1-aal2': {
      id: '00000000-0000-0000-0000-0000000000b1',
      role: 'manager',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal2',
      passwordAuthAt: nowSec - 30,
    },
    'manager-cn1-aal1': {
      id: '00000000-0000-0000-0000-0000000000b1',
      role: 'manager',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal1',
      passwordAuthAt: nowSec - 30,
    },
    'inactive-manager': {
      id: '00000000-0000-0000-0000-0000000000e1',
      role: 'manager',
      branchId: BRANCH_1,
      isActive: false,
      aal: 'aal2',
      passwordAuthAt: nowSec - 30,
    },
    'staff-cn1': {
      id: '00000000-0000-0000-0000-0000000000c1',
      role: 'staff',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal2',
      passwordAuthAt: nowSec - 30,
    },
  };
}

const SAMPLE_DASHBOARD: ReportDashboardData = {
  filters: { from: '2026-11-01', to: '2026-11-30', branchId: BRANCH_1 },
  lastRefreshedAt: '2026-11-10T10:00:00.000Z',
  revenueDaily: [
    {
      branch_id: BRANCH_1,
      report_date: '2026-11-10',
      method: 'cash',
      order_count: 1,
      payment_count: 1,
      revenue_vnd: 70000,
    },
    {
      branch_id: BRANCH_1,
      report_date: '2026-11-10',
      method: 'vietqr',
      order_count: 1,
      payment_count: 1,
      revenue_vnd: 45000,
    },
  ],
  revenueHourly: [
    { report_hour: 9, order_count: 1, revenue_vnd: 70000 },
    { report_hour: 10, order_count: 1, revenue_vnd: 45000 },
  ],
  revenueByCategory: [
    { category_name: 'Cà phê', items_sold: 2, revenue_vnd: 70000 },
    { category_name: 'Trà', items_sold: 1, revenue_vnd: 45000 },
  ],
  topItems: [
    {
      menu_item_id: '82000000-0000-0000-0000-000000000001',
      menu_item_name: 'Bạc xỉu',
      category_name: 'Cà phê',
      qty_sold: 2,
      revenue_vnd: 70000,
    },
  ],
  cogsMargin: [
    {
      branch_id: BRANCH_1,
      report_date: '2026-11-10',
      revenue_vnd: 115000,
      cogs_vnd: 30000,
      gross_profit_vnd: 85000,
      gross_margin_bps: 7391,
    },
  ],
  laborCost: [
    {
      branch_id: BRANCH_1,
      period_code: '2026-11',
      period_start: '2026-11-01',
      period_end: '2026-11-30',
      period_status: 'approved',
      employee_count: 1,
      labor_cost_vnd: 35000,
      revenue_vnd: 115000,
      labor_cost_bps: 3043,
    },
  ],
  inventoryVariance: [
    {
      branch_id: BRANCH_1,
      report_date: '2026-11-10',
      stocktake_count: 1,
      net_variance_vnd: -15000,
      abs_variance_vnd: 15000,
      waste_cost_vnd: 6000,
    },
  ],
  attendanceSummary: [
    {
      branch_id: BRANCH_1,
      work_date: '2026-11-10',
      staff_count: 1,
      total_worked_minutes: 480,
      total_ot_minutes: 60,
      total_night_minutes: 0,
      late_count: 1,
      total_late_minutes: 10,
      early_leave_count: 0,
      missing_punch_out_count: 0,
    },
  ],
  reconciliation: [
    {
      branch_id: BRANCH_1,
      report_date: '2026-11-10',
      report_revenue_vnd: 115000,
      payment_count: 2,
      payment_total_vnd: 115000,
      invoice_count: 2,
      invoice_total_vnd: 115000,
      payment_diff_vnd: 0,
      invoice_diff_vnd: 0,
    },
  ],
};

function createFixture(exportRateLimitMax = 5) {
  const nowSec = Math.floor(Date.now() / 1000);
  const actors = makeActors(nowSec);
  const audits: Array<{ actor: AuthActor; meta: ReportExportAuditMeta }> = [];

  const authVerifier: AuthVerifier = {
    verifyBearerToken: vi.fn(async (token: string) => actors[token] ?? null),
  };

  const reportService: ReportService = {
    getDashboardSummary: vi.fn(async (_actor, _token, filters) => ({
      ...SAMPLE_DASHBOARD,
      filters,
    })),
    refreshReports: vi.fn(async () => ({
      refreshedAt: '2026-11-10T10:05:00.000Z',
      triggerSource: 'manual',
      durationMs: 18,
    })),
    recordExportAudit: vi.fn(async (actor, meta) => {
      audits.push({ actor, meta });
    }),
  };

  const app = buildApp(TEST_ENV, {
    logger: false,
    authVerifier,
    reportService,
    reportExportRateLimitMax: exportRateLimitMax,
  });

  return { app, reportService, audits };
}

describe('reports routes', () => {
  it('rejects unauthenticated requests with 401', async () => {
    const { app } = createFixture();
    const res = await app.inject({
      method: 'GET',
      url: '/reports/export?format=csv&from=2026-11-01&to=2026-11-30',
    });
    expect(res.statusCode).toBe(401);
    await app.close();
  });

  it('blocks staff from summary, refresh, and export with 403', async () => {
    const { app } = createFixture();
    const headers = { authorization: 'Bearer staff-cn1' };

    const r1 = await app.inject({
      method: 'GET',
      url: '/reports/summary?from=2026-11-01&to=2026-11-30',
      headers,
    });
    const r2 = await app.inject({ method: 'POST', url: '/reports/refresh', headers });
    const r3 = await app.inject({
      method: 'GET',
      url: '/reports/export?format=csv&from=2026-11-01&to=2026-11-30',
      headers,
    });

    expect(r1.statusCode).toBe(403);
    expect(r2.statusCode).toBe(403);
    expect(r3.statusCode).toBe(403);
    await app.close();
  });

  it('blocks inactive accounts with 403', async () => {
    const { app } = createFixture();
    const res = await app.inject({
      method: 'GET',
      url: '/reports/export?format=csv&from=2026-11-01&to=2026-11-30',
      headers: { authorization: 'Bearer inactive-manager' },
    });
    expect(res.statusCode).toBe(403);
    await app.close();
  });

  it('requires aal2 (MFA) for both manager and admin on /reports/export', async () => {
    const { app } = createFixture();

    const mRes = await app.inject({
      method: 'GET',
      url: '/reports/export?format=csv&from=2026-11-01&to=2026-11-30',
      headers: { authorization: 'Bearer manager-cn1-aal1' },
    });
    expect(mRes.statusCode).toBe(403);
    expect(mRes.json().error.code).toBe('MFA_REQUIRED');

    const aRes = await app.inject({
      method: 'GET',
      url: '/reports/export?format=xlsx&from=2026-11-01&to=2026-11-30',
      headers: { authorization: 'Bearer admin-aal1' },
    });
    expect(aRes.statusCode).toBe(403);
    expect(aRes.json().error.code).toBe('MFA_REQUIRED');
    await app.close();
  });

  it('blocks manager from requesting another branch', async () => {
    const { app } = createFixture();
    const res = await app.inject({
      method: 'GET',
      url: `/reports/export?format=csv&from=2026-11-01&to=2026-11-30&branch_id=${BRANCH_2}`,
      headers: { authorization: 'Bearer manager-cn1-aal2' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('BRANCH_FORBIDDEN');
    await app.close();
  });

  it('exports CSV and XLSX for aal2 manager/admin and records audit log with actor, time, and filters', async () => {
    const { app, audits } = createFixture();

    const csvRes = await app.inject({
      method: 'GET',
      url: '/reports/export?format=csv&from=2026-11-01&to=2026-11-30',
      headers: { authorization: 'Bearer manager-cn1-aal2' },
    });
    expect(csvRes.statusCode).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.headers['content-disposition']).toContain('.csv');
    expect(csvRes.body).toContain('115000');

    const xlsxRes = await app.inject({
      method: 'GET',
      url: `/reports/export?format=xlsx&from=2026-11-01&to=2026-11-30&branch_id=${BRANCH_2}`,
      headers: { authorization: 'Bearer admin-aal2' },
    });
    expect(xlsxRes.statusCode).toBe(200);
    expect(xlsxRes.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(xlsxRes.rawPayload.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(
      true,
    );

    expect(audits).toHaveLength(2);
    expect(audits[0]?.actor.id).toBe('00000000-0000-0000-0000-0000000000b1');
    expect(audits[0]?.meta).toMatchObject({
      format: 'csv',
      from: '2026-11-01',
      to: '2026-11-30',
      branchId: BRANCH_1,
    });
    expect(typeof audits[0]?.meta.exportedAt).toBe('string');

    expect(audits[1]?.actor.role).toBe('admin');
    expect(audits[1]?.meta).toMatchObject({
      format: 'xlsx',
      from: '2026-11-01',
      to: '2026-11-30',
      branchId: BRANCH_2,
    });
    await app.close();
  });

  it('enforces strict rate-limiting on /reports/export', async () => {
    const { app } = createFixture(2);
    const headers = { authorization: 'Bearer admin-aal2' };
    const url = '/reports/export?format=csv&from=2026-11-01&to=2026-11-30';

    expect((await app.inject({ method: 'GET', url, headers })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url, headers })).statusCode).toBe(200);
    const third = await app.inject({ method: 'GET', url, headers });
    expect(third.statusCode).toBe(429);
    expect(third.json().error.code).toBe('RATE_LIMITED');
    await app.close();
  });

  it('rejects invalid date ranges with 400', async () => {
    const { app } = createFixture();
    const res = await app.inject({
      method: 'GET',
      url: '/reports/export?format=csv&from=2026-11-30&to=2026-11-01',
      headers: { authorization: 'Bearer admin-aal2' },
    });
    expect(res.statusCode).toBe(400);
    await app.close();
  });
});
