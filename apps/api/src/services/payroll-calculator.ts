export const ROUNDING_RULE = 'HALF_UP_VND' as const;

export type PayType = 'hourly' | 'monthly';
export type WageRegion = 1 | 2 | 3 | 4;
export type PayslipLineKind =
  | 'earning'
  | 'allowance'
  | 'bonus'
  | 'overtime'
  | 'night'
  | 'insurance'
  | 'tax'
  | 'advance'
  | 'deduction'
  | 'adjustment';

export interface RegionalWages {
  region_1: number;
  region_2: number;
  region_3: number;
  region_4: number | null;
}

export interface BhxhRatesParam {
  employee: { bhxh: number; bhyt: number; bhtn: number };
  employer: { bhxh: number; bhyt: number; bhtn: number };
  reference_level_vnd: number;
  bhxh_bhyt_cap_vnd: number;
  bhtn_cap_multiplier_min_wage: number;
}

export interface PitBracket {
  up_to_vnd: number | null;
  rate: number;
}

export interface PitRulesParam {
  personal_deduction_vnd: number;
  dependent_deduction_vnd: number;
  brackets: PitBracket[];
}

export interface OvertimeRulesParam {
  weekday_ot_multiplier: number;
  weekend_ot_multiplier: number;
  holiday_ot_multiplier: number;
  night_premium_rate: number;
  night_ot_extra_rate: number;
}

export interface PayrollLegalParams {
  effective_date: string;
  min_wage_monthly: RegionalWages;
  min_wage_hourly: RegionalWages;
  bhxh_rates: BhxhRatesParam;
  pit_rules: PitRulesParam;
  overtime_rules: OvertimeRulesParam;
  needs_verification_keys: string[];
}

export interface ContractCalcInput {
  pay_type: PayType;
  base_rate_vnd: number;
  standard_hours_per_month: number;
  allowance_vnd: number;
  non_taxable_allowance_vnd: number;
  insurance_base_vnd: number | null;
  has_mandatory_insurance: boolean;
  dependents_count: number;
}

export interface AttendanceCalcInput {
  worked_minutes: number;
  ot_weekday_minutes: number;
  ot_weekend_minutes: number;
  ot_holiday_minutes: number;
  night_minutes: number;
}

export interface AmountLineInput {
  label: string;
  amount_vnd: number;
  source: string;
}

export interface PayrollCalcInput {
  wage_region: WageRegion;
  contract: ContractCalcInput;
  attendance: AttendanceCalcInput;
  bonuses: AmountLineInput[];
  advances: AmountLineInput[];
  deductions: AmountLineInput[];
  prior_adjustments: AmountLineInput[];
}

export interface PayrollWarning {
  code: 'BELOW_MIN_WAGE' | 'LEGAL_PARAMS_NEEDS_VERIFICATION';
  message: string;
  wage_region?: WageRegion;
  contract_rate_vnd?: number;
  min_wage_vnd?: number;
  keys?: string[];
}

export interface PayslipLineCalc {
  kind: PayslipLineKind;
  code: string;
  label: string;
  amount_vnd: number;
  source: string;
  sort_order: number;
}

export interface PayrollCalcResult {
  rounding_rule: typeof ROUNDING_RULE;
  hourly_rate_vnd: number;
  breakdown: {
    base_pay_vnd: number;
    ot_weekday_vnd: number;
    ot_weekend_vnd: number;
    ot_holiday_vnd: number;
    night_premium_vnd: number;
    allowance_vnd: number;
    non_taxable_allowance_vnd: number;
    bonus_vnd: number;
    positive_adjustments_vnd: number;
    bhxh_employee_vnd: number;
    bhyt_employee_vnd: number;
    bhtn_employee_vnd: number;
    bhxh_employer_vnd: number;
    bhyt_employer_vnd: number;
    bhtn_employer_vnd: number;
    exempt_ot_night_vnd: number;
    family_deduction_vnd: number;
  };
  gross_vnd: number;
  insurance_employee_vnd: number;
  insurance_employer_vnd: number;
  taxable_income_vnd: number;
  pit_vnd: number;
  advances_vnd: number;
  deductions_vnd: number;
  net_vnd: number;
  warnings: PayrollWarning[];
  lines: PayslipLineCalc[];
}

