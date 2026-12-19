export type PayrollStatus = 'draft' | 'reviewed' | 'approved' | 'locked';

export interface PayrollPeriod {
  id: string;
  branch_id: string;
  branch_name: string;
  wage_region: number;
  period_code: string;
  period_start: string;
  period_end: string;
  status: PayrollStatus;
  legal_params_unverified?: number;
}

export interface PayslipLine {
  id: string;
  kind: string;
  code: string;
  label: string;
  amount_vnd: number;
  source: string;
  sort_order: number;
}

export interface PayslipWarning {
  code: string;
  message: string;
}

export interface Payslip {
  id: string;
  period_id: string;
  period_code: string;
  period_start: string;
  period_end: string;
  period_status: PayrollStatus;
  branch_name: string;
  employee_name: string;
  pay_type: 'hourly' | 'monthly';
  worked_minutes: number;
  gross_vnd: number;
  insurance_employee_vnd: number;
  pit_vnd: number;
  advances_vnd: number;
  deductions_vnd: number;
  net_vnd: number;
  warnings: PayslipWarning[];
  lines: PayslipLine[];
}

export interface CreatePeriodInput {
  branch_id: string;
  period_code: string;
  period_start: string;
  period_end: string;
}

export interface PayrollClient {
  listMyPayslips(): Promise<Payslip[]>;
  downloadPayslipPdf(payslipId: string, periodCode: string): Promise<void>;
  listPeriods(): Promise<PayrollPeriod[]>;
  createPeriod(input: CreatePeriodInput): Promise<PayrollPeriod>;
  calculatePeriod(periodId: string): Promise<Payslip[]>;
  listPeriodPayslips(periodId: string): Promise<Payslip[]>;
  /** Nhập lại mật khẩu + TOTP để có phiên aal2 với amr.password mới (≤5 phút). */
  reauthenticate(password: string, totpCode: string): Promise<void>;
  approvePeriod(periodId: string): Promise<PayrollPeriod>;
  lockPeriod(periodId: string): Promise<PayrollPeriod>;
}
