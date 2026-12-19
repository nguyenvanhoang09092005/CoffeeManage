import { Download, Upload, X } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import {
  translateAdminUserError,
  type AdminUsersClient,
  type BulkImportResult,
  type BulkImportRowPayload,
  type PermissionTemplate,
} from '../../features/admin-users/api-admin-users-client';
import type { AppRole } from '../../auth/types';
import { Alert, AlertDescription } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';

export interface BulkImportPanelProps {
  client: AdminUsersClient;
  isAdmin: boolean;
  defaultBranchId: string;
  onClose: () => void;
  onImported: (msg: string) => Promise<void>;
}

function parseSimpleCsv(text: string, defaultBranchId: string, isAdmin: boolean): BulkImportRowPayload[] {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const header = lines[0]!.split(',').map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase());
  const idx = (name: string) => header.indexOf(name);
  const emailIdx = idx('email');
  const nameIdx = idx('full_name');
  const phoneIdx = idx('phone');
  const titleIdx = idx('job_title');
  const roleIdx = idx('role');
  const branchIdx = idx('branch_id');
  const tplIdx = idx('permission_template');

  const rows: BulkImportRowPayload[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i]!.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const email = emailIdx >= 0 ? (cols[emailIdx] ?? '') : '';
    const full_name = nameIdx >= 0 ? (cols[nameIdx] ?? '') : '';
    const phone = phoneIdx >= 0 && cols[phoneIdx] ? cols[phoneIdx] : undefined;
    const job_title = titleIdx >= 0 && cols[titleIdx] ? cols[titleIdx] : undefined;
    const rawRole = roleIdx >= 0 ? cols[roleIdx] : undefined;
    const role: AppRole =
      isAdmin && (rawRole === 'admin' || rawRole === 'manager' || rawRole === 'staff')
        ? rawRole
        : 'staff';
    const branch_id = isAdmin && branchIdx >= 0 && cols[branchIdx] ? cols[branchIdx] : defaultBranchId;
    const rawTpl = tplIdx >= 0 ? cols[tplIdx] : undefined;
    const permission_template: PermissionTemplate =
      rawTpl === 'cashier' || rawTpl === 'barista' || rawTpl === 'shift_lead' ? rawTpl : 'standard';

    rows.push({
      email,
      full_name,
      phone,
      job_title,
      role,
      branch_id: branch_id || undefined,
      permission_template,
    });
  }
  return rows;
}

export function BulkImportPanel({
  client,
  isAdmin,
  defaultBranchId,
  onClose,
  onImported,
}: BulkImportPanelProps) {
  const maxRows = isAdmin ? 2000 : 20;
  const [rows, setRows] = useState<BulkImportRowPayload[]>([]);
  const [preview, setPreview] = useState<BulkImportResult | null>(null);
  const [sendInvites, setSendInvites] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function downloadTemplate() {
    const csv =
      '\uFEFFemail,full_name,phone,job_title,role,permission_template\n' +
      'nv1@quancaphe.vn,Nguyễn Văn A,0901234567,Pha chế,staff,barista\n' +
      'nv2@quancaphe.vn,Trần Thị B,0907654321,Thu ngân,staff,cashier\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mau-nhap-nhan-su.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setPreview(null);
    const text = await file.text();
    const parsed = parseSimpleCsv(text, defaultBranchId, isAdmin);
    if (parsed.length === 0) {
      setError('File CSV không có dữ liệu hoặc thiếu cột header (email, full_name).');
      return;
    }
    if (parsed.length > maxRows) {
      setError(`Vượt giới hạn: vai trò của bạn chỉ được nhập tối đa ${maxRows} dòng/lần.`);
      return;
    }
    setRows(parsed);
  }

  async function runImport(dryRun: boolean) {
    if (!client.bulkImportUsers || rows.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await client.bulkImportUsers(rows, { dry_run: dryRun, send_invites: sendInvites });
      setPreview(res);
      if (!dryRun && res.created_count > 0) {
        await onImported(`Đã nhập thành công ${res.created_count}/${res.total} nhân sự từ CSV.`);
      }
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">Nhập nhân sự hàng loạt (CSV)</CardTitle>
          <CardDescription>
            Giới hạn: tối đa {maxRows.toLocaleString('vi-VN')} dòng/lần. Email trùng lặp bị từ chối
            tự động theo từng dòng.
          </CardDescription>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose} aria-label="Đóng nhập CSV">
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={downloadTemplate}>
            <Download className="h-4 w-4" aria-hidden="true" /> Tải file mẫu CSV
          </Button>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => void handleFile(e)}
            className="text-xs"
          />
        </div>

        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={sendInvites}
            onChange={(e) => setSendInvites(e.target.checked)}
          />
          <span>Gửi email mời xác nhận tự động cho từng nhân sự</span>
        </label>

        {rows.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Đã đọc <strong>{rows.length}</strong> dòng từ file CSV.
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void runImport(true)}
              >
                Kiểm tra trước (Dry-run)
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void runImport(false)}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                {busy ? 'Đang xử lý...' : `Nhập ${rows.length} dòng`}
              </Button>
            </div>
          </div>
        ) : null}

        {preview ? (
          <div className="rounded-lg border border-border p-3 text-xs space-y-1">
            <p className="font-semibold">
              Kết quả {preview.dry_run ? 'kiểm tra thử' : 'nhập dữ liệu'}: Hợp lệ{' '}
              {preview.valid_count}/{preview.total} · Đã tạo {preview.created_count} · Lỗi{' '}
              {preview.errors.length}
            </p>
            {preview.errors.length > 0 ? (
              <ul className="max-h-36 overflow-y-auto text-destructive">
                {preview.errors.slice(0, 20).map((er, i) => (
                  <li key={`${er.row}-${i}`}>
                    Dòng {er.row} ({er.email || 'trống'}): {er.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