/**
 * Deterministic half-up integer rounding in VND using exact BigInt arithmetic:
 * - For numerator / denominator >= 0: floor((2 * numerator + denominator) / (2 * denominator))
 * - Symmetric for negative values.
 * Zero floating-point drift.
 */
export function roundHalfUpVnd(numerator: number, denominator: number): number {
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator)) {
    throw new Error('roundHalfUpVnd requires integer numerator and denominator');
  }
  if (denominator <= 0) {
    throw new Error('roundHalfUpVnd denominator must be positive');
  }
  if (numerator === 0) {
    return 0;
  }

  const sign = numerator < 0 ? -1 : 1;
  const absNum = BigInt(Math.abs(numerator));
  const den = BigInt(denominator);
  const rounded = (absNum * 2n + den) / (2n * den);
  return sign * Number(rounded);
}

function rateToBps(rate: number): number {
  if (!Number.isFinite(rate) || rate < 0) {
    throw new Error(`Invalid rate: ${rate}`);
  }
  return Math.round(rate * 10_000);
}

function getRegionWage(wages: RegionalWages, region: WageRegion): number | null {
  switch (region) {
    case 1:
      return wages.region_1;
    case 2:
      return wages.region_2;
    case 3:
      return wages.region_3;
    case 4:
      return wages.region_4;
  }
}

export function checkContractBelowMinWage(
  payType: PayType,
  baseRateVnd: number,
  wageRegion: WageRegion,
  legal: Pick<PayrollLegalParams, 'min_wage_monthly' | 'min_wage_hourly'>,
): PayrollWarning | null {
  const minWage =
    payType === 'monthly'
      ? getRegionWage(legal.min_wage_monthly, wageRegion)
      : getRegionWage(legal.min_wage_hourly, wageRegion);

  if (minWage === null || baseRateVnd >= minWage) {
    return null;
  }

  return {
    code: 'BELOW_MIN_WAGE',
    message:
      payType === 'monthly'
        ? `Lương hợp đồng (${baseRateVnd.toLocaleString('vi-VN')}đ/tháng) thấp hơn lương tối thiểu vùng ${wageRegion} (${minWage.toLocaleString('vi-VN')}đ/tháng).`
        : `Lương giờ hợp đồng (${baseRateVnd.toLocaleString('vi-VN')}đ/giờ) thấp hơn lương tối thiểu giờ vùng ${wageRegion} (${minWage.toLocaleString('vi-VN')}đ/giờ).`,
    wage_region: wageRegion,
    contract_rate_vnd: baseRateVnd,
    min_wage_vnd: minWage,
  };
}

function calculateProgressivePit(taxableIncomeVnd: number, brackets: PitBracket[]): number {
  if (taxableIncomeVnd <= 0) {
    return 0;
  }

  let totalTax = 0;
  let lowerBound = 0;

  for (const bracket of brackets) {
    if (taxableIncomeVnd <= lowerBound) {
      break;
    }

    const upperBound = bracket.up_to_vnd ?? taxableIncomeVnd;
    const slice = Math.min(taxableIncomeVnd, upperBound) - lowerBound;
    if (slice > 0) {
      totalTax += roundHalfUpVnd(slice * rateToBps(bracket.rate), 10_000);
    }

    if (bracket.up_to_vnd === null) {
      break;
    }
    lowerBound = bracket.up_to_vnd;
  }

  return totalTax;
}

