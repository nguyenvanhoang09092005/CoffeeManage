import { useCallback, useEffect, useState } from 'react';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { PageContainer, PageHeader } from '../layouts/PageLayout';
import { usePrivacy } from '../features/privacy/privacy-context';
import {
  ResolveDataRequestSchema,
  type ConsentRecord,
  type DataRequestRecord,
  type DataRequestStatus,
  type RetentionRunRecord,
} from '../features/privacy/types';

export default function AdminPrivacyPage() {
  const privacy = usePrivacy();
  const [requests, setRequests] = useState<DataRequestRecord[]>([]);
  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [runs, setRuns] = useState<RetentionRunRecord[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [runningRetention, setRunningRetention] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [reqs, cons, retRuns] = await Promise.all([
        privacy.listAllDataRequests(),
        privacy.listAllConsents(),
        privacy.listRetentionRuns(),
      ]);
      setRequests(reqs);
      setConsents(cons);
      setRuns(retRuns);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu quản trị quyền riêng tư');
    } finally {
      setLoading(false);
    }
  }, [privacy]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleResolve(
    requestId: string,
    status: Exclude<DataRequestStatus, 'pending'>,
  ) {
    setError(null);
    setNotice(null);
    const resolutionNote = (notes[requestId] ?? '').trim();
    const parsed = ResolveDataRequestSchema.safeParse({ status, resolutionNote });
    if (!parsed.success) {
      setError('Vui lòng nhập ghi chú xử lý (tối thiểu 3 ký tự) trước khi cập nhật.');
      return;
    }
    setBusyId(requestId);
    try {
      const updated = await privacy.resolveDataRequest(
        requestId,
        parsed.data.status,
        parsed.data.resolutionNote,
      );
      setRequests((prev) => prev.map((r) => (r.id === requestId ? updated : r)));
      setNotice(`Đã cập nhật yêu cầu ${requestId.slice(0, 8)} → ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật yêu cầu (cần MFA AAL2)');
    } finally {
      setBusyId(null);
    }
  }

  async function handleRunRetention(dryRun: boolean) {
    setRunningRetention(true);
    setError(null);
    setNotice(null);
    try {
      const run = await privacy.runRetentionJob(
        dryRun,
        dryRun ? 'Kiểm tra thử từ trang Quản trị' : 'Chạy lưu trữ/ẩn danh từ trang Quản trị',
      );
      setRuns((prev) => [run, ...prev]);
      setNotice(
        dryRun
          ? `Dry-run: ${run.anonymizedProfiles} hồ sơ đủ điều kiện ẩn danh, ${run.prunedIdempotencyKeys} khóa hết hạn.`
          : `Hoàn tất: đã ẩn danh ${run.anonymizedProfiles} hồ sơ, dọn ${run.prunedIdempotencyKeys} khóa hết hạn.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể chạy tác vụ lưu trữ/ẩn danh');
    } finally {
      setRunningRetention(false);
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="Quản trị Pháp lý Dữ liệu (NĐ 356/2025)"
        description="Xử lý yêu cầu dữ liệu cá nhân, theo dõi bản ghi đồng ý và chạy tác vụ lưu trữ/ẩn danh (yêu cầu MFA AAL2)."
      />

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {notice && (
        <Alert>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Yêu cầu dữ liệu nhân viên ({requests.length})</CardTitle>
          <CardDescription>Mọi cập nhật đều ghi vết bất biến vào audit_log.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <p className="text-sm text-muted-foreground">Đang tải...</p>
          ) : requests.length === 0 ? (
            <p className="text-sm text-muted-foreground">Không có yêu cầu dữ liệu nào.</p>
          ) : (
            requests.map((r) => (
              <div key={r.id} className="rounded-md border p-3 space-y-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>{r.kind.toUpperCase()}</strong> — User{' '}
                    <code>{r.userId.slice(0, 8)}</code>
                  </span>
                  <Badge variant="outline">{r.status}</Badge>
                </div>
                {r.reason && <p className="text-muted-foreground">Lý do: {r.reason}</p>}
                {r.resolutionNote && (
                  <p className="text-xs text-muted-foreground">Ghi chú cũ: {r.resolutionNote}</p>
                )}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    aria-label={`Ghi chú xử lý ${r.id}`}
                    placeholder="Nhập ghi chú xử lý..."
                    value={notes[r.id] ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === r.id}
                      onClick={() => handleResolve(r.id, 'completed')}
                    >
                      Hoàn tất
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={busyId === r.id}
                      onClick={() => handleResolve(r.id, 'rejected')}
                    >
                      Từ chối
                    </Button>
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2 xl:items-start">
      <Card>
        <CardHeader>
          <CardTitle>Tác vụ Lưu trữ & Ẩn danh (legal_params.retention_*)</CardTitle>
          <CardDescription>
            Ẩn danh thông tin liên hệ nhân viên đã nghỉ việc quá hạn; giữ nguyên chứng từ lương/thuế
            theo Luật Kế toán.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={runningRetention}
              onClick={() => handleRunRetention(true)}
            >
              Chạy thử (Dry-run)
            </Button>
            <Button disabled={runningRetention} onClick={() => handleRunRetention(false)}>
              Thực thi ẩn danh ngay
            </Button>
          </div>
          {runs.length > 0 && (
            <ul className="space-y-1.5 text-sm border-t pt-3">
              {runs.map((run) => (
                <li key={run.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <Badge variant={run.dryRun ? 'secondary' : 'default'}>
                      {run.dryRun ? 'DRY-RUN' : 'THỰC THI'}
                    </Badge>{' '}
                    Ẩn danh: <strong>{run.anonymizedProfiles}</strong> · Dọn key:{' '}
                    <strong>{run.prunedIdempotencyKeys}</strong>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(run.ranAt).toLocaleString('vi-VN')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Bản ghi đồng ý đã ký ({consents.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {consents.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có bản ghi đồng ý nào.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {consents.slice(0, 20).map((c) => (
                <li key={c.id} className="flex items-center justify-between">
                  <span>
                    <code>{c.userId.slice(0, 8)}</code> — {c.version} ({c.purpose})
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(c.acceptedAt).toLocaleString('vi-VN')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      </div>
    </PageContainer>
  );
}
