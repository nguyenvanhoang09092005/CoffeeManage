import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AuditRecordInput, AuthActor } from './admin-users.js';
import {
  calculatePayslip,
  checkContractBelowMinWage,
  ROUNDING_RULE,
  type BhxhRatesParam,
  type OvertimeRulesParam,
  type PayrollLegalParams,
  type PayrollWarning,
  type PayslipLineKind,
  type PayType,
  type PitRulesParam,
  type RegionalWages,
  type WageRegion,
} from './payroll-calculator.js';
import { generatePayslipPdf } from './payslip-pdf.js';

export type PayrollStatus = 'draft' | 'reviewed' | 'approved' | 'locked';
export type DeductionKind = 'deduction' | 'bonus' | 'prior_adjustment';

export class PayrollError extends Error {
  readonly statusCode: 400 | 403 | 404 | 409 | 422;
  readonly code: string;

  constructor(statusCode: 400 | 403 | 404 | 409 | 422, code: string, message: string) {
    super(message);
    this.name = 'PayrollError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface BranchWageSummary {
  id: string;
  name: string;
  wage_region: WageRegion;
}

export interface CreateContractInput {
  user_id: string;
  branch_id: string;
  pay_type: PayType;
  base_rate_vnd: number;
  standard_hours_per_month?: number;
  allowance_vnd?: number;
  non_taxable_allowance_vnd?: number;
  insurance_base_vnd?: number | null;
  has_mandatory_insurance?: boolean;
  dependents_count?: number;
  effective_from: string;
  effective_to?: string | null;
  note?: string | null;
}

export interface EmploymentContractItem {
  id: string;
  user_id: string;
  employee_name?: string;
  branch_id: string;
  pay_type: PayType;
  base_rate_vnd: number;
  standard_hours_per_month: number;
  allowance_vnd: number;
  non_taxable_allowance_vnd: number;
  insurance_base_vnd: number | null;
  has_mandatory_insurance: boolean;
  dependents_count: number;
  effective_from: string;
  effective_to: string | null;
  below_min_wage_warning: boolean;
  warning?: PayrollWarning | null;
  note: string | null;
  created_at: string;
}

export interface CreatePeriodInput {
  branch_id: string;
  period_code: string;
  period_start: string;
  period_end: string;
}

export interface PayrollPeriodSummary {
  id: string;
  branch_id: string;
  branch_name: string;
  wage_region: WageRegion;
  period_code: string;
  period_start: string;
  period_end: string;
  status: PayrollStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  approved_by: string | null;
  approved_at: string | null;
  approval_note: string | null;
  locked_by: string | null;
  locked_at: string | null;
  legal_params_unverified?: number;
  created_at: string;
}

export interface PeriodHoursRow {
  user_id: string;
  employee_name: string;
  days_count: number;
  worked_minutes: number;
  ot_weekday_minutes: number;
  ot_weekend_minutes: number;
  ot_holiday_minutes: number;
  night_minutes: number;
  missing_punch_out_days: number;
}

export interface AddAdvanceInput {
  user_id: string;
  amount_vnd: number;
  reason: string;
}

export interface AddDeductionInput {
  user_id: string;
  kind: DeductionKind;
  amount_vnd: number;
  reason: string;
  reference_period_id?: string | null;
}

export interface PayslipLineItem {
  id: string;
  kind: PayslipLineKind;
  code: string;
  label: string;
  amount_vnd: number;
  source: string;
  sort_order: number;
}

export interface PayslipDetail {
  id: string;
  period_id: string;
  period_code: string;
  period_start: string;
  period_end: string;
  period_status: PayrollStatus;
  branch_id: string;
  branch_name: string;
  user_id: string;
  employee_name: string;
  contract_id: string | null;
  pay_type: PayType;
  worked_minutes: number;
  ot_weekday_minutes: number;
  ot_weekend_minutes: number;
  ot_holiday_minutes: number;
  night_minutes: number;
  gross_vnd: number;
  insurance_employee_vnd: number;
  insurance_employer_vnd: number;
  taxable_income_vnd: number;
  pit_vnd: number;
  advances_vnd: number;
  deductions_vnd: number;
  net_vnd: number;
  warnings: PayrollWarning[];
  rounding_rule: string;
  lines: PayslipLineItem[];
}

export interface PayrollService {
  listBranches(actor: AuthActor): Promise<BranchWageSummary[]>;
  listContracts(actor: AuthActor, branchId?: string): Promise<EmploymentContractItem[]>;
  createContract(actor: AuthActor, input: CreateContractInput): Promise<EmploymentContractItem>;
  listPeriods(actor: AuthActor, branchId?: string): Promise<PayrollPeriodSummary[]>;
  createPeriod(actor: AuthActor, input: CreatePeriodInput): Promise<PayrollPeriodSummary>;
  getPeriodHours(
    actor: AuthActor,
    periodId: string,
  ): Promise<{ period: PayrollPeriodSummary; rows: PeriodHoursRow[] }>;
  reviewPeriod(actor: AuthActor, periodId: string, note?: string): Promise<PayrollPeriodSummary>;
  addAdvance(actor: AuthActor, periodId: string, input: AddAdvanceInput): Promise<{ id: string }>;
  addDeduction(
    actor: AuthActor,
    periodId: string,
    input: AddDeductionInput,
  ): Promise<{ id: string }>;
  calculatePeriod(
    actor: AuthActor,
    periodId: string,
  ): Promise<{ period: PayrollPeriodSummary; payslips: PayslipDetail[] }>;
  approvePeriod(actor: AuthActor, periodId: string, note?: string): Promise<PayrollPeriodSummary>;
  lockPeriod(actor: AuthActor, periodId: string): Promise<PayrollPeriodSummary>;
  listPeriodPayslips(actor: AuthActor, periodId: string): Promise<PayslipDetail[]>;
  listMyPayslips(actor: AuthActor): Promise<PayslipDetail[]>;
  getPayslipDetail(actor: AuthActor, payslipId: string): Promise<PayslipDetail>;
  exportPayslipPdf(
    actor: AuthActor,
    payslipId: string,
  ): Promise<{ filename: string; pdf: Buffer }>;
}

interface LegalParamRow {
  key: string;
  value: Record<string, unknown>;
  effective_from: string;
  needs_verification: boolean;
}

interface BranchRow {
  id: string;
  name: string;
  wage_region: number;
}

interface ProfileRow {
  id: string;
  full_name: string;
  branch_id: string | null;
  role: string;
  is_active: boolean;
}

interface ContractRow {
  id: string;
  user_id: string;
  branch_id: string;
  pay_type: PayType;
  base_rate_vnd: number;
  standard_hours_per_month: number;
  allowance_vnd: number;
  non_taxable_allowance_vnd: number;
  insurance_base_vnd: number | null;
  has_mandatory_insurance: boolean;
  dependents_count: number;
  effective_from: string;
  effective_to: string | null;
  below_min_wage_warning: boolean;
  note: string | null;
  created_at: string;
}

interface PeriodRow {
  id: string;
  branch_id: string;
  period_code: string;
  period_start: string;
  period_end: string;
  status: PayrollStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  approved_by: string | null;
  approved_at: string | null;
  approval_note: string | null;
  locked_by: string | null;
  locked_at: string | null;
  legal_snapshot?: Record<string, unknown> | null;
  created_at: string;
}

interface AttendanceDayRow {
  user_id: string;
  work_date: string;
  worked_minutes: number;
  ot_minutes: number;
  night_minutes: number;
  missing_punch_out: boolean;
}

interface AdvanceRow {
  id: string;
  user_id: string;
  amount_vnd: number;
  reason: string;
}

interface DeductionRow {
  id: string;
  user_id: string;
  kind: DeductionKind;
  amount_vnd: number;
  reason: string;
  reference_period_id: string | null;
}

interface PayslipRow {
  id: string;
  period_id: string;
  branch_id: string;
  user_id: string;
  contract_id: string | null;
  pay_type: PayType;
  worked_minutes: number;
  ot_weekday_minutes: number;
  ot_weekend_minutes: number;
  ot_holiday_minutes: number;
  night_minutes: number;
  gross_vnd: number;
  insurance_employee_vnd: number;
  insurance_employer_vnd: number;
  taxable_income_vnd: number;
  pit_vnd: number;
  advances_vnd: number;
  deductions_vnd: number;
  net_vnd: number;
  warnings: PayrollWarning[];
  calculation_meta: { rounding_rule?: string };
}

interface PayslipLineRow {
  id: string;
  payslip_id: string;
  kind: PayslipLineKind;
  code: string;
  label: string;
  amount_vnd: number;
  source: string;
  sort_order: number;
}

function isWeekendDate(isoDate: string): boolean {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return false;
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0; // Sunday as weekly rest day by default
}

export function createSupabasePayrollService(
  supabaseUrl: string,
  serviceRoleKey: string,
  clientOverride?: SupabaseClient,
): PayrollService {
  const supabase =
    clientOverride ??
    createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

  async function writeAudit(entry: AuditRecordInput): Promise<void> {
    const { error } = await supabase.from('audit_log').insert(entry);
    if (error) {
      throw new Error(`Audit log write failed: ${error.message}`);
    }
  }

  async function loadLegalParamsForDate(effectiveDate: string): Promise<PayrollLegalParams> {
    const requiredKeys = [
      'min_wage_monthly',
      'min_wage_hourly',
      'bhxh_rates',
      'pit_rules',
      'overtime_rules',
    ] as const;

    const { data, error } = await supabase
      .from('legal_params')
      .select('key, value, effective_from, needs_verification')
      .in('key', [...requiredKeys])
      .lte('effective_from', effectiveDate)
      .order('effective_from', { ascending: false });

    if (error) {
      throw new Error(`Failed to load legal_params: ${error.message}`);
    }

    const latestByKey = new Map<string, LegalParamRow>();
    for (const row of (data ?? []) as LegalParamRow[]) {
      if (!latestByKey.has(row.key)) {
        latestByKey.set(row.key, row);
      }
    }

    for (const key of requiredKeys) {
      const row = latestByKey.get(key);
      if (!row || Object.keys(row.value ?? {}).length === 0) {
        throw new PayrollError(
          422,
          'LEGAL_PARAMS_MISSING',
          `Thiếu tham số luật '${key}' hiệu lực đến ngày ${effectiveDate}`,
        );
      }
    }

    const needsVerificationKeys = requiredKeys.filter(
      (k) => latestByKey.get(k)?.needs_verification === true,
    );

    return {
      effective_date: effectiveDate,
      min_wage_monthly: latestByKey.get('min_wage_monthly')!.value as unknown as RegionalWages,
      min_wage_hourly: latestByKey.get('min_wage_hourly')!.value as unknown as RegionalWages,
      bhxh_rates: latestByKey.get('bhxh_rates')!.value as unknown as BhxhRatesParam,
      pit_rules: latestByKey.get('pit_rules')!.value as unknown as PitRulesParam,
      overtime_rules: latestByKey.get('overtime_rules')!.value as unknown as OvertimeRulesParam,
      needs_verification_keys: needsVerificationKeys,
    };
  }

  async function loadBranchMap(): Promise<Map<string, BranchRow>> {
    const { data, error } = await supabase.from('branches').select('id, name, wage_region');
    if (error) throw new Error(`Failed to load branches: ${error.message}`);
    const map = new Map<string, BranchRow>();
    for (const b of (data ?? []) as BranchRow[]) {
      map.set(b.id, b);
    }
    return map;
  }

  async function loadProfileMap(userIds: string[]): Promise<Map<string, ProfileRow>> {
    if (userIds.length === 0) return new Map();
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, branch_id, role, is_active')
      .in('id', [...new Set(userIds)]);
    if (error) throw new Error(`Failed to load profiles: ${error.message}`);
    const map = new Map<string, ProfileRow>();
    for (const p of (data ?? []) as ProfileRow[]) {
      map.set(p.id, p);
    }
    return map;
  }

  function mapPeriodSummary(row: PeriodRow, branchMap: Map<string, BranchRow>): PayrollPeriodSummary {
    const branch = branchMap.get(row.branch_id);
    const snap = (row.legal_snapshot ?? {}) as Record<string, unknown>;
    const legalParamsUnverified =
      typeof snap.legal_params_unverified === 'number'
        ? snap.legal_params_unverified
        : Array.isArray(snap.needs_verification_keys)
          ? snap.needs_verification_keys.length
          : 0;
    return {
      id: row.id,
      branch_id: row.branch_id,
      branch_name: branch?.name ?? 'Chi nhánh',
      wage_region: ((branch?.wage_region ?? 1) as WageRegion),
      period_code: row.period_code,
      period_start: row.period_start,
      period_end: row.period_end,
      status: row.status,
      reviewed_by: row.reviewed_by,
      reviewed_at: row.reviewed_at,
      review_note: row.review_note,
      approved_by: row.approved_by,
      approved_at: row.approved_at,
      approval_note: row.approval_note,
      locked_by: row.locked_by,
      locked_at: row.locked_at,
      legal_params_unverified: legalParamsUnverified,
      created_at: row.created_at,
    };
  }

  async function loadPeriodOrThrow(periodId: string): Promise<{
    row: PeriodRow;
    summary: PayrollPeriodSummary;
  }> {
    const { data, error } = await supabase
      .from('payroll_periods')
      .select('*')
      .eq('id', periodId)
      .maybeSingle();

    if (error) throw new Error(`Failed to load payroll period: ${error.message}`);
    if (!data) {
      throw new PayrollError(404, 'NOT_FOUND', 'Không tìm thấy kỳ lương');
    }
    const row = data as PeriodRow;
    const branchMap = await loadBranchMap();
    return { row, summary: mapPeriodSummary(row, branchMap) };
  }

  async function hydratePayslips(rows: PayslipRow[]): Promise<PayslipDetail[]> {
    if (rows.length === 0) return [];
    const periodIds = [...new Set(rows.map((r) => r.period_id))];
    const userIds = [...new Set(rows.map((r) => r.user_id))];
    const payslipIds = rows.map((r) => r.id);

    const [branchMap, profileMap, periodsRes, linesRes] = await Promise.all([
      loadBranchMap(),
      loadProfileMap(userIds),
      supabase.from('payroll_periods').select('*').in('id', periodIds),
      supabase
        .from('payslip_lines')
        .select('id, payslip_id, kind, code, label, amount_vnd, source, sort_order')
        .in('payslip_id', payslipIds)
        .order('sort_order', { ascending: true }),
    ]);

    if (periodsRes.error) throw new Error(`Failed to load periods: ${periodsRes.error.message}`);
    if (linesRes.error) throw new Error(`Failed to load payslip lines: ${linesRes.error.message}`);

    const periodMap = new Map<string, PeriodRow>();
    for (const p of (periodsRes.data ?? []) as PeriodRow[]) {
      periodMap.set(p.id, p);
    }

    const linesByPayslip = new Map<string, PayslipLineItem[]>();
    for (const l of (linesRes.data ?? []) as PayslipLineRow[]) {
      const list = linesByPayslip.get(l.payslip_id) ?? [];
      list.push({
        id: l.id,
        kind: l.kind,
        code: l.code,
        label: l.label,
        amount_vnd: Number(l.amount_vnd),
        source: l.source,
        sort_order: l.sort_order,
      });
      linesByPayslip.set(l.payslip_id, list);
    }

    return rows.map((row) => {
      const period = periodMap.get(row.period_id);
      const branch = branchMap.get(row.branch_id);
      const profile = profileMap.get(row.user_id);
      return {
        id: row.id,
        period_id: row.period_id,
        period_code: period?.period_code ?? '',
        period_start: period?.period_start ?? '',
        period_end: period?.period_end ?? '',
        period_status: period?.status ?? 'draft',
        branch_id: row.branch_id,
        branch_name: branch?.name ?? 'Chi nhánh',
        user_id: row.user_id,
        employee_name: profile?.full_name ?? 'Nhân viên',
        contract_id: row.contract_id,
        pay_type: row.pay_type,
        worked_minutes: row.worked_minutes,
        ot_weekday_minutes: row.ot_weekday_minutes,
        ot_weekend_minutes: row.ot_weekend_minutes,
        ot_holiday_minutes: row.ot_holiday_minutes,
        night_minutes: row.night_minutes,
        gross_vnd: Number(row.gross_vnd),
        insurance_employee_vnd: Number(row.insurance_employee_vnd),
        insurance_employer_vnd: Number(row.insurance_employer_vnd),
        taxable_income_vnd: Number(row.taxable_income_vnd),
        pit_vnd: Number(row.pit_vnd),
        advances_vnd: Number(row.advances_vnd),
        deductions_vnd: Number(row.deductions_vnd),
        net_vnd: Number(row.net_vnd),
        warnings: Array.isArray(row.warnings) ? row.warnings : [],
        rounding_rule: row.calculation_meta?.rounding_rule ?? ROUNDING_RULE,
        lines: linesByPayslip.get(row.id) ?? [],
      };
    });
  }

  return {
    async listBranches(): Promise<BranchWageSummary[]> {
      const map = await loadBranchMap();
      return [...map.values()].map((b) => ({
        id: b.id,
        name: b.name,
        wage_region: b.wage_region as WageRegion,
      }));
    },

    async listContracts(_actor: AuthActor, branchId?: string): Promise<EmploymentContractItem[]> {
      let query = supabase
        .from('employment_contracts')
        .select('*')
        .order('effective_from', { ascending: false });
      if (branchId) {
        query = query.eq('branch_id', branchId);
      }
      const { data, error } = await query;
      if (error) throw new Error(`Failed to list contracts: ${error.message}`);
      const rows = (data ?? []) as ContractRow[];
      const profileMap = await loadProfileMap(rows.map((r) => r.user_id));

      return rows.map((row) => ({
        id: row.id,
        user_id: row.user_id,
        employee_name: profileMap.get(row.user_id)?.full_name ?? 'Nhân viên',
        branch_id: row.branch_id,
        pay_type: row.pay_type,
        base_rate_vnd: Number(row.base_rate_vnd),
        standard_hours_per_month: row.standard_hours_per_month,
        allowance_vnd: Number(row.allowance_vnd),
        non_taxable_allowance_vnd: Number(row.non_taxable_allowance_vnd),
        insurance_base_vnd: row.insurance_base_vnd === null ? null : Number(row.insurance_base_vnd),
        has_mandatory_insurance: row.has_mandatory_insurance,
        dependents_count: row.dependents_count,
        effective_from: row.effective_from,
        effective_to: row.effective_to,
        below_min_wage_warning: row.below_min_wage_warning,
        note: row.note,
        created_at: row.created_at,
      }));
    },

    async createContract(
      actor: AuthActor,
      input: CreateContractInput,
    ): Promise<EmploymentContractItem> {
      const branchMap = await loadBranchMap();
      const branch = branchMap.get(input.branch_id);
      if (!branch) {
        throw new PayrollError(404, 'NOT_FOUND', 'Không tìm thấy chi nhánh');
      }

      const legal = await loadLegalParamsForDate(input.effective_from);
      const warning = checkContractBelowMinWage(
        input.pay_type,
        input.base_rate_vnd,
        branch.wage_region as WageRegion,
        legal,
      );

      const { data, error } = await supabase
        .from('employment_contracts')
        .insert({
          user_id: input.user_id,
          branch_id: input.branch_id,
          pay_type: input.pay_type,
          base_rate_vnd: input.base_rate_vnd,
          standard_hours_per_month: input.standard_hours_per_month ?? 208,
          allowance_vnd: input.allowance_vnd ?? 0,
          non_taxable_allowance_vnd: input.non_taxable_allowance_vnd ?? 0,
          insurance_base_vnd: input.insurance_base_vnd ?? null,
          has_mandatory_insurance: input.has_mandatory_insurance ?? true,
          dependents_count: input.dependents_count ?? 0,
          effective_from: input.effective_from,
          effective_to: input.effective_to ?? null,
          below_min_wage_warning: warning !== null,
          note: input.note ?? null,
          created_by: actor.id,
        })
        .select('*')
        .single();

      if (error) {
        if (error.message.includes('employment_contracts_no_overlap')) {
          throw new PayrollError(
            409,
            'CONTRACT_OVERLAP',
            'Nhân viên đã có hợp đồng trùng khoảng ngày hiệu lực',
          );
        }
        throw new Error(`Failed to create contract: ${error.message}`);
      }

      const row = data as ContractRow;
      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'CONTRACT_CREATE',
        entity: 'employment_contracts',
        entity_id: row.id,
        old_data: null,
        new_data: {
          user_id: row.user_id,
          branch_id: row.branch_id,
          pay_type: row.pay_type,
          effective_from: row.effective_from,
          below_min_wage_warning: row.below_min_wage_warning,
        },
      });

      return {
        id: row.id,
        user_id: row.user_id,
        branch_id: row.branch_id,
        pay_type: row.pay_type,
        base_rate_vnd: Number(row.base_rate_vnd),
        standard_hours_per_month: row.standard_hours_per_month,
        allowance_vnd: Number(row.allowance_vnd),
        non_taxable_allowance_vnd: Number(row.non_taxable_allowance_vnd),
        insurance_base_vnd: row.insurance_base_vnd === null ? null : Number(row.insurance_base_vnd),
        has_mandatory_insurance: row.has_mandatory_insurance,
        dependents_count: row.dependents_count,
        effective_from: row.effective_from,
        effective_to: row.effective_to,
        below_min_wage_warning: row.below_min_wage_warning,
        warning,
        note: row.note,
        created_at: row.created_at,
      };
    },

