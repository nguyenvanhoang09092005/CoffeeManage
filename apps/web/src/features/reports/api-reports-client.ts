import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  BranchOption,
  ExportReportParams,
  ReportDashboardData,
  ReportFilters,
  ReportRefreshResult,
  ReportsClient,
} from './types';

export function createApiReportsClient(supabase: SupabaseClient, apiUrl: string): ReportsClient {
  const baseUrl = apiUrl.replace(/\/+$/, '');

  async function getAccessToken(): Promise<string> {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token) {
      throw new Error('Phiên đăng nhập đã hết hạn');
    }
    return data.session.access_token;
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
      const res = await fetch(`${baseUrl}/reports/summary?${buildQuery(filters)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? `Lỗi tải báo cáo (${res.status})`);
      }
      return (await res.json()) as ReportDashboardData;
    },

    async refreshReports(): Promise<ReportRefreshResult> {
      const token = await getAccessToken();
      const res = await fetch(`${baseUrl}/reports/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? `Không làm mới được báo cáo (${res.status})`);
      }
      return (await res.json()) as ReportRefreshResult;
    },

    async exportReport(params: ExportReportParams): Promise<void> {
      const token = await getAccessToken();
      const qs = buildQuery(params, { format: params.format });
      const res = await fetch(`${baseUrl}/reports/export?${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? `Không xuất được báo cáo (${res.status})`);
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
