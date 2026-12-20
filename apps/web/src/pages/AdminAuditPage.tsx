import { Download, History, ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { useRefreshFallback } from '../realtime/use-refresh-fallback';
import {
  translateAdminUserError,
  useAdminUsers,
  type AuditHistoryEntry,
} from '../features/admin-users/api-admin-users-client';

export default function AdminAuditPage() {
  const client = useAdminUsers();
  const [logs, setLogs] = useState<AuditHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  const [entity, setEntity] = useState('');
  const [action, setAction] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const loadLogs = useCallback(async () => {
    if (!client.listAuditLogs) return;
    setLoading(true);
    setError(null);
    try {
      const rows = await client.listAuditLogs({
        entity: entity.trim() || undefined,
        action: action.trim() || undefined,
        from: fromDate ? new Date(`${fromDate}T00:00:00Z`).toISOString() : undefined,
        to: toDate ? new Date(`${toDate}T23:59:59Z`).toISOString() : undefined,
        limit: 150,
      });
      setLogs(rows);
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setLoading(false);
      setLastUpdatedAt(new Date().toISOString());
    }
  }, [client, entity, action, fromDate, toDate]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);
  useRefreshFallback(loadLogs, true, 45_000);

  async function handleExport() {
    if (!client.exportAuditLogsCsv) return;
    setExporting(true);
    setError(null);
    try {
      const csv = await client.exportAuditLogsCsv({
        entity: entity.trim() || undefined,
        action: action.trim() || undefined,
        from: fromDate ? new Date(`${fromDate}T00:00:00Z`).toISOString() : undefined,
        to: toDate ? new Date(`${toDate}T23:59:59Z`).toISOString() : undefined,
      });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(translateAdminUserError(err));
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <History className="h-5 w-5" aria-hidden="true" />
            Nhật ký hoạt động hệ thống (Audit Log)
          </h1>
          <p className="text-sm text-muted-foreground">
            Bản ghi bất biến (chỉ đọc), lưu vết mọi thao tác quản trị, phân quyền, kho, lương và
            cài đặt.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            Tự cập nhật · {lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleTimeString('vi-VN') : 'chưa có mốc'}
          </span>
          <Button size="sm" onClick={() => void handleExport()} disabled={exporting || loading}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {exporting ? 'Đang xuất...' : 'Xuất CSV (ghi audit)'}
          </Button>
        </div>
      </div>

      {error ? (
        <Alert variant="destructive">
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">Bộ lọc ({logs.length} bản ghi)</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Input
              value={entity}
              onChange={(e) => setEntity(e.target.value)}
              placeholder="Đối tượng (vd: profiles, branches)"
              className="h-9 w-48"
            />
            <Input
              value={action}
              onChange={(e) => setAction(e.target.value)}
              placeholder="Hành động (vd: ADMIN_CREATE_USER)"
              className="h-9 w-52"
            />
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="Từ ngày"
              className="h-9 w-36"
            />
            <Input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="Đến ngày"
              className="h-9 w-36"
            />
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Đang tải nhật ký hoạt động...
            </p>
          ) : logs.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Không có bản ghi nào phù hợp bộ lọc.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Thời gian</th>
                    <th className="py-2 pr-3 font-medium">Hành động</th>
                    <th className="py-2 pr-3 font-medium">Đối tượng</th>
                    <th className="py-2 pr-3 font-medium">Vai trò</th>
                    <th className="py-2 font-medium">Chi tiết thay đổi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {logs.map((row) => (
                    <tr key={row.id} className="align-top">
                      <td className="py-2 pr-3 whitespace-nowrap text-muted-foreground">
                        {new Date(row.at).toLocaleString('vi-VN')}
                      </td>
                      <td className="py-2 pr-3 font-semibold">{row.action}</td>
                      <td className="py-2 pr-3">
                        <span>{row.entity}</span>
                        {row.entity_id ? (
                          <span className="ml-1 text-muted-foreground">
                            ({row.entity_id.slice(0, 8)})
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3">
                        <Badge variant="outline">{row.actor_role ?? 'system'}</Badge>
                      </td>
                      <td className="max-w-md break-all py-2 text-muted-foreground">
                        {row.new_data ? JSON.stringify(row.new_data) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
