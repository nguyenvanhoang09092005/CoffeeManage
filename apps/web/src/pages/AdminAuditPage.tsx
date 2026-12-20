import { Download, History, ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { EmptyState, PageContainer, PageHeader } from '../layouts/PageLayout';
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
    <PageContainer as="section">
      <PageHeader
        title={
          <span className="inline-flex items-center gap-2">
            <History className="h-5 w-5" aria-hidden="true" />
            Nhật ký hoạt động hệ thống (Audit Log)
          </span>
        }
        description="Bản ghi bất biến (chỉ đọc), lưu vết mọi thao tác quản trị, phân quyền, kho, lương và cài đặt."
        badge={
          <Badge variant="outline" className="tabular-nums">
            {logs.length} bản ghi
          </Badge>
        }
        actions={
          <>
            <span className="text-xs text-muted-foreground">
              Tự cập nhật ·{' '}
              {lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleTimeString('vi-VN') : 'chưa có mốc'}
            </span>
            <Button size="sm" onClick={() => void handleExport()} disabled={exporting || loading}>
              <Download className="h-4 w-4" aria-hidden="true" />
              {exporting ? 'Đang xuất...' : 'Xuất CSV (ghi audit)'}
            </Button>
          </>
        }
      />

      {error ? (
        <Alert variant="destructive">
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <CardTitle className="text-base">Bộ lọc ({logs.length} bản ghi)</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Input
              value={entity}
              onChange={(e) => setEntity(e.target.value)}
              placeholder="Đối tượng (vd: profiles, branches)"
              className="min-h-10 w-full sm:w-52 text-sm"
            />
            <Input
              value={action}
              onChange={(e) => setAction(e.target.value)}
              placeholder="Hành động (vd: ADMIN_CREATE_USER)"
              className="min-h-10 w-full sm:w-56 text-sm"
            />
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="Từ ngày"
              className="min-h-10 w-full sm:w-40 text-sm"
            />
            <Input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="Đến ngày"
              className="min-h-10 w-full sm:w-40 text-sm"
            />
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2 py-4">
              <div className="ui-skeleton h-9 w-full" />
              <div className="ui-skeleton h-9 w-full" />
              <div className="ui-skeleton h-9 w-full" />
            </div>
          ) : logs.length === 0 ? (
            <EmptyState
              icon={<History className="h-5 w-5" aria-hidden="true" />}
              title="Không có bản ghi nào phù hợp bộ lọc"
              description="Thử nới rộng khoảng ngày hoặc xóa từ khóa lọc đối tượng/hành động."
            />
          ) : (
            <div className="ui-table-wrap">
              <table className="ui-table min-w-[760px] text-xs">
                <thead>
                  <tr>
                    <th className="ui-th">Thời gian</th>
                    <th className="ui-th">Hành động</th>
                    <th className="ui-th">Đối tượng</th>
                    <th className="ui-th">Vai trò</th>
                    <th className="ui-th">Chi tiết thay đổi</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((row) => (
                    <tr key={row.id} className="align-top transition-colors hover:bg-muted/35">
                      <td className="ui-td whitespace-nowrap text-muted-foreground tabular-nums">
                        {new Date(row.at).toLocaleString('vi-VN')}
                      </td>
                      <td className="ui-td font-semibold">{row.action}</td>
                      <td className="ui-td whitespace-nowrap">
                        <span>{row.entity}</span>
                        {row.entity_id ? (
                          <span className="ml-1 text-muted-foreground">
                            ({row.entity_id.slice(0, 8)})
                          </span>
                        ) : null}
                      </td>
                      <td className="ui-td">
                        <Badge variant="outline">{row.actor_role ?? 'system'}</Badge>
                      </td>
                      <td className="ui-td max-w-2xl break-all text-muted-foreground">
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
    </PageContainer>
  );
}