export function calculatePayslip(
  input: PayrollCalcInput,
  legal: PayrollLegalParams,
): PayrollCalcResult {
  const { contract, attendance } = input;
  const warnings: PayrollWarning[] = [];

  const minWageWarning = checkContractBelowMinWage(
    contract.pay_type,
    contract.base_rate_vnd,
    input.wage_region,
    legal,
  );
  if (minWageWarning) {
    warnings.push(minWageWarning);
  }

  if (legal.needs_verification_keys.length > 0) {
    warnings.push({
      code: 'LEGAL_PARAMS_NEEDS_VERIFICATION',
      message: `Tham số luật đang chờ kế toán xác nhận: ${legal.needs_verification_keys.join(', ')}.`,
      keys: [...legal.needs_verification_keys],
    });
  }

  const standardMinutes = contract.standard_hours_per_month * 60;
  const hourlyRateVnd =
    contract.pay_type === 'hourly'
      ? contract.base_rate_vnd
      : roundHalfUpVnd(contract.base_rate_vnd, contract.standard_hours_per_month);

  const basePayVnd =
    contract.pay_type === 'hourly'
      ? roundHalfUpVnd(attendance.worked_minutes * contract.base_rate_vnd, 60)
      : attendance.worked_minutes >= standardMinutes
        ? contract.base_rate_vnd
        : roundHalfUpVnd(contract.base_rate_vnd * attendance.worked_minutes, standardMinutes);

  // Overtime & night shift premiums (BLLĐ 2019 Điều 98)
  const otWeekdayVnd = roundHalfUpVnd(
    attendance.ot_weekday_minutes * hourlyRateVnd * rateToBps(legal.overtime_rules.weekday_ot_multiplier),
    60 * 10_000,
  );
  const otWeekendVnd = roundHalfUpVnd(
    attendance.ot_weekend_minutes * hourlyRateVnd * rateToBps(legal.overtime_rules.weekend_ot_multiplier),
    60 * 10_000,
  );
  const otHolidayVnd = roundHalfUpVnd(
    attendance.ot_holiday_minutes * hourlyRateVnd * rateToBps(legal.overtime_rules.holiday_ot_multiplier),
    60 * 10_000,
  );
  const nightPremiumVnd = roundHalfUpVnd(
    attendance.night_minutes * hourlyRateVnd * rateToBps(legal.overtime_rules.night_premium_rate),
    60 * 10_000,
  );

  // Tax-exempt excess portion of OT & night shift pay
  const otWeekdayBase = roundHalfUpVnd(attendance.ot_weekday_minutes * hourlyRateVnd, 60);
  const otWeekendBase = roundHalfUpVnd(attendance.ot_weekend_minutes * hourlyRateVnd, 60);
  const otHolidayBase = roundHalfUpVnd(attendance.ot_holiday_minutes * hourlyRateVnd, 60);
  const exemptOtNightVnd =
    Math.max(0, otWeekdayVnd - otWeekdayBase) +
    Math.max(0, otWeekendVnd - otWeekendBase) +
    Math.max(0, otHolidayVnd - otHolidayBase) +
    nightPremiumVnd;

  const bonusVnd = input.bonuses.reduce((sum, item) => sum + item.amount_vnd, 0);
  const positiveAdjustments = input.prior_adjustments.filter((item) => item.amount_vnd > 0);
  const negativeAdjustments = input.prior_adjustments.filter((item) => item.amount_vnd < 0);
  const positiveAdjustmentsVnd = positiveAdjustments.reduce((sum, item) => sum + item.amount_vnd, 0);
  const negativeAdjustmentsAbsVnd = negativeAdjustments.reduce(
    (sum, item) => sum + Math.abs(item.amount_vnd),
    0,
  );

  const grossVnd =
    basePayVnd +
    otWeekdayVnd +
    otWeekendVnd +
    otHolidayVnd +
    nightPremiumVnd +
    contract.allowance_vnd +
    contract.non_taxable_allowance_vnd +
    bonusVnd +
    positiveAdjustmentsVnd;

  // Mandatory insurance (BHXH / BHYT / BHTN)
  let bhxhEmp = 0;
  let bhytEmp = 0;
  let bhtnEmp = 0;
  let bhxhEr = 0;
  let bhytEr = 0;
  let bhtnEr = 0;

  if (contract.has_mandatory_insurance) {
    const regionMinMonthly =
      getRegionWage(legal.min_wage_monthly, input.wage_region) ?? legal.min_wage_monthly.region_1;
    const rawInsBase =
      contract.insurance_base_vnd ??
      (contract.pay_type === 'monthly' ? contract.base_rate_vnd : regionMinMonthly);
    const bhxhBhytBase = Math.min(rawInsBase, legal.bhxh_rates.bhxh_bhyt_cap_vnd);
    const bhtnCap = regionMinMonthly * legal.bhxh_rates.bhtn_cap_multiplier_min_wage;
    const bhtnBase = Math.min(rawInsBase, bhtnCap);

    bhxhEmp = roundHalfUpVnd(bhxhBhytBase * rateToBps(legal.bhxh_rates.employee.bhxh), 10_000);
    bhytEmp = roundHalfUpVnd(bhxhBhytBase * rateToBps(legal.bhxh_rates.employee.bhyt), 10_000);
    bhtnEmp = roundHalfUpVnd(bhtnBase * rateToBps(legal.bhxh_rates.employee.bhtn), 10_000);

    bhxhEr = roundHalfUpVnd(bhxhBhytBase * rateToBps(legal.bhxh_rates.employer.bhxh), 10_000);
    bhytEr = roundHalfUpVnd(bhxhBhytBase * rateToBps(legal.bhxh_rates.employer.bhyt), 10_000);
    bhtnEr = roundHalfUpVnd(bhtnBase * rateToBps(legal.bhxh_rates.employer.bhtn), 10_000);
  }

  const insuranceEmployeeVnd = bhxhEmp + bhytEmp + bhtnEmp;
  const insuranceEmployerVnd = bhxhEr + bhytEr + bhtnEr;

  // PIT (Thuế TNCN 2026)
  const assessableGrossVnd = Math.max(
    0,
    grossVnd - contract.non_taxable_allowance_vnd - exemptOtNightVnd,
  );
  const familyDeductionVnd =
    legal.pit_rules.personal_deduction_vnd +
    contract.dependents_count * legal.pit_rules.dependent_deduction_vnd;
  const taxableIncomeVnd = Math.max(
    0,
    assessableGrossVnd - insuranceEmployeeVnd - familyDeductionVnd,
  );
  const pitVnd = calculateProgressivePit(taxableIncomeVnd, legal.pit_rules.brackets);

  // Advances & deductions
  const advancesVnd = input.advances.reduce((sum, item) => sum + item.amount_vnd, 0);
  const regularDeductionsVnd = input.deductions.reduce((sum, item) => sum + item.amount_vnd, 0);
  const deductionsVnd = regularDeductionsVnd + negativeAdjustmentsAbsVnd;

  const netVnd = grossVnd - insuranceEmployeeVnd - pitVnd - advancesVnd - deductionsVnd;

  // Build itemized payslip lines (sum === netVnd)
  const lines: PayslipLineCalc[] = [];
  let sortOrder = 1;
  const pushLine = (
    kind: PayslipLineKind,
    code: string,
    label: string,
    amount_vnd: number,
    source: string,
  ) => {
    if (amount_vnd === 0) return;
    lines.push({ kind, code, label, amount_vnd, source, sort_order: sortOrder++ });
  };

  pushLine(
    'earning',
    'BASE_PAY',
    contract.pay_type === 'monthly' ? 'Lương cơ bản theo tháng' : 'Lương cơ bản theo giờ',
    basePayVnd,
    'contract',
  );
  pushLine('overtime', 'OT_WEEKDAY_150', 'Tăng ca ngày thường (150%)', otWeekdayVnd, 'legal_params:overtime_rules');
  pushLine('overtime', 'OT_WEEKEND_200', 'Tăng ca ngày nghỉ tuần (200%)', otWeekendVnd, 'legal_params:overtime_rules');
  pushLine('overtime', 'OT_HOLIDAY_300', 'Tăng ca ngày lễ/Tết (300%)', otHolidayVnd, 'legal_params:overtime_rules');
  pushLine('night', 'NIGHT_PREMIUM_30', 'Phụ cấp làm ca đêm (+30%)', nightPremiumVnd, 'legal_params:overtime_rules');
  pushLine('allowance', 'ALLOWANCE_TAXABLE', 'Phụ cấp chịu thuế', contract.allowance_vnd, 'contract');
  pushLine(
    'allowance',
    'ALLOWANCE_NON_TAXABLE',
    'Phụ cấp miễn thuế (ăn ca/công tác)',
    contract.non_taxable_allowance_vnd,
    'contract',
  );

  for (let i = 0; i < input.bonuses.length; i++) {
    const b = input.bonuses[i]!;
    pushLine('bonus', `BONUS_${i + 1}`, b.label, b.amount_vnd, b.source);
  }
  for (let i = 0; i < positiveAdjustments.length; i++) {
    const adj = positiveAdjustments[i]!;
    pushLine('adjustment', `ADJ_PLUS_${i + 1}`, adj.label, adj.amount_vnd, adj.source);
  }

  pushLine('insurance', 'BHXH_EMP', 'BHXH người lao động (8%)', -bhxhEmp, 'legal_params:bhxh_rates');
  pushLine('insurance', 'BHYT_EMP', 'BHYT người lao động (1,5%)', -bhytEmp, 'legal_params:bhxh_rates');
  pushLine('insurance', 'BHTN_EMP', 'BHTN người lao động (1%)', -bhtnEmp, 'legal_params:bhxh_rates');
  pushLine('tax', 'PIT', 'Thuế thu nhập cá nhân (TNCN)', -pitVnd, 'legal_params:pit_rules');

  for (let i = 0; i < input.advances.length; i++) {
    const adv = input.advances[i]!;
    pushLine('advance', `ADVANCE_${i + 1}`, adv.label, -adv.amount_vnd, adv.source);
  }
  for (let i = 0; i < input.deductions.length; i++) {
    const ded = input.deductions[i]!;
    pushLine('deduction', `DEDUCTION_${i + 1}`, ded.label, -ded.amount_vnd, ded.source);
  }
  for (let i = 0; i < negativeAdjustments.length; i++) {
    const adj = negativeAdjustments[i]!;
    pushLine('adjustment', `ADJ_MINUS_${i + 1}`, adj.label, adj.amount_vnd, adj.source);
  }

  return {
    rounding_rule: ROUNDING_RULE,
    hourly_rate_vnd: hourlyRateVnd,
    breakdown: {
      base_pay_vnd: basePayVnd,
      ot_weekday_vnd: otWeekdayVnd,
      ot_weekend_vnd: otWeekendVnd,
      ot_holiday_vnd: otHolidayVnd,
      night_premium_vnd: nightPremiumVnd,
      allowance_vnd: contract.allowance_vnd,
      non_taxable_allowance_vnd: contract.non_taxable_allowance_vnd,
      bonus_vnd: bonusVnd,
      positive_adjustments_vnd: positiveAdjustmentsVnd,
      bhxh_employee_vnd: bhxhEmp,
      bhyt_employee_vnd: bhytEmp,
      bhtn_employee_vnd: bhtnEmp,
      bhxh_employer_vnd: bhxhEr,
      bhyt_employer_vnd: bhytEr,
      bhtn_employer_vnd: bhtnEr,
      exempt_ot_night_vnd: exemptOtNightVnd,
      family_deduction_vnd: familyDeductionVnd,
    },
    gross_vnd: grossVnd,
    insurance_employee_vnd: insuranceEmployeeVnd,
    insurance_employer_vnd: insuranceEmployerVnd,
    taxable_income_vnd: taxableIncomeVnd,
    pit_vnd: pitVnd,
    advances_vnd: advancesVnd,
    deductions_vnd: deductionsVnd,
    net_vnd: netVnd,
    warnings,
    lines,
  };
}
