import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabasePayrollService, PayrollError } from './payroll.js';
import type { AuthActor } from '../lib/auth.js';

const ADMIN_ACTOR: AuthActor = {
  id: '00000000-0000-4000-8000-0000000000a1',
  role: 'admin',
  branchId: '11111111-1111-4000-8000-000000000001',
  aal: 'aal2',
  amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }],
  email: 'admin@test.local',
};

const BRANCH_ID = '11111111-1111-4000-8000-000000000001';
const PERIOD_ID = '22222222-2222-4000-8000-000000000001';
const USER_ID = '33333333-3333-4000-8000-000000000001';

function createQueryChain(result: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    in: vi.fn(() => chain),
    lte: vi.fn(() => chain),
    gte: vi.fn(() => chain),
    order: vi.fn(() => chain),
    update: vi.fn(() => chain),
    insert: vi.fn(() => chain),
    maybeSingle: vi.fn(async () => ({
      data: Array.isArray(result.data) ? (result.data[0] ?? null) : result.data,
      error: result.error,
    })),
    single: vi.fn(async () => ({
      data: Array.isArray(result.data) ? (result.data[0] ?? null) : result.data,
      error: result.error,
    })),
    then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

describe('AUD-003 payroll service (save_payroll_calculation, legal_params_unverified, approve stale block)', () => {
  it('calls save_payroll_calculation RPC with legal_params_unverified count in legal_snapshot', async () => {
    const rpcSpy = vi.fn(async () => ({
      data: [
        {
          id: 'ps-1',
          period_id: PERIOD_ID,
          branch_id: BRANCH_ID,
          user_id: USER_ID,
          contract_id: 'ct-1',
          pay_type: 'hourly',
          worked_minutes: 480,
          ot_weekday_minutes: 0,
          ot_weekend_minutes: 0,
          ot_holiday_minutes: 0,
          night_minutes: 0,
          gross_vnd: 240000,
          insurance_employee_vnd: 0,
          insurance_employer_vnd: 0,
          taxable_income_vnd: 240000,
          pit_vnd: 0,
          advances_vnd: 0,
          deductions_vnd: 0,
          net_vnd: 240000,
          warnings: [],
          calculation_meta: { rounding_rule: 'HALF_UP_INT_VND' },
        },
      ],
      error: null,
    }));

    const tableHandlers: Record<string, () => ReturnType<typeof createQueryChain>> = {
      payroll_periods: () =>
        createQueryChain({
          data: [
            {
              id: PERIOD_ID,
              branch_id: BRANCH_ID,
              period_code: '2026-12',
              period_start: '2026-12-01',
              period_end: '2026-12-31',
              status: 'draft',
              reviewed_by: null,
              reviewed_at: null,
              review_note: null,
              approved_by: null,
              approved_at: null,
              approval_note: null,
              locked_by: null,
              locked_at: null,
              legal_snapshot: null,
              created_at: '2026-12-01T00:00:00Z',
            },
          ],
          error: null,
        }),
      branches: () =>
        createQueryChain({
          data: [{ id: BRANCH_ID, name: 'CN1', wage_region: 1 }],
          error: null,
        }),
      legal_params: () =>
        createQueryChain({
          data: [
            {
              key: 'min_wage_monthly',
              value: { region_1: 4960000, region_2: 4410000, region_3: 3860000, region_4: 3450000 },
              effective_from: '2024-07-01',
              needs_verification: true,
            },
            {
              key: 'min_wage_hourly',
              value: { region_1: 23800, region_2: 21200, region_3: 18600, region_4: 16600 },
              effective_from: '2024-07-01',
              needs_verification: true,
            },
            {
              key: 'bhxh_rates',
              value: {
                employee: { bhxh: 0.08, bhyt: 0.015, bhtn: 0.01 },
                employer: { bhxh: 0.175, bhyt: 0.03, bhtn: 0.01 },
                cap_multiplier: 20,
                base_salary_vnd: 2340000,
              },
              effective_from: '2024-07-01',
              needs_verification: false,
            },
            {
              key: 'pit_rules',
              value: {
                personal_deduction_vnd: 11000000,
                dependent_deduction_vnd: 4400000,
                brackets: [{ up_to_vnd: 5000000, rate: 0.05 }, { up_to_vnd: null, rate: 0.1 }],
              },
              effective_from: '2020-07-01',
              needs_verification: false,
            },
            {
              key: 'overtime_rules',
              value: {
                weekday_ot_multiplier: 1.5,
                weekend_ot_multiplier: 2.0,
                holiday_ot_multiplier: 3.0,
                night_premium_rate: 0.3,
              },
              effective_from: '2021-01-01',
              needs_verification: false,
            },
          ],
          error: null,
        }),
      employment_contracts: () =>
        createQueryChain({
          data: [
            {
              id: 'ct-1',
              user_id: USER_ID,
              branch_id: BRANCH_ID,
              pay_type: 'hourly',
              base_rate_vnd: 30000,
              standard_hours_per_month: 208,
              allowance_vnd: 0,
              non_taxable_allowance_vnd: 0,
              insurance_base_vnd: null,
              has_mandatory_insurance: false,
              dependents_count: 0,
              effective_from: '2026-01-01',
              effective_to: null,
              below_min_wage_warning: false,
              note: null,
              created_at: '2026-01-01T00:00:00Z',
            },
          ],
          error: null,
        }),
      attendance_days: () =>
        createQueryChain({
          data: [
            {
              user_id: USER_ID,
              work_date: '2026-12-02',
              worked_minutes: 480,
              ot_minutes: 0,
              night_minutes: 0,
              missing_punch_out: false,
            },
          ],
          error: null,
        }),
      advances: () => createQueryChain({ data: [], error: null }),
      deductions: () => createQueryChain({ data: [], error: null }),
      payslip_lines: () => createQueryChain({ data: [], error: null }),
      profiles: () =>
        createQueryChain({
          data: [{ id: USER_ID, full_name: 'Staff A', branch_id: BRANCH_ID, role: 'staff', is_active: true }],
          error: null,
        }),
      audit_log: () => createQueryChain({ data: null, error: null }),
    };

    const mockSupabase = {
      from: vi.fn((table: string) => (tableHandlers[table] ?? (() => createQueryChain({ data: [], error: null })))()),
      rpc: rpcSpy,
    } as unknown as SupabaseClient;

    const service = createSupabasePayrollService('https://test.supabase.co', 'service-role-key', mockSupabase);
    const result = await service.calculatePeriod(ADMIN_ACTOR, PERIOD_ID);

    expect(rpcSpy).toHaveBeenCalledTimes(1);
    expect(rpcSpy).toHaveBeenCalledWith(
      'save_payroll_calculation',
      expect.objectContaining({
        p_period_id: PERIOD_ID,
        p_legal_snapshot: expect.objectContaining({
          legal_params_unverified: 2,
        }),
      }),
    );
    expect(result.period.legal_params_unverified).toBe(2);
    expect(result.payslips).toHaveLength(1);
  });

  it('rejects approvePeriod with Vietnamese error when any payslip has stale_payslip_not_deleted_requires_review', async () => {
    const updateSpy = vi.fn();
    const mockSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'payroll_periods') {
          const chain = createQueryChain({
            data: {
              id: PERIOD_ID,
              branch_id: BRANCH_ID,
              period_code: '2026-12',
              period_start: '2026-12-01',
              period_end: '2026-12-31',
              status: 'reviewed',
              reviewed_by: 'u-mgr',
              reviewed_at: '2026-12-31T00:00:00Z',
              review_note: null,
              approved_by: null,
              approved_at: null,
              approval_note: null,
              locked_by: null,
              locked_at: null,
              legal_snapshot: null,
              created_at: '2026-12-01T00:00:00Z',
            },
            error: null,
          });
          chain.update = updateSpy;
          return chain;
        }
        if (table === 'branches') {
          return createQueryChain({
            data: [{ id: BRANCH_ID, name: 'CN1', wage_region: 1 }],
            error: null,
          });
        }
        if (table === 'payslips') {
          return createQueryChain({
            data: [
              { id: 'ps-1', warnings: [] },
              { id: 'ps-stale', warnings: ['stale_payslip_not_deleted_requires_review'] },
            ],
            error: null,
          });
        }
        return createQueryChain({ data: [], error: null });
      }),
      rpc: vi.fn(),
    } as unknown as SupabaseClient;

    const service = createSupabasePayrollService('https://test.supabase.co', 'service-role-key', mockSupabase);
    await expect(service.approvePeriod(ADMIN_ACTOR, PERIOD_ID)).rejects.toMatchObject({
      statusCode: 409,
      code: 'STALE_PAYSLIPS_REQUIRE_REVIEW',
    });
    await expect(service.approvePeriod(ADMIN_ACTOR, PERIOD_ID)).rejects.toBeInstanceOf(PayrollError);
    expect(updateSpy).not.toHaveBeenCalled();
  });
});
