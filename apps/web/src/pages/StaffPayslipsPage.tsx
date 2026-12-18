import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { usePayroll } from '../features/payroll/payroll-context';
import { formatMinutes, formatVnd } from '../features/payroll/payroll-format';
import type { Payslip } from '../features/payroll/types';

export default function StaffPayslipsPage() {
  const client = usePayroll();
  const [slips, setSlips] = useState<Payslip[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    client
      .listMyPayslips()
      .then((data) => alive && setSlips(data))
      .catch(() => alive && setError('Không tải được phiếu lương.'));
    return () => {
      alive = false;
    };
  }, [client]);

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
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {slips === null ? <p className="text-sm text-muted-foreground">Đang tải...</p> : null}
      {slips?.length === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa có phiếu lương nào ở kỳ đã khóa.</p>
      ) : null}
      {slips?.map((slip) => (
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
