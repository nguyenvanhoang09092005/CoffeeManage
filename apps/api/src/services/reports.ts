import { createClient } from '@supabase/supabase-js';
import type { AuthActor } from './admin-users.js';
import type { ExportSheet } from './report-export.js';

export interface ReportFilters {
  from: string;
  to: string;
  branchId: string | null;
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

export interface ReportExportAuditMeta {
  exportedAt: string;
  format: 'csv' | 'xlsx';
  from: string;
  to: string;
  branchId: string | null;
  rowCount: number;
}

export interface ReportRefreshResult {
  refreshedAt: string;
  triggerSource: string;
  durationMs: number;
}

export interface ReportService {
  getDashboardSummary(
    actor: AuthActor,
    accessToken: string,
    filters: ReportFilters,
  ): Promise<ReportDashboardData>;
  refreshReports(actor: AuthActor, accessToken: string, fastOnly?: boolean): Promise<ReportRefreshResult>;
  recordExportAudit(actor: AuthActor, meta: ReportExportAuditMeta): Promise<void>;
}

export class ReportServiceError extends Error {
  readonly statusCode: 400 | 403 | 500;
  readonly code: string;

  constructor(statusCode: 400 | 403 | 500, code: string, message: string) {
    super(message);
    this.name = 'ReportServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function buildReportExportSheets(data: ReportDashboardData): ExportSheet[] {
  return [
    {
      name: 'Doanh thu ngay',
      headers: ['Chi nhánh', 'Ngày', 'Phương thức', 'Số đơn', 'Số giao dịch', 'Doanh thu (VND)'],
      rows: data.revenueDaily.map((r) => [
        r.branch_id,
        r.report_date,
        r.method,
        r.order_count,
        r.payment_count,
        r.revenue_vnd,
      ]),
    },
    {
      name: 'Doanh thu gio',
      headers: ['Giờ (VN)', 'Số đơn', 'Doanh thu (VND)'],
      rows: data.revenueHourly.map((r) => [
        `${String(r.report_hour).padStart(2, '0')}:00`,
        r.order_count,
        r.revenue_vnd,
      ]),
    },
    {
      name: 'Nhom mon',
      headers: ['Nhóm món', 'Số lượng bán', 'Doanh thu (VND)'],
      rows: data.revenueByCategory.map((r) => [r.category_name, r.items_sold, r.revenue_vnd]),
    },
    {
      name: 'Top mon',
      headers: ['Tên món', 'Nhóm món', 'Số lượng bán', 'Doanh thu (VND)'],
      rows: data.topItems.map((r) => [
        r.menu_item_name,
        r.category_name,
        r.qty_sold,
        r.revenue_vnd,
      ]),
    },
    {
      name: 'Gia von bien LN',
      headers: ['Chi nhánh', 'Ngày', 'Doanh thu (VND)', 'Giá vốn (VND)', 'Lợi nhuận gộp (VND)', 'Biên LN (%)'],
      rows: data.cogsMargin.map((r) => [
        r.branch_id,
        r.report_date,
        r.revenue_vnd,
        r.cogs_vnd,
        r.gross_profit_vnd,
        Number((r.gross_margin_bps / 100).toFixed(2)),
      ]),
    },
    {
      name: 'Chi phi nhan cong',
      headers: ['Chi nhánh', 'Kỳ lương', 'Trạng thái', 'Số NV', 'Chi phí NC (VND)', 'Doanh thu (VND)', '% Nhân công'],
      rows: data.laborCost.map((r) => [
        r.branch_id,
        r.period_code,
        r.period_status,
        r.employee_count,
        r.labor_cost_vnd ?? 'Ẩn (Manager)',
        r.revenue_vnd,
        Number((r.labor_cost_bps / 100).toFixed(2)),
      ]),
    },
    {
      name: 'Chenh lech kho',
      headers: ['Chi nhánh', 'Ngày', 'Số phiếu kiểm kê', 'Chênh lệch ròng (VND)', 'Tổng lệch tuyệt đối (VND)', 'Hao hụt (VND)'],
      rows: data.inventoryVariance.map((r) => [
        r.branch_id,
        r.report_date,
        r.stocktake_count,
        r.net_variance_vnd,
        r.abs_variance_vnd,
        r.waste_cost_vnd,
      ]),
    },
    {
      name: 'Chuyen can',
      headers: ['Chi nhánh', 'Ngày', 'Số NV', 'Giờ làm (phút)', 'OT (phút)', 'Ca đêm (phút)', 'Đi muộn (lượt)', 'Về sớm (lượt)', 'Thiếu chấm ra'],
      rows: data.attendanceSummary.map((r) => [
        r.branch_id,
        r.work_date,
        r.staff_count,
        r.total_worked_minutes,
        r.total_ot_minutes,
        r.total_night_minutes,
        r.late_count,
        r.early_leave_count,
        r.missing_punch_out_count,
      ]),
    },
    {
      name: 'Doi chieu',
      headers: ['Chi nhánh', 'Ngày', 'Báo cáo (VND)', 'Payments (VND)', 'Hóa đơn (VND)', 'Lệch Payment (VND)', 'Lệch HĐ (VND)'],
      rows: data.reconciliation.map((r) => [
        r.branch_id,
        r.report_date,
        r.report_revenue_vnd,
        r.payment_total_vnd,
        r.invoice_total_vnd,
        r.payment_diff_vnd,
        r.invoice_diff_vnd,
      ]),
    },
  ];
}

export interface ReportCacheOptions {
  /** Short TTL in ms for materialized-view summary responses (default 15_000ms). 0 disables cache. */
  summaryCacheTtlMs?: number;
  /** Maximum cached filter combinations (default 200). */
  summaryCacheMaxEntries?: number;
}

interface CacheEntry {
  expiresAt: number;
  value: ReportDashboardData;
}

export function createSupabaseReportService(
  supabaseUrl: string,
  serviceRoleKey: string,
  anonKey?: string,
  cacheOptions: ReportCacheOptions = {},
): ReportService {
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const ttlMs = cacheOptions.summaryCacheTtlMs ?? 15_000;
  const maxEntries = cacheOptions.summaryCacheMaxEntries ?? 200;
  const summaryCache = new Map<string, CacheEntry>();
  const inFlight = new Map<string, Promise<ReportDashboardData>>();

  function buildCacheKey(actor: AuthActor, filters: ReportFilters): string {
    return `${actor.role}|${filters.branchId ?? 'all'}|${filters.from}|${filters.to}`;
  }

  function pruneCacheIfNeeded(now: number): void {
    if (summaryCache.size < maxEntries) return;
    for (const [k, entry] of summaryCache.entries()) {
      if (entry.expiresAt <= now) summaryCache.delete(k);
    }
    while (summaryCache.size >= maxEntries) {
      const oldestKey = summaryCache.keys().next().value;
      if (oldestKey === undefined) break;
      summaryCache.delete(oldestKey);
    }
  }

  function createUserScopedClient(accessToken: string) {
    return createClient(supabaseUrl, anonKey || serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    });
  }

