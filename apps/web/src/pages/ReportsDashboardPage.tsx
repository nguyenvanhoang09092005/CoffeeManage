import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/auth-context';
import { LightweightBarChart } from '../components/reports/LightweightBarChart';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { formatVnd } from '../features/payroll/payroll-format';
import { useReports } from '../features/reports/reports-context';
import type { BranchOption, ReportDashboardData } from '../features/reports/types';

function defaultDateRange(): { from: string; to: string } {
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  const fromDate = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
  return { from: fromDate.toISOString().slice(0, 10), to };
}

function formatPctFromBps(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}

export default function ReportsDashboardPage() {
  const { state } = useAuth();
  const reportsClient = useReports();
  const profile = state.status === 'authenticated' ? state.profile : null;
  const isAdmin = profile?.role === 'admin';

  const initialRange = useMemo(() => defaultDateRange(), []);
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [data, setData] = useState<ReportDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const effectiveBranchId = isAdmin ? selectedBranchId || null : (profile?.branchId ?? null);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    void reportsClient.listBranches().then((items) => {
      if (active) setBranches(items);
    });
    return () => {
      active = false;
    };
  }, [isAdmin, reportsClient]);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setMessage(null);
    try {
      const result = await reportsClient.getSummary({
        from,
        to,
        branchId: effectiveBranchId,
      });
      setData(result);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Không tải được dữ liệu báo cáo.');
    } finally {
      setLoading(false);
    }
  }, [effectiveBranchId, from, reportsClient, to]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  async function handleRefresh() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await reportsClient.refreshReports();
      setMessage(`Đã làm mới báo cáo (${res.durationMs} ms).`);
      await loadSummary();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Không làm mới được báo cáo.');
    } finally {
      setBusy(false);
    }
  }

  async function handleExport(format: 'csv' | 'xlsx') {
    setBusy(true);
    setMessage(null);
    try {
      await reportsClient.exportReport({
        format,
        from,
        to,
        branchId: effectiveBranchId,
      });
      setMessage(`Đã xuất tệp ${format.toUpperCase()} thành công.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Xuất tệp thất bại (cần bật MFA aal2).');
    } finally {
      setBusy(false);
    }
  }

  const totals = useMemo(() => {
    if (!data) {
      return {
        revenueVnd: 0,
        cashVnd: 0,
        vietqrVnd: 0,
        cogsVnd: 0,
        grossProfitVnd: 0,
        grossMarginBps: 0,
        absVarianceVnd: 0,
        wasteCostVnd: 0,
        workedHours: 0,
        otHours: 0,
        lateCount: 0,
        missingOutCount: 0,
        reconciledExact: true,
        paymentTotalVnd: 0,
        invoiceTotalVnd: 0,
      };
    }

    const revenueVnd = data.revenueDaily.reduce((s, r) => s + r.revenue_vnd, 0);
    const cashVnd = data.revenueDaily
      .filter((r) => r.method === 'cash')
      .reduce((s, r) => s + r.revenue_vnd, 0);
    const vietqrVnd = data.revenueDaily
      .filter((r) => r.method === 'vietqr')
      .reduce((s, r) => s + r.revenue_vnd, 0);
    const cogsVnd = data.cogsMargin.reduce((s, r) => s + r.cogs_vnd, 0);
    const grossProfitVnd = revenueVnd - cogsVnd;
    const grossMarginBps =
      revenueVnd > 0 ? Math.round((grossProfitVnd * 10000) / revenueVnd) : 0;
    const absVarianceVnd = data.inventoryVariance.reduce((s, r) => s + r.abs_variance_vnd, 0);
    const wasteCostVnd = data.inventoryVariance.reduce((s, r) => s + r.waste_cost_vnd, 0);
    const workedMinutes = data.attendanceSummary.reduce((s, r) => s + r.total_worked_minutes, 0);
    const otMinutes = data.attendanceSummary.reduce((s, r) => s + r.total_ot_minutes, 0);
    const lateCount = data.attendanceSummary.reduce((s, r) => s + r.late_count, 0);
    const missingOutCount = data.attendanceSummary.reduce(
      (s, r) => s + r.missing_punch_out_count,
      0,
    );
    const paymentTotalVnd = data.reconciliation.reduce((s, r) => s + r.payment_total_vnd, 0);
    const invoiceTotalVnd = data.reconciliation.reduce((s, r) => s + r.invoice_total_vnd, 0);
    const reconciledExact =
      data.reconciliation.every((r) => r.payment_diff_vnd === 0 && r.invoice_diff_vnd === 0) &&
      revenueVnd === paymentTotalVnd &&
      revenueVnd === invoiceTotalVnd;

    return {
      revenueVnd,
      cashVnd,
      vietqrVnd,
      cogsVnd,
      grossProfitVnd,
      grossMarginBps,
      absVarianceVnd,
      wasteCostVnd,
      workedHours: Number((workedMinutes / 60).toFixed(1)),
      otHours: Number((otMinutes / 60).toFixed(1)),
      lateCount,
      missingOutCount,
      reconciledExact,
      paymentTotalVnd,
      invoiceTotalVnd,
    };
  }, [data]);

  const hourlyChartData = useMemo(
    () =>
      (data?.revenueHourly ?? []).map((h) => ({
        label: `${String(h.report_hour).padStart(2, '0')}h`,
        value: h.revenue_vnd,
        hint: `${h.order_count} đơn`,
      })),
    [data],
  );

  const categoryChartData = useMemo(
    () =>
      (data?.revenueByCategory ?? []).map((c) => ({
        label: c.category_name,
        value: c.revenue_vnd,
        hint: `${c.items_sold} ly/món`,
      })),
    [data],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground">
            {isAdmin ? 'Báo cáo tổng hợp toàn hệ thống' : 'Báo cáo vận hành chi nhánh'}
          </h1>
          <p className="text-xs text-muted-foreground">
            {data?.lastRefreshedAt
              ? `Cập nhật gần nhất: ${new Date(data.lastRefreshedAt).toLocaleString('vi-VN')}`
              : 'Dữ liệu tổng hợp tự động làm mới khi đóng ca két hoặc bấm Làm mới.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || loading}
            onClick={() => void handleRefresh()}
          >
            Làm mới số liệu
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || loading}
            onClick={() => void handleExport('csv')}
          >
            Xuất CSV
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy || loading}
            onClick={() => void handleExport('xlsx')}
          >
            Xuất XLSX
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="grid gap-3 pt-4 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="report-from">Từ ngày</Label>
            <Input
              id="report-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="report-to">Đến ngày</Label>
            <Input
              id="report-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          {isAdmin ? (
            <div className="space-y-1">
              <Label htmlFor="report-branch">Chi nhánh</Label>
              <select
                id="report-branch"
                aria-label="Chi nhánh"
                className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
              >
                <option value="">Tất cả chi nhánh</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {message ? (
        <p role="status" className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
          {message}
        </p>
      ) : null}

      {loading && !data ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Đang tải báo cáo...</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Tổng doanh thu
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xl font-bold">{formatVnd(totals.revenueVnd)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Tiền mặt: {formatVnd(totals.cashVnd)} · VietQR: {formatVnd(totals.vietqrVnd)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Lợi nhuận gộp & Biên LN
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xl font-bold">{formatVnd(totals.grossProfitVnd)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Giá vốn: {formatVnd(totals.cogsVnd)} · Biên: {formatPctFromBps(totals.grossMarginBps)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Chênh lệch & Hao hụt kho
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xl font-bold">{formatVnd(totals.absVarianceVnd)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Hao hụt/đổ bỏ: {formatVnd(totals.wasteCostVnd)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Đối chiếu sổ gốc
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2">
                  <Badge variant={totals.reconciledExact ? 'default' : 'destructive'}>
                    {totals.reconciledExact ? 'Khớp 100%' : 'Có chênh lệch'}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Payments: {formatVnd(totals.paymentTotalVnd)} · HĐĐT: {formatVnd(totals.invoiceTotalVnd)}
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Doanh thu theo giờ (VN)</CardTitle>
              </CardHeader>
              <CardContent>
                <LightweightBarChart
                  title="Biểu đồ doanh thu theo giờ"
                  data={hourlyChartData}
                  formatValue={formatVnd}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Doanh thu theo nhóm món</CardTitle>
              </CardHeader>
              <CardContent>
                <LightweightBarChart
                  title="Biểu đồ doanh thu theo nhóm món"
                  data={categoryChartData}
                  formatValue={formatVnd}
                />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Top món bán chạy</CardTitle>
              </CardHeader>
              <CardContent>
                {(data?.topItems.length ?? 0) === 0 ? (
                  <p className="text-sm text-muted-foreground">Chưa có món bán ra trong kỳ.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-xs text-muted-foreground">
                          <th className="py-2 pr-2">Món</th>
                          <th className="py-2 pr-2">Nhóm</th>
                          <th className="py-2 pr-2 text-right">SL</th>
                          <th className="py-2 text-right">Doanh thu</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data?.topItems.map((item) => (
                          <tr key={item.menu_item_id} className="border-b last:border-0">
                            <td className="py-2 pr-2 font-medium">{item.menu_item_name}</td>
                            <td className="py-2 pr-2 text-muted-foreground">{item.category_name}</td>
                            <td className="py-2 pr-2 text-right">{item.qty_sold}</td>
                            <td className="py-2 text-right">{formatVnd(item.revenue_vnd)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">% Chi phí nhân công & Chuyên cần</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <p className="mb-1 text-xs font-medium text-muted-foreground">
                    Kỳ lương đã duyệt / khóa
                  </p>
                  {(data?.laborCost.length ?? 0) === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Chưa có kỳ lương đã duyệt trong khoảng ngày này.
                    </p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {data?.laborCost.map((lc) => (
                        <li
                          key={`${lc.branch_id}-${lc.period_code}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2"
                        >
                          <span>
                            Kỳ <strong>{lc.period_code}</strong> ({lc.employee_count} NV)
                          </span>
                          <span className="font-semibold">
                            {formatPctFromBps(lc.labor_cost_bps)}
                            {lc.labor_cost_vnd !== null ? ` (${formatVnd(lc.labor_cost_vnd)})` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-md bg-muted/40 p-3 text-sm">
                  <div>
                    <span className="text-xs text-muted-foreground">Tổng giờ công</span>
                    <p className="font-semibold">{totals.workedHours} giờ</p>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground">Tổng giờ OT</span>
                    <p className="font-semibold">{totals.otHours} giờ</p>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground">Lượt đi muộn</span>
                    <p className="font-semibold">{totals.lateCount}</p>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground">Thiếu chấm ra</span>
                    <p className="font-semibold">{totals.missingOutCount}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
