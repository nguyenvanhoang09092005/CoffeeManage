import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Label } from '../components/ui/label';
import { usePrivacy } from '../features/privacy/privacy-context';
import {
  CreateDataRequestSchema,
  CURRENT_CONSENT_VERSION,
  DEFAULT_CONSENT_PURPOSE,
  type ConsentRecord,
  type DataRequestKind,
  type DataRequestRecord,
} from '../features/privacy/types';

const KIND_LABELS: Record<DataRequestKind, string> = {
  access: 'Truy cập dữ liệu',
  rectify: 'Chỉnh sửa dữ liệu',
  delete: 'Xóa / ẩn danh dữ liệu',
  export: 'Xuất bản sao dữ liệu',
};

const STATUS_LABELS: Record<DataRequestRecord['status'], string> = {
  pending: 'Chờ tiếp nhận',
  in_review: 'Đang xử lý',
  completed: 'Đã hoàn tất',
  rejected: 'Từ chối',
};

export default function PrivacyPage() {
  const privacy = usePrivacy();
  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [requests, setRequests] = useState<DataRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [agreed, setAgreed] = useState(false);
  const [submittingConsent, setSubmittingConsent] = useState(false);

  const [kind, setKind] = useState<DataRequestKind>('access');
  const [reason, setReason] = useState('');
  const [submittingRequest, setSubmittingRequest] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [c, r] = await Promise.all([
        privacy.listMyConsents(),
        privacy.listMyDataRequests(),
      ]);
      setConsents(c);
      setRequests(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu quyền riêng tư');
    } finally {
      setLoading(false);
    }
  }, [privacy]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const hasCurrentConsent = consents.some(
    (c) => c.version === CURRENT_CONSENT_VERSION && c.purpose === DEFAULT_CONSENT_PURPOSE,
  );

  async function handleAcceptConsent(e: FormEvent) {
    e.preventDefault();
    if (!agreed) {
      setError('Vui lòng đánh dấu xác nhận đã đọc và đồng ý trước khi gửi.');
      return;
    }
    setSubmittingConsent(true);
    setError(null);
    setNotice(null);
    try {
      const created = await privacy.acceptConsent(CURRENT_CONSENT_VERSION, DEFAULT_CONSENT_PURPOSE);
      setConsents((prev) => [created, ...prev]);
      setAgreed(false);
      setNotice(`Đã ghi nhận đồng ý phiên bản ${CURRENT_CONSENT_VERSION}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể ghi nhận đồng ý');
    } finally {
      setSubmittingConsent(false);
    }
  }

  async function handleSubmitRequest(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const parsed = CreateDataRequestSchema.safeParse({ kind, reason: reason.trim() });
    if (!parsed.success) {
      setError('Vui lòng nhập lý do từ 5 đến 1000 ký tự.');
      return;
    }
    setSubmittingRequest(true);
    try {
      const created = await privacy.createDataRequest(parsed.data.kind, parsed.data.reason);
      setRequests((prev) => [created, ...prev]);
      setReason('');
      setNotice('Đã gửi yêu cầu dữ liệu cá nhân. Quản trị viên sẽ xử lý và phản hồi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu dữ liệu');
    } finally {
      setSubmittingRequest(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-semibold">Quyền riêng tư & Dữ liệu cá nhân</h1>
        <p className="text-sm text-muted-foreground">
          Thực hiện theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 và Nghị định 356/2025/NĐ-CP.
        </p>
      </div>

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
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>Đồng ý xử lý dữ liệu cá nhân ({CURRENT_CONSENT_VERSION})</CardTitle>
              <CardDescription>
                Bản ghi đồng ý có phiên bản, lưu bất biến theo quy định pháp luật.
              </CardDescription>
            </div>
            <Badge variant={hasCurrentConsent ? 'default' : 'secondary'}>
              {hasCurrentConsent ? 'Đã đồng ý' : 'Chưa đồng ý'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-md border bg-muted/40 p-3 text-sm space-y-1.5">
            <p>
              <strong>Mục đích xử lý:</strong> Quản lý nhân sự, xếp ca, chấm công, tính lương và
              vận hành quán nội bộ.
            </p>
            <p>
              <strong>Loại dữ liệu thu thập:</strong> Họ tên, số điện thoại, chi nhánh, lịch làm
              việc, dữ liệu chấm công (GPS tại chi nhánh; ảnh khuôn mặt mặc định TẮT).
            </p>
            <p>
              <strong>Thời hạn lưu trữ:</strong> Chứng từ lương/thuế lưu theo Luật Kế toán (10 năm);
              thông tin liên hệ cá nhân được ẩn danh sau khi chấm dứt hợp đồng theo tham số{' '}
              <code>legal_params.retention_*</code>.
            </p>
            <p>
              <strong>Quyền của chủ thể dữ liệu:</strong> Yêu cầu truy cập, chỉnh sửa, xuất bản sao
              hoặc xóa/ẩn danh dữ liệu (trừ phần luật bắt buộc lưu) ngay bên dưới.
            </p>
          </div>

          {!hasCurrentConsent && (
            <form onSubmit={handleAcceptConsent} className="space-y-3">
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-1"
                />
                <span>
                  Tôi đã đọc và đồng ý với thông báo xử lý dữ liệu cá nhân phiên bản{' '}
                  {CURRENT_CONSENT_VERSION}.
                </span>
              </label>
              <Button type="submit" disabled={submittingConsent}>
                {submittingConsent ? 'Đang lưu...' : 'Xác nhận đồng ý'}
              </Button>
            </form>
          )}

          {consents.length > 0 && (
            <div className="space-y-1.5 border-t pt-3">
              <p className="text-xs font-medium uppercase text-muted-foreground">
                Lịch sử đồng ý đã ký
              </p>
              <ul className="space-y-1 text-sm">
                {consents.map((c) => (
                  <li key={c.id} className="flex items-center justify-between">
                    <span>
                      Phiên bản <strong>{c.version}</strong> ({c.purpose})
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {new Date(c.acceptedAt).toLocaleString('vi-VN')}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Yêu cầu dữ liệu cá nhân</CardTitle>
          <CardDescription>
            Gửi yêu cầu truy cập, chỉnh sửa, xuất hoặc xóa/ẩn danh dữ liệu cá nhân của bạn.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSubmitRequest} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="data-request-kind">Loại yêu cầu</Label>
              <select
                id="data-request-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as DataRequestKind)}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              >
                <option value="access">{KIND_LABELS.access}</option>
                <option value="rectify">{KIND_LABELS.rectify}</option>
                <option value="export">{KIND_LABELS.export}</option>
                <option value="delete">{KIND_LABELS.delete}</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="data-request-reason">Nội dung / lý do chi tiết</Label>
              <textarea
                id="data-request-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                maxLength={1000}
                placeholder="Mô tả dữ liệu cần truy cập, chỉnh sửa hoặc xóa..."
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              />
            </div>
            <Button type="submit" disabled={submittingRequest}>
              {submittingRequest ? 'Đang gửi...' : 'Gửi yêu cầu dữ liệu'}
            </Button>
          </form>

          <div className="space-y-2 border-t pt-4">
            <p className="text-xs font-medium uppercase text-muted-foreground">
              Yêu cầu của tôi ({requests.length})
            </p>
            {loading ? (
              <p className="text-sm text-muted-foreground">Đang tải...</p>
            ) : requests.length === 0 ? (
              <p className="text-sm text-muted-foreground">Chưa có yêu cầu nào.</p>
            ) : (
              <ul className="space-y-2">
                {requests.map((r) => (
                  <li key={r.id} className="rounded-md border p-3 text-sm space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <strong>{KIND_LABELS[r.kind]}</strong>
                      <Badge variant="outline">{STATUS_LABELS[r.status]}</Badge>
                    </div>
                    {r.reason && <p className="text-muted-foreground">{r.reason}</p>}
                    {r.resolutionNote && (
                      <p className="text-xs">
                        <strong>Phản hồi quản trị:</strong> {r.resolutionNote}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
