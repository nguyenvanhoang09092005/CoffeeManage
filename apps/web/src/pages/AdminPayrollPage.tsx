import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { useOptionalAdminUsers, type BranchChoice } from '../features/admin-users/api-admin-users-client';
import { usePayroll } from '../features/payroll/payroll-context';
import { useRealtimeTables } from '../realtime/RealtimeProvider';
import { formatVnd, STATUS_LABEL } from '../features/payroll/payroll-format';
import type { PayrollPeriod, Payslip } from '../features/payroll/types';

type PendingAction = { kind: 'approve' | 'lock'; period: PayrollPeriod };

export default function AdminPayrollPage() {
  const client = usePayroll();
  const adminUsers = useOptionalAdminUsers();
  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [branches, setBranches] = useState<BranchChoice[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [newBranchId, setNewBranchId] = useState('');
  const [newPeriodCode, setNewPeriodCode] = useState(() => new Date().toISOString().slice(0, 7));
  const [newStart, setNewStart] = useState(() => `${new Date().toISOString().slice(0, 7)}-01`);
  const [newEnd, setNewEnd] = useState(() => {
    const d = new Date();
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return last.toISOString().slice(0, 10);
  });
  const [slips, setSlips] = useState<{ periodId: string; items: Payslip[] } | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [periodList, branchList] = await Promise.all([
        client.listPeriods(),
        adminUsers ? adminUsers.listBranches().catch(() => []) : Promise.resolve([]),
      ]);
      setPeriods(periodList);
      setBranches(branchList);
      setNewBranchId((prev) => prev || branchList[0]?.id || '');
    } catch {
      setMessage('Không tải được kỳ lương (cần MFA aal2).');
    }
  }, [client, adminUsers]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useRealtimeTables('admin', ['payroll_periods'], () => void reload());

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      setMessage(ok);
      await reload();
    } catch (err) {
      setMessage(`Thao tác thất bại: ${err instanceof Error ? err.message : 'lỗi'}`);
    } finally {
      setBusy(false);
    }
  }

  async function confirmPending(event: FormEvent) {
    event.preventDefault();
    if (!pending) return;
    const { kind, period } = pending;
    await run(async () => {
      await client.reauthenticate(password, totp);
      if (kind === 'approve') await client.approvePeriod(period.id);
      else await client.lockPeriod(period.id);
    }, kind === 'approve' ? 'Đã duyệt kỳ lương.' : 'Đã khóa kỳ lương.');
    setPending(null);
    setPassword('');
    setTotp('');
  }

  async function showSlips(period: PayrollPeriod) {
    await run(async () => {
      setSlips({ periodId: period.id, items: await client.listPeriodPayslips(period.id) });
    }, `Bảng lương kỳ ${period.period_code}`);
  }

  const hasUnverifiedLegalParams = periods.some((p) => (p.legal_params_unverified ?? 0) > 0);

  async function handleCreatePeriod(event: FormEvent) {
    event.preventDefault();
    if (!newBranchId || !newPeriodCode || !newStart || !newEnd) {
      setMessage('Vui lòng chọn chi nhánh, mã kỳ và khoảng ngày hợp lệ.');
      return;
    }
    await run(async () => {
      await client.createPeriod({
        branch_id: newBranchId,
        period_code: newPeriodCode,
        period_start: newStart,
        period_end: newEnd,
      });
      setShowCreate(false);
    }, `Đã tạo kỳ lương ${newPeriodCode}.`);
  }

  return (
    <section className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Bảng lương &amp; duyệt kỳ lương</h1>
        <Button size="sm" onClick={() => setShowCreate((p) => !p)}>
          {showCreate ? 'Đóng biểu mẫu' : 'Tạo kỳ lương mới'}
        </Button>
      </div>
      {showCreate ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tạo kỳ lương mới</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleCreatePeriod(e)} className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="payroll-branch">Chi nhánh</Label>
                <select
                  id="payroll-branch"
                  value={newBranchId}
                  onChange={(e) => setNewBranchId(e.target.value)}
                  className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
                  required
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="payroll-code">Mã kỳ (YYYY-MM)</Label>
                <Input
                  id="payroll-code"
                  value={newPeriodCode}
                  onChange={(e) => setNewPeriodCode(e.target.value)}
                  pattern="\d{4}-(0[1-9]|1[0-2])"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="payroll-start">Từ ngày</Label>
                <Input
                  id="payroll-start"
                  type="date"
                  value={newStart}
                  onChange={(e) => setNewStart(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="payroll-end">Đến ngày</Label>
                <Input
                  id="payroll-end"
                  type="date"
                  value={newEnd}
                  onChange={(e) => setNewEnd(e.target.value)}
                  required
                />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>
                  Hủy
                </Button>
                <Button type="submit" disabled={busy}>
                  Tạo kỳ lương
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}
      {hasUnverifiedLegalParams ? (
        <Alert variant="destructive" data-testid="unverified-legal-params-banner">
          <AlertDescription>
            Tham số pháp lý chưa được xác nhận, không dùng cho chi trả thật
          </AlertDescription>
        </Alert>
      ) : null}
      <p className="text-sm text-muted-foreground">
        Quy trình: Nháp → Quản lý rà giờ công → Admin duyệt (MFA + nhập lại mật khẩu) → Khóa. Kỳ đã khóa
        không sửa được; sai sót điều chỉnh ở kỳ sau.
      </p>
      {message ? <p role="status" className="text-sm">{message}</p> : null}

      {periods.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có kỳ lương.</p> : null}
      {periods.map((period) => (
        <Card key={period.id}>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>
              {period.period_code} · {period.branch_name}
            </CardTitle>
            <Badge variant={period.status === 'locked' ? 'outline' : 'accent'}>
              {STATUS_LABEL[period.status]}
            </Badge>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {period.status !== 'locked' && period.status !== 'approved' ? (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void run(() => client.calculatePeriod(period.id), 'Đã tính lương.')}
              >
                Tính lương
              </Button>
            ) : null}
            <Button variant="outline" disabled={busy} onClick={() => void showSlips(period)}>
              Xem bảng lương
            </Button>
            {period.status === 'reviewed' ? (
              <Button
                aria-label={`Duyệt kỳ ${period.period_code}`}
                disabled={busy}
                onClick={() => setPending({ kind: 'approve', period })}
              >
                Duyệt
              </Button>
            ) : null}
            {period.status === 'approved' ? (
              <Button
                variant="destructive"
                aria-label={`Khóa kỳ ${period.period_code}`}
                disabled={busy}
                onClick={() => setPending({ kind: 'lock', period })}
              >
                Khóa kỳ
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ))}

      {pending ? (
        <Card>
          <CardHeader>
            <CardTitle>
              Xác thực lại để {pending.kind === 'approve' ? 'duyệt' : 'khóa'} kỳ {pending.period.period_code}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={(e) => void confirmPending(e)}>
              <div className="space-y-1">
                <Label htmlFor="reauth-password">Mật khẩu</Label>
                <Input
                  id="reauth-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="reauth-totp">Mã TOTP</Label>
                <Input
                  id="reauth-totp"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  required
                  value={totp}
                  onChange={(e) => setTotp(e.target.value)}
                />
              </div>
              <div className="flex gap-2">
                <Button type="submit" disabled={busy}>
                  Xác nhận
                </Button>
                <Button variant="ghost" onClick={() => setPending(null)}>
                  Hủy
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {slips ? (
        <Card>
          <CardHeader>
            <CardTitle>Phiếu lương trong kỳ</CardTitle>
          </CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1">Nhân viên</th>
                  <th className="py-1 text-right">Gross</th>
                  <th className="py-1 text-right">BH NLĐ</th>
                  <th className="py-1 text-right">Thuế</th>
                  <th className="py-1 text-right">Thực lĩnh</th>
                </tr>
              </thead>
              <tbody>
                {slips.items.map((s) => (
                  <tr key={s.id} className="border-t border-border">
                    <td className="py-1">
                      {s.employee_name}
                      {s.warnings.some((w) => w.code === 'BELOW_MIN_WAGE') ? (
                        <Badge variant="accent" className="ml-2">Dưới lương tối thiểu</Badge>
                      ) : null}
                    </td>
                    <td className="py-1 text-right tabular-nums">{formatVnd(s.gross_vnd)}</td>
                    <td className="py-1 text-right tabular-nums">{formatVnd(s.insurance_employee_vnd)}</td>
                    <td className="py-1 text-right tabular-nums">{formatVnd(s.pit_vnd)}</td>
                    <td className="py-1 text-right font-semibold tabular-nums">{formatVnd(s.net_vnd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ) : null}
    </section>
  );
}
