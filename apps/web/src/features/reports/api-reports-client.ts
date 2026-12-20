import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ReportApiError,
  type BranchOption,
  type ExportReportParams,
  type ReportDashboardData,
  type ReportErrorKind,
  type ReportFilters,
  type ReportRefreshResult,
  type ReportsClient,
} from './types';

function mapStatusToErrorKind(status: number): ReportErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status >= 500) return 'server';
  if (status === 400 || status === 422) return 'invalid_data';
  return 'unknown';
}

function isValidDashboardPayload(payload: unknown): payload is ReportDashboardData {
  if (!payload || typeof payload !== 'object') return false;
  const record = payload as Record<string, unknown>;
  return (
    typeof record.filters === 'object' &&
    record.filters !== null &&
    Array.isArray(record.revenueDaily) &&
    Array.isArray(record.revenueHourly) &&
    Array.isArray(record.revenueByCategory) &&
    Array.isArray(record.topItems) &&
    Array.isArray(record.cogsMargin) &&
    Array.isArray(record.laborCost) &&
    Array.isArray(record.inventoryVariance) &&
    Array.isArray(record.attendanceSummary) &&
    Array.isArray(record.reconciliation)
  );
}

export function createApiReportsClient(supabase: SupabaseClient, apiUrl: string): ReportsClient {
  const baseUrl = apiUrl.replace(/\/+$/, '');

  async function getAccessToken(): Promise<string> {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token) {
      throw new ReportApiError(
        'unauthorized',
        'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
        { status: 401, code: 'UNAUTHORIZED' },
      );
    }
    return data.session.access_token;
  }

  async function safeFetch(url: string, init?: RequestInit): Promise<Response> {
    try {
      return await fetch(url, init);
    } catch (err) {
      throw new ReportApiError(
        'network',
        'Không kết nối được máy chủ. Kiểm tra mạng rồi bấm Thử lại.',
        { cause: err },
      );
    }
  }

  async function throwHttpError(res: Response, fallbackLabel: string): Promise<never> {
    const body = (await res.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null;
    const kind = mapStatusToErrorKind(res.status);
    throw new ReportApiError(kind, body?.error?.message ?? `${fallbackLabel} (${res.status})`, {
      status: res.status,
      code: body?.error?.code,
    });
  }

  function buildQuery(filters: ReportFilters, extra?: Record<string, string>): string {
    const params = new URLSearchParams({
      from: filters.from,
      to: filters.to,
      ...(filters.branchId ? { branch_id: filters.branchId } : {}),
      ...extra,
    });
    return params.toString();
  }

  return {
    async listBranches(): Promise<BranchOption[]> {
      const { data, error } = await supabase
        .from('branches')
        .select('id, name')
        .order('name', { ascending: true });
      if (error) return [];
      return (data ?? []) as BranchOption[];
    },

    async getSummary(filters: ReportFilters): Promise<ReportDashboardData> {
      const token = await getAccessToken();
      const res = await safeFetch(`${baseUrl}/reports/summary?${buildQuery(filters)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        await throwHttpError(res, 'Lỗi tải báo cáo');
      }
      let payload: unknown;
      try {
        payload = await res.json();
      } catch (err) {
        throw new ReportApiError(
          'invalid_data',
          'Dữ liệu báo cáo trả về không hợp lệ. Kiểm tra lại bộ lọc hoặc bấm Thử lại.',
          { cause: err },
        );
      }
      if (!isValidDashboardPayload(payload)) {
        throw new ReportApiError(
          'invalid_data',
          'Dữ liệu báo cáo trả về không hợp lệ. Kiểm tra lại bộ lọc hoặc bấm Thử lại.',
        );
      }
      return payload;
    },

    async refreshReports(options): Promise<ReportRefreshResult> {
      const token = await getAccessToken();
      const res = await safeFetch(`${baseUrl}/reports/refresh${options?.fastOnly ? '?fast_only=true' : ''}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        await throwHttpError(res, 'Không làm mới được báo cáo');
      }
      try {
        return (await res.json()) as ReportRefreshResult;
      } catch (err) {
        throw new ReportApiError(
          'invalid_data',
          'Dữ liệu báo cáo trả về không hợp lệ. Kiểm tra lại bộ lọc hoặc bấm Thử lại.',
          { cause: err },
        );
      }
    },

    async exportReport(params: ExportReportParams): Promise<void> {
      const token = await getAccessToken();
      const qs = buildQuery(params, { format: params.format });
      const res = await safeFetch(`${baseUrl}/reports/export?${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        await throwHttpError(res, 'Không xuất được báo cáo');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bao-cao-${params.from}_${params.to}.${params.format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    },
  };
}