    async listPeriods(actor: AuthActor, branchId?: string): Promise<PayrollPeriodSummary[]> {
      const branchMap = await loadBranchMap();
      let query = supabase
        .from('payroll_periods')
        .select('*')
        .order('period_start', { ascending: false });

      if (actor.role === 'admin') {
        if (branchId) query = query.eq('branch_id', branchId);
      } else if (actor.role === 'manager') {
        if (!actor.branchId) return [];
        query = query.eq('branch_id', actor.branchId);
      } else {
        if (!actor.branchId) return [];
        query = query.eq('branch_id', actor.branchId).eq('status', 'locked');
      }

      const { data, error } = await query;
      if (error) throw new Error(`Failed to list payroll periods: ${error.message}`);
      return ((data ?? []) as PeriodRow[]).map((r) => mapPeriodSummary(r, branchMap));
    },

    async createPeriod(actor: AuthActor, input: CreatePeriodInput): Promise<PayrollPeriodSummary> {
      const { data, error } = await supabase
        .from('payroll_periods')
        .insert({
          branch_id: input.branch_id,
          period_code: input.period_code,
          period_start: input.period_start,
          period_end: input.period_end,
          status: 'draft',
          created_by: actor.id,
        })
        .select('*')
        .single();

      if (error) {
        if (error.message.includes('duplicate key') || error.code === '23505') {
          throw new PayrollError(409, 'PERIOD_EXISTS', 'Kỳ lương đã tồn tại cho chi nhánh này');
        }
        throw new Error(`Failed to create payroll period: ${error.message}`);
      }

      const row = data as PeriodRow;
      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'PAYROLL_PERIOD_CREATE',
        entity: 'payroll_periods',
        entity_id: row.id,
        old_data: null,
        new_data: {
          branch_id: row.branch_id,
          period_code: row.period_code,
          status: row.status,
        },
      });

      const branchMap = await loadBranchMap();
      return mapPeriodSummary(row, branchMap);
    },

    async getPeriodHours(
      actor: AuthActor,
      periodId: string,
    ): Promise<{ period: PayrollPeriodSummary; rows: PeriodHoursRow[] }> {
      const { row: periodRow, summary } = await loadPeriodOrThrow(periodId);
      if (actor.role === 'manager' && actor.branchId !== periodRow.branch_id) {
        throw new PayrollError(403, 'FORBIDDEN', 'Manager chỉ rà giờ công chi nhánh của mình');
      }

      const { data, error } = await supabase
        .from('attendance_days')
        .select('user_id, work_date, worked_minutes, ot_minutes, night_minutes, missing_punch_out')
        .eq('branch_id', periodRow.branch_id)
        .gte('work_date', periodRow.period_start)
        .lte('work_date', periodRow.period_end);

      if (error) throw new Error(`Failed to load attendance_days: ${error.message}`);
      const days = (data ?? []) as AttendanceDayRow[];
      const profileMap = await loadProfileMap(days.map((d) => d.user_id));

      const agg = new Map<string, PeriodHoursRow>();
      for (const day of days) {
        const current = agg.get(day.user_id) ?? {
          user_id: day.user_id,
          employee_name: profileMap.get(day.user_id)?.full_name ?? 'Nhân viên',
          days_count: 0,
          worked_minutes: 0,
          ot_weekday_minutes: 0,
          ot_weekend_minutes: 0,
          ot_holiday_minutes: 0,
          night_minutes: 0,
          missing_punch_out_days: 0,
        };
        current.days_count += 1;
        current.worked_minutes += day.worked_minutes;
        if (isWeekendDate(day.work_date)) {
          current.ot_weekend_minutes += day.ot_minutes;
        } else {
          current.ot_weekday_minutes += day.ot_minutes;
        }
        current.night_minutes += day.night_minutes;
        if (day.missing_punch_out) {
          current.missing_punch_out_days += 1;
        }
        agg.set(day.user_id, current);
      }

      return { period: summary, rows: [...agg.values()] };
    },

    async reviewPeriod(
      actor: AuthActor,
      periodId: string,
      note?: string,
    ): Promise<PayrollPeriodSummary> {
      const { row } = await loadPeriodOrThrow(periodId);
      if (actor.role === 'manager' && actor.branchId !== row.branch_id) {
        throw new PayrollError(403, 'FORBIDDEN', 'Manager chỉ rà giờ công chi nhánh của mình');
      }
      if (row.status === 'locked') {
        throw new PayrollError(409, 'PERIOD_LOCKED', 'Kỳ lương đã khóa không thể sửa');
      }
      if (row.status !== 'draft') {
        throw new PayrollError(
          409,
          'INVALID_TRANSITION',
          'Chỉ kỳ lương trạng thái draft mới được xác nhận rà giờ công',
        );
      }

      const { data, error } = await supabase
        .from('payroll_periods')
        .update({
          status: 'reviewed',
          reviewed_by: actor.id,
          reviewed_at: new Date().toISOString(),
          review_note: note ?? null,
        })
        .eq('id', periodId)
        .select('*')
        .single();

      if (error) throw new Error(`Failed to review payroll period: ${error.message}`);
      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'PAYROLL_PERIOD_REVIEW',
        entity: 'payroll_periods',
        entity_id: periodId,
        old_data: { status: row.status },
        new_data: { status: 'reviewed', review_note: note ?? null },
      });

      const branchMap = await loadBranchMap();
      return mapPeriodSummary(data as PeriodRow, branchMap);
    },

    async addAdvance(
      actor: AuthActor,
      periodId: string,
      input: AddAdvanceInput,
    ): Promise<{ id: string }> {
      const { row } = await loadPeriodOrThrow(periodId);
      if (row.status === 'locked') {
        throw new PayrollError(409, 'PERIOD_LOCKED', 'Kỳ lương đã khóa không thể thêm ứng lương');
      }

      const { data, error } = await supabase
        .from('advances')
        .insert({
          period_id: periodId,
          branch_id: row.branch_id,
          user_id: input.user_id,
          amount_vnd: input.amount_vnd,
          reason: input.reason,
          created_by: actor.id,
        })
        .select('id')
        .single();

      if (error) {
        if (error.message.includes('payroll period locked')) {
          throw new PayrollError(409, 'PERIOD_LOCKED', 'Kỳ lương đã khóa');
        }
        throw new Error(`Failed to add advance: ${error.message}`);
      }
      return { id: (data as { id: string }).id };
    },

    async addDeduction(
      actor: AuthActor,
      periodId: string,
      input: AddDeductionInput,
    ): Promise<{ id: string }> {
      const { row } = await loadPeriodOrThrow(periodId);
      if (row.status === 'locked') {
        throw new PayrollError(409, 'PERIOD_LOCKED', 'Kỳ lương đã khóa không thể thêm khoản điều chỉnh');
      }

      const { data, error } = await supabase
        .from('deductions')
        .insert({
          period_id: periodId,
          branch_id: row.branch_id,
          user_id: input.user_id,
          kind: input.kind,
          amount_vnd: input.amount_vnd,
          reason: input.reason,
          reference_period_id: input.reference_period_id ?? null,
          created_by: actor.id,
        })
        .select('id')
        .single();

      if (error) {
        if (error.message.includes('payroll period locked')) {
          throw new PayrollError(409, 'PERIOD_LOCKED', 'Kỳ lương đã khóa');
        }
        throw new Error(`Failed to add deduction: ${error.message}`);
      }
      return { id: (data as { id: string }).id };
    },

    async calculatePeriod(
      actor: AuthActor,
      periodId: string,
    ): Promise<{ period: PayrollPeriodSummary; payslips: PayslipDetail[] }> {
      const { row: periodRow, summary } = await loadPeriodOrThrow(periodId);
      if (periodRow.status === 'locked') {
        throw new PayrollError(409, 'PERIOD_LOCKED', 'Kỳ lương đã khóa không thể tính lại');
      }

      const legal = await loadLegalParamsForDate(periodRow.period_end);

      const [contractsRes, attendanceRes, advancesRes, deductionsRes] = await Promise.all([
        supabase
          .from('employment_contracts')
          .select('*')
          .eq('branch_id', periodRow.branch_id)
          .lte('effective_from', periodRow.period_end)
          .order('effective_from', { ascending: false }),
        supabase
          .from('attendance_days')
          .select('user_id, work_date, worked_minutes, ot_minutes, night_minutes, missing_punch_out')
          .eq('branch_id', periodRow.branch_id)
          .gte('work_date', periodRow.period_start)
          .lte('work_date', periodRow.period_end),
        supabase
          .from('advances')
          .select('id, user_id, amount_vnd, reason')
          .eq('period_id', periodId),
        supabase
          .from('deductions')
          .select('id, user_id, kind, amount_vnd, reason, reference_period_id')
          .eq('period_id', periodId),
      ]);

      if (contractsRes.error) throw new Error(contractsRes.error.message);
      if (attendanceRes.error) throw new Error(attendanceRes.error.message);
      if (advancesRes.error) throw new Error(advancesRes.error.message);
      if (deductionsRes.error) throw new Error(deductionsRes.error.message);

      // Select active contract covering the period (latest effective_from <= period_end and effective_to is null or >= period_start)
      const activeContractByUser = new Map<string, ContractRow>();
      for (const c of (contractsRes.data ?? []) as ContractRow[]) {
        if (c.effective_to && c.effective_to < periodRow.period_start) continue;
        if (!activeContractByUser.has(c.user_id)) {
          activeContractByUser.set(c.user_id, c);
        }
      }

      const attendanceByUser = new Map<
        string,
        {
          worked_minutes: number;
          ot_weekday_minutes: number;
          ot_weekend_minutes: number;
          ot_holiday_minutes: number;
          night_minutes: number;
        }
      >();
      for (const d of (attendanceRes.data ?? []) as AttendanceDayRow[]) {
        const cur = attendanceByUser.get(d.user_id) ?? {
          worked_minutes: 0,
          ot_weekday_minutes: 0,
          ot_weekend_minutes: 0,
          ot_holiday_minutes: 0,
          night_minutes: 0,
        };
        cur.worked_minutes += d.worked_minutes;
        if (isWeekendDate(d.work_date)) {
          cur.ot_weekend_minutes += d.ot_minutes;
        } else {
          cur.ot_weekday_minutes += d.ot_minutes;
        }
        cur.night_minutes += d.night_minutes;
        attendanceByUser.set(d.user_id, cur);
      }

      const advancesByUser = new Map<string, AdvanceRow[]>();
      for (const adv of (advancesRes.data ?? []) as AdvanceRow[]) {
        const list = advancesByUser.get(adv.user_id) ?? [];
        list.push(adv);
        advancesByUser.set(adv.user_id, list);
      }

      const deductionsByUser = new Map<string, DeductionRow[]>();
      for (const ded of (deductionsRes.data ?? []) as DeductionRow[]) {
        const list = deductionsByUser.get(ded.user_id) ?? [];
        list.push(ded);
        deductionsByUser.set(ded.user_id, list);
      }

      const payslipsPayload: Array<Record<string, unknown>> = [];

      for (const [userId, contract] of activeContractByUser.entries()) {
        const att = attendanceByUser.get(userId) ?? {
          worked_minutes: 0,
          ot_weekday_minutes: 0,
          ot_weekend_minutes: 0,
          ot_holiday_minutes: 0,
          night_minutes: 0,
        };
        const userAdvances = advancesByUser.get(userId) ?? [];
        const userDeductions = deductionsByUser.get(userId) ?? [];

        const calc = calculatePayslip(
          {
            wage_region: summary.wage_region,
            contract: {
              pay_type: contract.pay_type,
              base_rate_vnd: Number(contract.base_rate_vnd),
              standard_hours_per_month: contract.standard_hours_per_month,
              allowance_vnd: Number(contract.allowance_vnd),
              non_taxable_allowance_vnd: Number(contract.non_taxable_allowance_vnd),
              insurance_base_vnd:
                contract.insurance_base_vnd === null ? null : Number(contract.insurance_base_vnd),
              has_mandatory_insurance: contract.has_mandatory_insurance,
              dependents_count: contract.dependents_count,
            },
            attendance: att,
            bonuses: userDeductions
              .filter((d) => d.kind === 'bonus')
              .map((d) => ({
                label: d.reason,
                amount_vnd: Number(d.amount_vnd),
                source: `deduction:${d.id}`,
              })),
            advances: userAdvances.map((a) => ({
              label: a.reason,
              amount_vnd: Number(a.amount_vnd),
              source: `advance:${a.id}`,
            })),
            deductions: userDeductions
              .filter((d) => d.kind === 'deduction')
              .map((d) => ({
                label: d.reason,
                amount_vnd: Number(d.amount_vnd),
                source: `deduction:${d.id}`,
              })),
            prior_adjustments: userDeductions
              .filter((d) => d.kind === 'prior_adjustment')
              .map((d) => ({
                label: d.reason,
                amount_vnd: Number(d.amount_vnd),
                source: `prior_period_adjustment:${d.reference_period_id ?? d.id}`,
              })),
          },
          legal,
        );

        payslipsPayload.push({
          user_id: userId,
          contract_id: contract.id,
          pay_type: contract.pay_type,
          worked_minutes: att.worked_minutes,
          ot_weekday_minutes: att.ot_weekday_minutes,
          ot_weekend_minutes: att.ot_weekend_minutes,
          ot_holiday_minutes: att.ot_holiday_minutes,
          night_minutes: att.night_minutes,
          gross_vnd: calc.gross_vnd,
          insurance_employee_vnd: calc.insurance_employee_vnd,
          insurance_employer_vnd: calc.insurance_employer_vnd,
          taxable_income_vnd: calc.taxable_income_vnd,
          pit_vnd: calc.pit_vnd,
          advances_vnd: calc.advances_vnd,
          deductions_vnd: calc.deductions_vnd,
          net_vnd: calc.net_vnd,
          warnings: calc.warnings,
          calculation_meta: {
            rounding_rule: calc.rounding_rule,
            hourly_rate_vnd: calc.hourly_rate_vnd,
            effective_date: legal.effective_date,
          },
          lines: calc.lines.map((line) => ({
            kind: line.kind,
            code: line.code,
            label: line.label,
            amount_vnd: line.amount_vnd,
            source: line.source,
            sort_order: line.sort_order,
          })),
        });
      }

      if (payslipsPayload.length === 0) {
        throw new PayrollError(
          400,
          'NO_ACTIVE_CONTRACTS',
          'Không có nhân viên nào có hợp đồng hiệu lực trong kỳ lương này',
        );
      }

      const legalSnapshot = {
        ...legal,
        legal_params_unverified: legal.needs_verification_keys.length,
      };

      const { data: rpcSaved, error: rpcError } = await supabase.rpc('save_payroll_calculation', {
        p_period_id: periodId,
        p_legal_snapshot: legalSnapshot,
        p_payslips: payslipsPayload,
      });

      if (rpcError) {
        if (
          rpcError.message.includes('payroll period locked') ||
          rpcError.message.includes('payroll period finalized')
        ) {
          throw new PayrollError(409, 'PERIOD_LOCKED', 'Kỳ lương đã duyệt hoặc khóa');
        }
        throw new Error(`Failed to save payroll calculation: ${rpcError.message}`);
      }

      const savedPayslipRows = (rpcSaved ?? []) as PayslipRow[];

      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'PAYROLL_PERIOD_CALCULATE',
        entity: 'payroll_periods',
        entity_id: periodId,
        old_data: null,
        new_data: {
          payslips_count: savedPayslipRows.length,
          rounding_rule: ROUNDING_RULE,
          legal_params_unverified: legal.needs_verification_keys.length,
          needs_verification_keys: legal.needs_verification_keys,
        },
      });

      return {
        period: {
          ...summary,
          legal_params_unverified: legal.needs_verification_keys.length,
        },
        payslips: await hydratePayslips(savedPayslipRows),
      };
    },

    async approvePeriod(
      actor: AuthActor,
      periodId: string,
      note?: string,
    ): Promise<PayrollPeriodSummary> {
      const { row } = await loadPeriodOrThrow(periodId);
      if (row.status === 'locked') {
        throw new PayrollError(409, 'PERIOD_LOCKED', 'Kỳ lương đã khóa');
      }
      if (row.status !== 'reviewed') {
        throw new PayrollError(
          409,
          'INVALID_TRANSITION',
          'Kỳ lương phải qua bước rà giờ công (reviewed) trước khi duyệt',
        );
      }

      const { data: periodPayslips, error: psErr } = await supabase
        .from('payslips')
        .select('id, warnings')
        .eq('period_id', periodId);

      if (psErr) throw new Error(`Failed to inspect payslips before approve: ${psErr.message}`);

      const staleCount = ((periodPayslips ?? []) as Array<{ warnings: unknown }>).filter((p) => {
        if (!Array.isArray(p.warnings)) return false;
        return p.warnings.some(
          (w) =>
            w === 'stale_payslip_not_deleted_requires_review' ||
            (typeof w === 'object' &&
              w !== null &&
              (w as { code?: unknown }).code === 'stale_payslip_not_deleted_requires_review'),
        );
      }).length;

      if (staleCount > 0) {
        throw new PayrollError(
          409,
          'STALE_PAYSLIPS_REQUIRE_REVIEW',
          `Không thể duyệt kỳ lương: còn ${staleCount} phiếu lương cũ cần rà soát (stale_payslip_not_deleted_requires_review). Vui lòng xử lý các phiếu lương này trước khi duyệt.`,
        );
      }

      const { data, error } = await supabase
        .from('payroll_periods')
        .update({
          status: 'approved',
          approved_by: actor.id,
          approved_at: new Date().toISOString(),
          approval_note: note ?? null,
        })
        .eq('id', periodId)
        .select('*')
        .single();

      if (error) {
        if (error.message.includes('stale_payslip_not_deleted_requires_review')) {
          throw new PayrollError(409, 'STALE_PAYSLIPS_REQUIRE_REVIEW', error.message);
        }
        throw new Error(`Failed to approve payroll period: ${error.message}`);
      }
      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'PAYROLL_PERIOD_APPROVE',
        entity: 'payroll_periods',
        entity_id: periodId,
        old_data: { status: row.status },
        new_data: { status: 'approved', approval_note: note ?? null },
      });

      const branchMap = await loadBranchMap();
      return mapPeriodSummary(data as PeriodRow, branchMap);
    },

    async lockPeriod(actor: AuthActor, periodId: string): Promise<PayrollPeriodSummary> {
      const { row } = await loadPeriodOrThrow(periodId);
      if (row.status === 'locked') {
        throw new PayrollError(409, 'PERIOD_LOCKED', 'Kỳ lương đã khóa từ trước');
      }
      if (row.status !== 'approved') {
        throw new PayrollError(
          409,
          'INVALID_TRANSITION',
          'Kỳ lương phải được Admin duyệt (approved) trước khi khóa',
        );
      }

      const { data, error } = await supabase
        .from('payroll_periods')
        .update({
          status: 'locked',
          locked_by: actor.id,
          locked_at: new Date().toISOString(),
        })
        .eq('id', periodId)
        .select('*')
        .single();

      if (error) throw new Error(`Failed to lock payroll period: ${error.message}`);
      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'PAYROLL_PERIOD_LOCK',
        entity: 'payroll_periods',
        entity_id: periodId,
        old_data: { status: row.status },
        new_data: { status: 'locked' },
      });

      const branchMap = await loadBranchMap();
      return mapPeriodSummary(data as PeriodRow, branchMap);
    },

    async listPeriodPayslips(_actor: AuthActor, periodId: string): Promise<PayslipDetail[]> {
      await loadPeriodOrThrow(periodId);
      const { data, error } = await supabase
        .from('payslips')
        .select('*')
        .eq('period_id', periodId)
        .order('created_at', { ascending: true });
      if (error) throw new Error(`Failed to list payslips: ${error.message}`);
      return hydratePayslips((data ?? []) as PayslipRow[]);
    },

    async listMyPayslips(actor: AuthActor): Promise<PayslipDetail[]> {
      if (actor.role === 'manager') {
        throw new PayrollError(403, 'FORBIDDEN', 'Manager không có quyền xem dữ liệu tiền lương');
      }
      const { data, error } = await supabase
        .from('payslips')
        .select('*')
        .eq('user_id', actor.id)
        .order('created_at', { ascending: false });
      if (error) throw new Error(`Failed to list personal payslips: ${error.message}`);
      const hydrated = await hydratePayslips((data ?? []) as PayslipRow[]);
      return hydrated.filter((slip) => slip.period_status === 'locked');
    },

    async getPayslipDetail(actor: AuthActor, payslipId: string): Promise<PayslipDetail> {
      if (actor.role === 'manager') {
        throw new PayrollError(403, 'FORBIDDEN', 'Manager không có quyền xem số tiền lương');
      }

      const { data, error } = await supabase
        .from('payslips')
        .select('*')
        .eq('id', payslipId)
        .maybeSingle();

      if (error) throw new Error(`Failed to load payslip: ${error.message}`);
      if (!data) throw new PayrollError(404, 'NOT_FOUND', 'Không tìm thấy phiếu lương');

      const [detail] = await hydratePayslips([data as PayslipRow]);
      if (!detail) throw new PayrollError(404, 'NOT_FOUND', 'Không tìm thấy phiếu lương');

      if (actor.role !== 'admin') {
        if (detail.user_id !== actor.id || detail.period_status !== 'locked') {
          throw new PayrollError(403, 'FORBIDDEN', 'Không có quyền xem phiếu lương này');
        }
      }

      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'PAYSLIP_VIEW',
        entity: 'payslips',
        entity_id: payslipId,
        old_data: null,
        new_data: {
          period_id: detail.period_id,
          period_code: detail.period_code,
          owner_user_id: detail.user_id,
        },
      });

      return detail;
    },

    async exportPayslipPdf(
      actor: AuthActor,
      payslipId: string,
    ): Promise<{ filename: string; pdf: Buffer }> {
      if (actor.role === 'manager') {
        throw new PayrollError(403, 'FORBIDDEN', 'Manager không có quyền xuất phiếu lương');
      }

      const { data, error } = await supabase
        .from('payslips')
        .select('*')
        .eq('id', payslipId)
        .maybeSingle();

      if (error) throw new Error(`Failed to load payslip for PDF: ${error.message}`);
      if (!data) throw new PayrollError(404, 'NOT_FOUND', 'Không tìm thấy phiếu lương');

      const [detail] = await hydratePayslips([data as PayslipRow]);
      if (!detail) throw new PayrollError(404, 'NOT_FOUND', 'Không tìm thấy phiếu lương');

      if (actor.role !== 'admin') {
        if (detail.user_id !== actor.id || detail.period_status !== 'locked') {
          throw new PayrollError(403, 'FORBIDDEN', 'Không có quyền xuất phiếu lương này');
        }
      }

      const pdf = generatePayslipPdf(detail);

      await writeAudit({
        actor: actor.id,
        actor_role: actor.role,
        source: 'service',
        action: 'PAYSLIP_EXPORT_PDF',
        entity: 'payslips',
        entity_id: payslipId,
        old_data: null,
        new_data: {
          period_id: detail.period_id,
          period_code: detail.period_code,
          owner_user_id: detail.user_id,
          bytes: pdf.length,
        },
      });

      return {
        filename: `payslip-${detail.period_code}.pdf`,
        pdf,
      };
    },
  };
}