  return {
    async getDashboardSummary(actor, accessToken, filters): Promise<ReportDashboardData> {
      const cacheKey = buildCacheKey(actor, filters);
      const now = Date.now();
      if (ttlMs > 0) {
        const hit = summaryCache.get(cacheKey);
        if (hit && hit.expiresAt > now) {
          return hit.value;
        }
        const pending = inFlight.get(cacheKey);
        if (pending) {
          return pending;
        }
      }

      const fetchPromise = (async (): Promise<ReportDashboardData> => {
        const client = createUserScopedClient(accessToken);
        const rpcParams = {
          p_from: filters.from,
          p_to: filters.to,
          p_branch_id: filters.branchId,
        };

        const [
          revDaily,
          revHourly,
          revCat,
          topItems,
          cogsMargin,
          laborCost,
          invVar,
          attSum,
          recon,
          refreshLog,
        ] = await Promise.all([
          client.rpc('report_revenue_daily', rpcParams),
          client.rpc('report_revenue_hourly', rpcParams),
          client.rpc('report_revenue_by_category', rpcParams),
          client.rpc('report_top_items', { ...rpcParams, p_limit: 15 }),
          client.rpc('report_cogs_margin', rpcParams),
          client.rpc('report_labor_cost', rpcParams),
          client.rpc('report_inventory_variance', rpcParams),
          client.rpc('report_attendance_summary', rpcParams),
          client.rpc('report_reconciliation', rpcParams),
          client
            .from('report_refresh_log')
            .select('refreshed_at')
            .order('refreshed_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);

        const firstError =
          revDaily.error ??
          revHourly.error ??
          revCat.error ??
          topItems.error ??
          cogsMargin.error ??
          laborCost.error ??
          invVar.error ??
          attSum.error ??
          recon.error;

        if (firstError) {
          const msg = firstError.message || 'Report query failed';
          if (msg.includes('not allowed')) {
            throw new ReportServiceError(403, 'FORBIDDEN', 'Access denied to requested report scope');
          }
          if (msg.includes('invalid date range')) {
            throw new ReportServiceError(400, 'BAD_REQUEST', 'Invalid report date range');
          }
          throw new ReportServiceError(500, 'REPORT_QUERY_ERROR', 'Failed to load report data');
        }

        const result: ReportDashboardData = {
          filters,
          lastRefreshedAt:
            (refreshLog.data as { refreshed_at?: string } | null)?.refreshed_at ?? null,
          revenueDaily: (revDaily.data ?? []) as RevenueDailyRow[],
          revenueHourly: (revHourly.data ?? []) as RevenueHourlyRow[],
          revenueByCategory: (revCat.data ?? []) as RevenueCategoryRow[],
          topItems: (topItems.data ?? []) as TopItemRow[],
          cogsMargin: (cogsMargin.data ?? []) as CogsMarginRow[],
          laborCost: (laborCost.data ?? []) as LaborCostRow[],
          inventoryVariance: (invVar.data ?? []) as InventoryVarianceRow[],
          attendanceSummary: (attSum.data ?? []) as AttendanceSummaryRow[],
          reconciliation: (recon.data ?? []) as ReconciliationRow[],
        };

        if (ttlMs > 0) {
          const writeNow = Date.now();
          pruneCacheIfNeeded(writeNow);
          summaryCache.set(cacheKey, { expiresAt: writeNow + ttlMs, value: result });
        }

        return result;
      })();

      if (ttlMs > 0) {
        inFlight.set(cacheKey, fetchPromise);
      }

      try {
        return await fetchPromise;
      } finally {
        inFlight.delete(cacheKey);
      }
    },

    async refreshReports(_actor, accessToken, fastOnly = false): Promise<ReportRefreshResult> {
      const client = createUserScopedClient(accessToken);
      const { data, error } = await client.rpc(fastOnly ? 'refresh_report_views_fast' : 'refresh_report_views');
      if (error || !data) {
        const msg = error?.message ?? 'Refresh failed';
        if (msg.includes('not allowed')) {
          throw new ReportServiceError(403, 'FORBIDDEN', 'Access denied');
        }
        throw new ReportServiceError(500, 'REPORT_REFRESH_ERROR', 'Failed to refresh report views');
      }
      // Immediately invalidate cached summaries after materialized views refresh
      summaryCache.clear();
      const row = data as {
        refreshed_at: string;
        trigger_source: string;
        duration_ms: number;
      };
      return {
        refreshedAt: row.refreshed_at,
        triggerSource: row.trigger_source,
        durationMs: row.duration_ms,
      };
    },

    async recordExportAudit(actor, meta): Promise<void> {
      const { error } = await adminClient.from('audit_log').insert({
        actor: actor.id,
        actor_role: actor.role,
        action: 'REPORT_EXPORT',
        entity: 'reports',
        entity_id: meta.branchId ?? 'all',
        old_data: null,
        new_data: {
          exported_at: meta.exportedAt,
          format: meta.format,
          from: meta.from,
          to: meta.to,
          branch_id: meta.branchId,
          row_count: meta.rowCount,
        },
      });
      if (error) {
        throw new ReportServiceError(500, 'AUDIT_ERROR', 'Failed to write export audit log');
      }
    },
  };
}
