import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import type { ApiEnv } from '../config/env.js';
import type { AuthActor, AuthVerifier } from '../services/admin-users.js';
import {
  PayrollError,
  type PayrollPeriodSummary,
  type PayrollService,
  type PayslipDetail,
} from '../services/payroll.js';
import { generatePayslipPdf } from '../services/payslip-pdf.js';

const TEST_ENV: ApiEnv = {
  appEnv: 'development',
  port: 3001,
  host: '127.0.0.1',
  trustProxy: false,
  allowedOrigins: ['http://localhost:5173'],
};

const BRANCH_1 = '11111111-1111-1111-1111-111111111111';
const PERIOD_1 = '71000000-0000-0000-0000-000000000001';
const PAYSLIP_STAFF_A = '75000000-0000-0000-0000-000000000001';
const PAYSLIP_STAFF_B = '75000000-0000-0000-0000-000000000002';

function makeActors(nowSec: number): Record<string, AuthActor> {
  return {
    'admin-reauth': {
      id: '00000000-0000-0000-0000-0000000000a1',
      role: 'admin',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal2',
      passwordAuthAt: nowSec - 30,
    },
    'admin-stale-pw': {
      id: '00000000-0000-0000-0000-0000000000a1',
      role: 'admin',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal2',
      passwordAuthAt: nowSec - 600,
    },
    'admin-aal1': {
      id: '00000000-0000-0000-0000-0000000000a1',
      role: 'admin',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal1',
      passwordAuthAt: nowSec - 10,
    },
    'manager-cn1': {
      id: '00000000-0000-0000-0000-0000000000b1',
      role: 'manager',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal2',
      passwordAuthAt: nowSec - 10,
    },
    'staff-a': {
      id: '00000000-0000-0000-0000-0000000000c1',
      role: 'staff',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal1',
      passwordAuthAt: nowSec - 10,
    },
    'staff-b': {
      id: '00000000-0000-0000-0000-0000000000c2',
      role: 'staff',
      branchId: BRANCH_1,
      isActive: true,
      aal: 'aal1',
      passwordAuthAt: nowSec - 10,
    },
    'inactive-staff': {
      id: '00000000-0000-0000-0000-0000000000c9',
      role: 'staff',
      branchId: BRANCH_1,
      isActive: false,
      aal: 'aal1',
      passwordAuthAt: nowSec - 10,
    },
  };
}

