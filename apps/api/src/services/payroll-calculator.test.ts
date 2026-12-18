import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  calculatePayslip,
  checkContractBelowMinWage,
  ROUNDING_RULE,
  roundHalfUpVnd,
  type PayrollCalcInput,
  type PayrollLegalParams,
} from './payroll-calculator.js';

interface GoldenFile {
  schema_version: number;
  status: string;
  status_label_vi: string;
  rounding_rule: string;
  legal_snapshots: Record<string, PayrollLegalParams>;
  cases: Array<{
    id: string;
    description: string;
    legal_snapshot: string;
    input: PayrollCalcInput;
    expected: {
      base_pay_vnd: number;
      ot_weekday_vnd: number;
      ot_weekend_vnd: number;
      ot_holiday_vnd: number;
      night_premium_vnd: number;
      gross_vnd: number;
      insurance_employee_vnd: number;
      insurance_employer_vnd: number;
      taxable_income_vnd: number;
      pit_vnd: number;
      advances_vnd: number;
      deductions_vnd: number;
      net_vnd: number;
      warning_codes: string[];
    };
  }>;
}

const goldenPath = resolve(process.cwd(), '../../tests/golden/payroll.json');
const golden = JSON.parse(readFileSync(goldenPath, 'utf8')) as GoldenFile;

describe('payroll-calculator (pure, deterministic, integer VND)', () => {
  it('marks golden file as pending accountant approval and has >= 8 cases', () => {
    expect(golden.status).toBe('pending_accountant_approval');
    expect(golden.status_label_vi).toContain('chờ kế toán duyệt'.replace('c', 'C'));
    expect(golden.rounding_rule).toBe(ROUNDING_RULE);
    expect(golden.cases.length).toBeGreaterThanOrEqual(8);
  });

  it('rounds half-up deterministically with exact integer arithmetic', () => {
    expect(roundHalfUpVnd(1, 2)).toBe(1);
    expect(roundHalfUpVnd(3, 2)).toBe(2);
    expect(roundHalfUpVnd(25005 * 30, 60)).toBe(12503);
    expect(roundHalfUpVnd(49, 100)).toBe(0);
    expect(roundHalfUpVnd(50, 100)).toBe(1);
    expect(roundHalfUpVnd(0, 60)).toBe(0);
  });

  it('flags monthly contract below regional minimum wage', () => {
    const legal = golden.legal_snapshots.vn_2026_h1;
    expect(legal).toBeDefined();
    const warning = checkContractBelowMinWage('monthly', 5000000, 1, legal!);
    expect(warning).not.toBeNull();
    expect(warning?.code).toBe('BELOW_MIN_WAGE');
    expect(warning?.min_wage_vnd).toBe(5310000);

    const ok = checkContractBelowMinWage('monthly', 5310000, 1, legal!);
    expect(ok).toBeNull();
  });

  for (const testCase of golden.cases) {
    it(`golden case: ${testCase.id} — ${testCase.description}`, () => {
      const legal = golden.legal_snapshots[testCase.legal_snapshot];
      expect(legal).toBeDefined();

      const result1 = calculatePayslip(testCase.input, legal!);
      const result2 = calculatePayslip(testCase.input, legal!);

      // Strictly deterministic
      expect(result1).toEqual(result2);

      // Integer VND invariants
      expect(Number.isInteger(result1.gross_vnd)).toBe(true);
      expect(Number.isInteger(result1.insurance_employee_vnd)).toBe(true);
      expect(Number.isInteger(result1.insurance_employer_vnd)).toBe(true);
      expect(Number.isInteger(result1.taxable_income_vnd)).toBe(true);
      expect(Number.isInteger(result1.pit_vnd)).toBe(true);
      expect(Number.isInteger(result1.net_vnd)).toBe(true);

      expect(result1.breakdown.base_pay_vnd).toBe(testCase.expected.base_pay_vnd);
      expect(result1.breakdown.ot_weekday_vnd).toBe(testCase.expected.ot_weekday_vnd);
      expect(result1.breakdown.ot_weekend_vnd).toBe(testCase.expected.ot_weekend_vnd);
      expect(result1.breakdown.ot_holiday_vnd).toBe(testCase.expected.ot_holiday_vnd);
      expect(result1.breakdown.night_premium_vnd).toBe(testCase.expected.night_premium_vnd);
      expect(result1.gross_vnd).toBe(testCase.expected.gross_vnd);
      expect(result1.insurance_employee_vnd).toBe(testCase.expected.insurance_employee_vnd);
      expect(result1.insurance_employer_vnd).toBe(testCase.expected.insurance_employer_vnd);
      expect(result1.taxable_income_vnd).toBe(testCase.expected.taxable_income_vnd);
      expect(result1.pit_vnd).toBe(testCase.expected.pit_vnd);
      expect(result1.advances_vnd).toBe(testCase.expected.advances_vnd);
      expect(result1.deductions_vnd).toBe(testCase.expected.deductions_vnd);
      expect(result1.net_vnd).toBe(testCase.expected.net_vnd);
      expect(result1.warnings.map((w) => w.code)).toEqual(testCase.expected.warning_codes);

      // Sum of payslip lines must equal net_vnd exactly
      const lineSum = result1.lines.reduce((acc, line) => acc + line.amount_vnd, 0);
      expect(lineSum).toBe(result1.net_vnd);
      for (const line of result1.lines) {
        expect(Number.isInteger(line.amount_vnd)).toBe(true);
        expect(line.source.length).toBeGreaterThan(0);
      }
    });
  }
});
