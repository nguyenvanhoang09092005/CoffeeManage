import { Download, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { usePayroll } from '../features/payroll/payroll-context';
import { formatMinutes, formatVnd } from '../features/payroll/payroll-format';
import type { Payslip } from '../features/payroll/types';

export default function StaffPayslipsPage() {
  const client = usePayroll();
  const [slips, setSlips] = useState<Payslip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPayslips = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await client.listMyPayslips();
      setSlips(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('403') || msg.toLowerCase().includes('forbidden')) {
        setError('Tài khoản hiện tại không có quyền xem mục phiếu lương nhân viên.');
      } else {
        setError('Không tải được phiếu lương. Vui lòng thử lại.');
      }
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void loadPayslips();
  }, [loadPayslips]);

  // Payslips are never streamed over Realtime; safely refresh via authenticated API when returning to tab
  useEffect(() => {
    const handleVisibility = () => {
      if (!document.hidden) {
        void loadPayslips();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [loadPayslips]);

  async function download(slip: Payslip) {
    try {
      await client.downloadPayslipPdf(slip.id, slip.period_code);
    } catch {
      setError('Không tải được file PDF.');
    }
  }

  return (
    <section className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">Phiếu lương của tôi</h1>
      {error ? (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={() => void loadPayslips()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Thử lại
          </Button>
        </div>
      ) : null}
      {loading ? <p className="text-sm text-muted-foreground">Đang tải...</p> : null}
      {!loading && !error && slips.length === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa có phiếu lương nào ở kỳ đã khóa.</p>
      ) : null}
      {!loading &&
        slips.map((slip) => (
        <Card key={slip.id}>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>Kỳ {slip.period_code}</CardTitle>
            <Badge variant="outline">{slip.branch_name}</Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {slip.period_start} → {slip.period_end} · Giờ công: {formatMinutes(slip.worked_minutes)}
            </p>
            <ul className="divide-y divide-border text-sm">
              {slip.lines.map((line) => (
                <li key={line.id} className="flex justify-between gap-2 py-1.5">
                  <span>{line.label}</span>
                  <span className="tabular-nums">{formatVnd(line.amount_vnd)}</span>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t border-border pt-2 font-bold">
              <span>Thực lĩnh</span>
              <span className="tabular-nums">{formatVnd(slip.net_vnd)}</span>
            </div>
            <Button
              variant="outline"
              aria-label={`Tải PDF kỳ ${slip.period_code}`}
              onClick={() => void download(slip)}
            >
              <Download className="h-4 w-4" aria-hidden="true" /> Tải PDF
            </Button>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