function createFakePayrollService() {
  const auditEvents: Array<{ action: string; actorId: string; entityId: string }> = [];
  let periodStatus: PayrollPeriodSummary['status'] = 'draft';

  const makePeriod = (): PayrollPeriodSummary => ({
    id: PERIOD_1,
    branch_id: BRANCH_1,
    branch_name: 'Chi nhanh 1',
    wage_region: 1,
    period_code: '2026-10',
    period_start: '2026-10-01',
    period_end: '2026-10-31',
    status: periodStatus,
    reviewed_by: null,
    reviewed_at: null,
    review_note: null,
    approved_by: null,
    approved_at: null,
    approval_note: null,
    locked_by: null,
    locked_at: null,
    created_at: '2026-10-01T00:00:00Z',
  });

  const payslips: Record<string, PayslipDetail> = {
    [PAYSLIP_STAFF_A]: {
      id: PAYSLIP_STAFF_A,
      period_id: PERIOD_1,
      period_code: '2026-10',
      period_start: '2026-10-01',
      period_end: '2026-10-31',
      period_status: 'locked',
      branch_id: BRANCH_1,
      branch_name: 'Chi nhanh 1',
      user_id: '00000000-0000-0000-0000-0000000000c1',
      employee_name: 'Nguyen Van A',
      contract_id: '70000000-0000-0000-0000-000000000001',
      pay_type: 'hourly',
      worked_minutes: 6000,
      ot_weekday_minutes: 120,
      ot_weekend_minutes: 0,
      ot_holiday_minutes: 0,
      night_minutes: 0,
      gross_vnd: 3090000,
      insurance_employee_vnd: 0,
      insurance_employer_vnd: 0,
      taxable_income_vnd: 0,
      pit_vnd: 0,
      advances_vnd: 500000,
      deductions_vnd: 0,
      net_vnd: 2590000,
      warnings: [],
      rounding_rule: 'HALF_UP_VND',
      lines: [
        {
          id: '76000000-0000-0000-0000-000000000001',
          kind: 'earning',
          code: 'BASE_PAY',
          label: 'Lương cơ bản theo giờ',
          amount_vnd: 3000000,
          source: 'contract',
          sort_order: 1,
        },
        {
          id: '76000000-0000-0000-0000-000000000002',
          kind: 'overtime',
          code: 'OT_WEEKDAY_150',
          label: 'Tăng ca ngày thường (150%)',
          amount_vnd: 90000,
          source: 'legal_params:overtime_rules',
          sort_order: 2,
        },
        {
          id: '76000000-0000-0000-0000-000000000003',
          kind: 'advance',
          code: 'ADVANCE_1',
          label: 'Ứng lương',
          amount_vnd: -500000,
          source: 'advance:1',
          sort_order: 3,
        },
      ],
    },
    [PAYSLIP_STAFF_B]: {
      id: PAYSLIP_STAFF_B,
      period_id: PERIOD_1,
      period_code: '2026-10',
      period_start: '2026-10-01',
      period_end: '2026-10-31',
      period_status: 'locked',
      branch_id: BRANCH_1,
      branch_name: 'Chi nhanh 1',
      user_id: '00000000-0000-0000-0000-0000000000c2',
      employee_name: 'Tran Thi B',
      contract_id: '70000000-0000-0000-0000-000000000002',
      pay_type: 'monthly',
      worked_minutes: 12480,
      ot_weekday_minutes: 0,
      ot_weekend_minutes: 0,
      ot_holiday_minutes: 0,
      night_minutes: 0,
      gross_vnd: 10000000,
      insurance_employee_vnd: 1050000,
      insurance_employer_vnd: 2150000,
      taxable_income_vnd: 0,
      pit_vnd: 0,
      advances_vnd: 0,
      deductions_vnd: 0,
      net_vnd: 8950000,
      warnings: [],
      rounding_rule: 'HALF_UP_VND',
      lines: [],
    },
  };

  const service: PayrollService = {
    listBranches: vi.fn(async () => [{ id: BRANCH_1, name: 'Chi nhanh 1', wage_region: 1 as const }]),
    listContracts: vi.fn(async () => []),
    createContract: vi.fn(async (_actor, input) => ({
      id: '70000000-0000-0000-0000-000000000099',
      ...input,
      standard_hours_per_month: input.standard_hours_per_month ?? 208,
      allowance_vnd: input.allowance_vnd ?? 0,
      non_taxable_allowance_vnd: input.non_taxable_allowance_vnd ?? 0,
      insurance_base_vnd: input.insurance_base_vnd ?? null,
      has_mandatory_insurance: input.has_mandatory_insurance ?? true,
      dependents_count: input.dependents_count ?? 0,
      effective_to: input.effective_to ?? null,
      note: input.note ?? null,
      below_min_wage_warning: input.base_rate_vnd < 25500,
      warning: input.base_rate_vnd < 25500
        ? {
            code: 'BELOW_MIN_WAGE',
            message: 'Lương thấp hơn tối thiểu vùng',
            wage_region: 1,
            contract_rate_vnd: input.base_rate_vnd,
            min_wage_vnd: 25500,
          }
        : null,
      created_at: '2026-10-01T00:00:00Z',
    })),
    listPeriods: vi.fn(async () => [makePeriod()]),
    createPeriod: vi.fn(async () => makePeriod()),
    getPeriodHours: vi.fn(async (actor) => {
      if (actor.role === 'manager' && actor.branchId !== BRANCH_1) {
        throw new PayrollError(403, 'FORBIDDEN', 'Cross-branch denied');
      }
      return {
        period: makePeriod(),
        rows: [
          {
            user_id: '00000000-0000-0000-0000-0000000000c1',
            employee_name: 'Nguyen Van A',
            days_count: 15,
            worked_minutes: 6000,
            ot_weekday_minutes: 120,
            ot_weekend_minutes: 0,
            ot_holiday_minutes: 0,
            night_minutes: 0,
            missing_punch_out_days: 0,
          },
        ],
      };
    }),
    reviewPeriod: vi.fn(async (actor, periodId) => {
      if (periodStatus === 'locked') {
        throw new PayrollError(409, 'PERIOD_LOCKED', 'Payroll period is locked');
      }
      if (periodStatus !== 'draft') {
        throw new PayrollError(409, 'INVALID_TRANSITION', 'Only draft periods can be reviewed');
      }
      periodStatus = 'reviewed';
      auditEvents.push({ action: 'PAYROLL_PERIOD_REVIEW', actorId: actor.id, entityId: periodId });
      return makePeriod();
    }),
    addAdvance: vi.fn(async () => {
      if (periodStatus === 'locked') {
        throw new PayrollError(409, 'PERIOD_LOCKED', 'Payroll period is locked');
      }
      return { id: '73000000-0000-0000-0000-000000000001' };
    }),
    addDeduction: vi.fn(async () => {
      if (periodStatus === 'locked') {
        throw new PayrollError(409, 'PERIOD_LOCKED', 'Payroll period is locked');
      }
      return { id: '74000000-0000-0000-0000-000000000001' };
    }),
    calculatePeriod: vi.fn(async () => {
      if (periodStatus === 'locked') {
        throw new PayrollError(409, 'PERIOD_LOCKED', 'Payroll period is locked');
      }
      return { period: makePeriod(), payslips: [payslips[PAYSLIP_STAFF_A]!] };
    }),
    approvePeriod: vi.fn(async (actor, periodId) => {
      if (periodStatus !== 'reviewed') {
        throw new PayrollError(409, 'INVALID_TRANSITION', 'Only reviewed periods can be approved');
      }
      periodStatus = 'approved';
      auditEvents.push({ action: 'PAYROLL_PERIOD_APPROVE', actorId: actor.id, entityId: periodId });
      return makePeriod();
    }),
    lockPeriod: vi.fn(async (actor, periodId) => {
      if (periodStatus !== 'approved') {
        throw new PayrollError(409, 'INVALID_TRANSITION', 'Only approved periods can be locked');
      }
      periodStatus = 'locked';
      auditEvents.push({ action: 'PAYROLL_PERIOD_LOCK', actorId: actor.id, entityId: periodId });
      return makePeriod();
    }),
    listPeriodPayslips: vi.fn(async () => [payslips[PAYSLIP_STAFF_A]!, payslips[PAYSLIP_STAFF_B]!]),
    listMyPayslips: vi.fn(async (actor) =>
      Object.values(payslips).filter((p) => p.user_id === actor.id && p.period_status === 'locked'),
    ),
    getPayslipDetail: vi.fn(async (actor, payslipId) => {
      const slip = payslips[payslipId];
      if (!slip) throw new PayrollError(404, 'NOT_FOUND', 'Payslip not found');
      if (actor.role === 'staff' && slip.user_id !== actor.id) {
        throw new PayrollError(403, 'FORBIDDEN', 'Cannot view another employee payslip');
      }
      auditEvents.push({ action: 'PAYSLIP_VIEW', actorId: actor.id, entityId: payslipId });
      return slip;
    }),
    exportPayslipPdf: vi.fn(async (actor, payslipId) => {
      const slip = payslips[payslipId];
      if (!slip) throw new PayrollError(404, 'NOT_FOUND', 'Payslip not found');
      if (actor.role === 'staff' && slip.user_id !== actor.id) {
        throw new PayrollError(403, 'FORBIDDEN', 'Cannot export another employee payslip');
      }
      auditEvents.push({ action: 'PAYSLIP_EXPORT_PDF', actorId: actor.id, entityId: payslipId });
      return {
        filename: `payslip-${slip.period_code}.pdf`,
        pdf: generatePayslipPdf(slip),
      };
    }),
  };

  return { service, auditEvents };
}

