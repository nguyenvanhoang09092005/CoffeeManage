export interface ReportFilters {
  from: string;
  to: string;
  branchId: string | null;
}

export interface BranchOption {
  id: string;
  name: string;
}

export interface RevenueDailyRow {
  branch_id: string;
  report_date: string;
  method: 'cash' | 'vietqr';
  order_count: number;
  payment_count: number;
  revenue_vnd: number;
}

export interface RevenueHourlyRow {
  report_hour: number;
  order_count: number;
  revenue_vnd: number;
}

export interface RevenueCategoryRow {
  category_name: string;
  items_sold: number;
  revenue_vnd: number;
}

export interface TopItemRow {
  menu_item_id: string;
  menu_item_name: string;
  category_name: string;
  qty_sold: number;
  revenue_vnd: number;
}

export interface CogsMarginRow {
  branch_id: string;
  report_date: string;
  revenue_vnd: number;
  cogs_vnd: number;
  gross_profit_vnd: number;
  gross_margin_bps: number;
}

export interface LaborCostRow {
  branch_id: string;
  period_code: string;
  period_start: string;
  period_end: string;
  period_status: string;
  employee_count: number;
  labor_cost_vnd: number | null;
  revenue_vnd: number;
  labor_cost_bps: number;
}

export interface InventoryVarianceRow {
  branch_id: string;
  report_date: string;
  stocktake_count: number;
  net_variance_vnd: number;
  abs_variance_vnd: number;
  waste_cost_vnd: number;
}

export interface AttendanceSummaryRow {
  branch_id: string;
  work_date: string;
  staff_count: number;
  total_worked_minutes: number;
  total_ot_minutes: number;
  total_night_minutes: number;
  late_count: number;
  total_late_minutes: number;
  early_leave_count: number;
  missing_punch_out_count: number;
}

export interface ReconciliationRow {
  branch_id: string;
  report_date: string;
  report_revenue_vnd: number;
  payment_count: number;
  payment_total_vnd: number;
  invoice_count: number;
  invoice_total_vnd: number;
  payment_diff_vnd: number;
  invoice_diff_vnd: number;
}

export interface ReportDashboardData {
  filters: ReportFilters;
  lastRefreshedAt: string | null;
  revenueDaily: RevenueDailyRow[];
  revenueHourly: RevenueHourlyRow[];
  revenueByCategory: RevenueCategoryRow[];
  topItems: TopItemRow[];
  cogsMargin: CogsMarginRow[];
  laborCost: LaborCostRow[];
  inventoryVariance: InventoryVarianceRow[];
  attendanceSummary: AttendanceSummaryRow[];
  reconciliation: ReconciliationRow[];
}

export interface ReportRefreshResult {
  refreshedAt: string;
  triggerSource: string;
  durationMs: number;
}

export interface ExportReportParams extends ReportFilters {
  format: 'csv' | 'xlsx';
}

export type ReportErrorKind =
  | 'network'
  | 'unauthorized'
  | 'forbidden'
  | 'server'
  | 'invalid_data'
  | 'unknown';

export class ReportApiError extends Error {
  readonly kind: ReportErrorKind;
  readonly status?: number;
  readonly code?: string;

  constructor(
    kind: ReportErrorKind,
    message: string,
    options?: { status?: number; code?: string; cause?: unknown },
  ) {
    super(message);
    this.name = 'ReportApiError';
    this.kind = kind;
    this.status = options?.status;
    this.code = options?.code;
    if (options?.cause !== undefined) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

export interface ReportsClient {
  listBranches(): Promise<BranchOption[]>;
  getSummary(filters: ReportFilters): Promise<ReportDashboardData>;
  refreshReports(options?: { fastOnly?: boolean }): Promise<ReportRefreshResult>;
  exportReport(params: ExportReportParams): Promise<void>;
}
