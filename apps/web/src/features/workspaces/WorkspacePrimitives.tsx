import { useCallback, useEffect, useState, useRef, type ReactNode } from 'react';
import { useAuth } from '../../auth/auth-context';
import { useRefreshFallback } from '../../realtime/use-refresh-fallback';
import { useRealtimeTables } from '../../realtime/RealtimeProvider';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Alert } from '../../components/ui/alert';
import { PageContainer, PageHeader } from '../../layouts/PageLayout';
import { useWorkspaceClient, type WorkspaceData, type WorkspaceRow } from './workspace-client';
export function WorkspaceFrame({ title, description, children }: {
    title: string;
    description: string;
    children: ReactNode;
}) {
    return <PageContainer as="section"><PageHeader title={title} description={description}/>{children}</PageContainer>;
}
export function useWorkspace(module: string, branchId?: string, offset = 0) {
    const client = useWorkspaceClient();
    const { state } = useAuth();
    const [data, setData] = useState<WorkspaceData>({ rows: [] });
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const sequence = useRef(0);
    const refresh = useCallback(async () => { const request=++sequence.current;setError(''); try {
        if (!client)
            throw new Error('Chưa kết nối dịch vụ dữ liệu.');
        const result=await client.load(module, branchId, offset);
        if(request===sequence.current)setData(result);
    }
    catch (e) {
        if(request===sequence.current)setError(e instanceof Error ? e.message : 'Không tải được dữ liệu.');
    }
    finally {
        if(request===sequence.current)setLoading(false);
    } }, [client, module, branchId, offset]);
    useEffect(() => { const requests=sequence;setData({ rows: [] }); setLoading(true); void refresh(); return ()=>{requests.current++;}; }, [refresh, state.profile?.id, state.profile?.role]);
    useRefreshFallback(refresh, true, 45000);
    useRealtimeTables('ops', ['orders', 'cash_shifts', 'alerts'], () => void refresh());
    return { data, error, loading, refresh, client };
}
export interface Column {
    key: string;
    label: string;
}
function cell(row: WorkspaceRow, key: string) { const v = row[key]; if (v == null)
    return '—'; if (typeof v === 'boolean')
    return v ? 'Có' : 'Không'; if (key.endsWith('_vnd'))
    return `${Number(v).toLocaleString('vi-VN')} đ`; if (key.endsWith('_at'))
    return new Date(String(v)).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }); return String(v); }
export function DataCards({ rows, columns, actions }: {
    rows: WorkspaceRow[];
    columns: Column[];
    actions?: (row: WorkspaceRow) => ReactNode;
}) {
    return rows.length === 0 ? <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">Chưa có dữ liệu trong phạm vi này.</p> : <div className="space-y-3">{rows.map((row, i) => <article key={String(row.id ?? i)} className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-4"><dl className="grid min-w-0 flex-1 grid-cols-2 gap-3 lg:grid-cols-4">{columns.map(c => <div key={c.key} className="min-w-0"><dt className="text-xs text-muted-foreground">{c.label}</dt><dd className="break-words text-sm font-medium">{cell(row, c.key)}</dd></div>)}</dl>{actions?.(row)}</article>)}</div>;
}
export function DataWorkspace({ module, columns, actions, exportable = false }: {
    module: string;
    columns: Column[];
    actions?: (row: WorkspaceRow, refresh: () => Promise<void>) => ReactNode;
    exportable?: boolean;
}) {
    const [offset, setOffset] = useState(0);
    const [search, setSearch] = useState('');
    const { data, error, loading, refresh } = useWorkspace(module, undefined, offset);
    const rows = data.rows.filter(row => columns.some(c => String(row[c.key] ?? '').toLocaleLowerCase().includes(search.toLocaleLowerCase())));
    function download() { const csv = [columns.map(c => c.label), ...rows.map(r => columns.map(c => String(r[c.key] ?? '')))].map(r => r.map(v => '"' + (/^[-=+@]/.test(v) ? "'" : '') + v.replaceAll('"', '""') + '"').join(',')).join('\r\n'); const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = `${module}.csv`; a.click(); URL.revokeObjectURL(url); }
    return <div className="space-y-4"><div className="flex flex-wrap gap-2"><Input aria-label="Tìm trong trang" placeholder="Tìm trong trang hiện tại" value={search} onChange={e => setSearch(e.target.value)} className="max-w-sm"/><Button variant="outline" onClick={() => void refresh()}>Tải lại</Button>{exportable ? <Button variant="outline" onClick={download}>Xuất trang CSV</Button> : null}</div>{error ? <Alert variant="destructive">{error}</Alert> : null}{loading ? <p role="status">Đang tải…</p> : <DataCards rows={rows} columns={columns} actions={actions ? row => actions(row, refresh) : undefined}/>}<div className="flex items-center justify-between gap-2"><Button variant="outline" disabled={offset === 0} onClick={() => setOffset(v => Math.max(0, v - 50))}>Trước</Button><span className="text-sm">Trang {offset / 50 + 1}</span><Button variant="outline" disabled={data.rows.length < 50} onClick={() => setOffset(v => v + 50)}>Sau</Button></div></div>;
}