describe('payroll API routes & security isolation', () => {
  function setup() {
    const nowSec = Math.floor(Date.now() / 1000);
    const actors = makeActors(nowSec);
    const authVerifier: AuthVerifier = {
      verifyBearerToken: async (token) => actors[token] ?? null,
    };
    const fake = createFakePayrollService();
    const app = buildApp(TEST_ENV, {
      logger: false,
      authVerifier,
      payrollService: fake.service,
      payrollRateLimitMax: 100,
    });
    return { app, ...fake };
  }

  it('enforces workflow draft -> reviewed (manager) -> approved (admin+aal2+reauth) -> locked and blocks locked edits', async () => {
    const { app, auditEvents } = setup();

    // Manager reviews hours without seeing any salary money
    const hoursRes = await app.inject({
      method: 'GET',
      url: `/payroll/periods/${PERIOD_1}/hours`,
      headers: { authorization: 'Bearer manager-cn1' },
    });
    expect(hoursRes.statusCode).toBe(200);
    const hoursBody = hoursRes.json();
    expect(hoursBody.rows).toHaveLength(1);
    expect(JSON.stringify(hoursBody)).not.toContain('net_vnd');
    expect(JSON.stringify(hoursBody)).not.toContain('gross_vnd');

    const reviewRes = await app.inject({
      method: 'POST',
      url: `/payroll/periods/${PERIOD_1}/review`,
      headers: { authorization: 'Bearer manager-cn1' },
      payload: { note: 'Đã đối chiếu đủ chấm công' },
    });
    expect(reviewRes.statusCode).toBe(200);
    expect(reviewRes.json().period.status).toBe('reviewed');

    // Admin without AAL2 cannot approve
    const aal1Res = await app.inject({
      method: 'POST',
      url: `/payroll/periods/${PERIOD_1}/approve`,
      headers: { authorization: 'Bearer admin-aal1' },
      payload: {},
    });
    expect(aal1Res.statusCode).toBe(403);
    expect(aal1Res.json().error.code).toBe('MFA_AAL2_REQUIRED');

    // Admin with stale password auth (>5m) cannot approve
    const staleRes = await app.inject({
      method: 'POST',
      url: `/payroll/periods/${PERIOD_1}/approve`,
      headers: { authorization: 'Bearer admin-stale-pw' },
      payload: {},
    });
    expect(staleRes.statusCode).toBe(403);
    expect(staleRes.json().error.code).toBe('REAUTH_REQUIRED');

    // Admin with AAL2 + recent password auth approves and locks
    const approveRes = await app.inject({
      method: 'POST',
      url: `/payroll/periods/${PERIOD_1}/approve`,
      headers: { authorization: 'Bearer admin-reauth' },
      payload: { note: 'Đã kiểm tra bảng lương' },
    });
    expect(approveRes.statusCode).toBe(200);
    expect(approveRes.json().period.status).toBe('approved');

    const lockRes = await app.inject({
      method: 'POST',
      url: `/payroll/periods/${PERIOD_1}/lock`,
      headers: { authorization: 'Bearer admin-reauth' },
    });
    expect(lockRes.statusCode).toBe(200);
    expect(lockRes.json().period.status).toBe('locked');

    // Modifying locked period is blocked (409 PERIOD_LOCKED)
    const calcLocked = await app.inject({
      method: 'POST',
      url: `/payroll/periods/${PERIOD_1}/calculate`,
      headers: { authorization: 'Bearer admin-reauth' },
    });
    expect(calcLocked.statusCode).toBe(409);
    expect(calcLocked.json().error.code).toBe('PERIOD_LOCKED');

    expect(auditEvents.map((e) => e.action)).toEqual([
      'PAYROLL_PERIOD_REVIEW',
      'PAYROLL_PERIOD_APPROVE',
      'PAYROLL_PERIOD_LOCK',
    ]);
  });

  it('blocks manager from reading ANY salary/payslip/contract endpoints', async () => {
    const { app } = setup();

    const periodSlips = await app.inject({
      method: 'GET',
      url: `/payroll/periods/${PERIOD_1}/payslips`,
      headers: { authorization: 'Bearer manager-cn1' },
    });
    expect(periodSlips.statusCode).toBe(403);

    const mySlips = await app.inject({
      method: 'GET',
      url: '/payroll/payslips/me',
      headers: { authorization: 'Bearer manager-cn1' },
    });
    expect(mySlips.statusCode).toBe(403);

    const slipDetail = await app.inject({
      method: 'GET',
      url: `/payroll/payslips/${PAYSLIP_STAFF_A}`,
      headers: { authorization: 'Bearer manager-cn1' },
    });
    expect(slipDetail.statusCode).toBe(403);

    const slipPdf = await app.inject({
      method: 'GET',
      url: `/payroll/payslips/${PAYSLIP_STAFF_A}/pdf`,
      headers: { authorization: 'Bearer manager-cn1' },
    });
    expect(slipPdf.statusCode).toBe(403);

    const contracts = await app.inject({
      method: 'GET',
      url: '/payroll/contracts',
      headers: { authorization: 'Bearer manager-cn1' },
    });
    expect(contracts.statusCode).toBe(403);
  });

  it('allows staff A to view & export own payslip (with audit logs), blocks staff B payslip and inactive accounts', async () => {
    const { app, auditEvents } = setup();

    // Staff A lists own payslips -> sees only own
    const meRes = await app.inject({
      method: 'GET',
      url: '/payroll/payslips/me',
      headers: { authorization: 'Bearer staff-a' },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().payslips).toHaveLength(1);
    expect(meRes.json().payslips[0].id).toBe(PAYSLIP_STAFF_A);

    // Staff A views own payslip -> 200 + audit PAYSLIP_VIEW
    const ownRes = await app.inject({
      method: 'GET',
      url: `/payroll/payslips/${PAYSLIP_STAFF_A}`,
      headers: { authorization: 'Bearer staff-a' },
    });
    expect(ownRes.statusCode).toBe(200);
    expect(ownRes.json().payslip.net_vnd).toBe(2590000);

    // Staff A exports own PDF -> valid %PDF-1.4 + audit PAYSLIP_EXPORT_PDF
    const pdfRes = await app.inject({
      method: 'GET',
      url: `/payroll/payslips/${PAYSLIP_STAFF_A}/pdf`,
      headers: { authorization: 'Bearer staff-a' },
    });
    expect(pdfRes.statusCode).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.rawPayload.subarray(0, 8).toString('ascii')).toBe('%PDF-1.4');
    expect(pdfRes.rawPayload.toString('ascii')).toContain('%%EOF');

    // Staff A CANNOT view or export Staff B payslip
    const otherDetail = await app.inject({
      method: 'GET',
      url: `/payroll/payslips/${PAYSLIP_STAFF_B}`,
      headers: { authorization: 'Bearer staff-a' },
    });
    expect(otherDetail.statusCode).toBe(403);

    const otherPdf = await app.inject({
      method: 'GET',
      url: `/payroll/payslips/${PAYSLIP_STAFF_B}/pdf`,
      headers: { authorization: 'Bearer staff-a' },
    });
    expect(otherPdf.statusCode).toBe(403);

    // Inactive staff is blocked immediately
    const inactiveRes = await app.inject({
      method: 'GET',
      url: '/payroll/payslips/me',
      headers: { authorization: 'Bearer inactive-staff' },
    });
    expect(inactiveRes.statusCode).toBe(403);
    expect(inactiveRes.json().error.code).toBe('ACCOUNT_INACTIVE');

    expect(auditEvents.map((e) => e.action)).toEqual(['PAYSLIP_VIEW', 'PAYSLIP_EXPORT_PDF']);
  });
});
