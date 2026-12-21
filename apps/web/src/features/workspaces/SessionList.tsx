import { useState, useEffect, useCallback } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Alert } from '../../components/ui/alert';
import { DataCards } from './WorkspacePrimitives';
import { useWorkspaceClient } from './workspace-client';
import type { WorkspaceRow } from './workspace-client';
import { useRefreshFallback } from '../../realtime/use-refresh-fallback';
export function SessionList({ admin = false }: {
    admin?: boolean;
}) {
    const client = useWorkspaceClient();
    const [rows, setRows] = useState<WorkspaceRow[]>([]);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [limit, setLimit] = useState('10');
    const refresh = useCallback(async () => { try {
        if (!client)
            throw new Error('Chưa kết nối dịch vụ phiên.');
        setRows(await client.sessions());
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Không tải được phiên.');
    } }, [client]);
    useEffect(() => { void refresh(); }, [refresh]);
    useRefreshFallback(refresh, true, 30000);
    async function action(name: string, args: Record<string, unknown>) { setBusy(true); setError(''); try {
        await (client ?? (() => { throw new Error('Chưa kết nối dịch vụ.'); })()).action(name, args);
        await refresh();
        window.dispatchEvent(new Event('coffeemanage:profile-changed'));
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Không thể cập nhật.');
    }
    finally {
        setBusy(false);
    } }
    return <div className="space-y-4">{error ? <Alert variant="destructive">{error}</Alert> : null}{admin ? <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); void action('set_login_device_limit', { p_limit: Number(limit) }); }}><label className="space-y-1 text-sm">Số thiết bị tối đa mỗi tài khoản<Input type="number" min="1" max="100" required value={limit} onChange={e => setLimit(e.target.value)}/></label><Button disabled={busy || !client}>Lưu giới hạn</Button></form> : null}<DataCards rows={rows} columns={[{ key: 'device_name', label: 'Thiết bị' }, { key: 'last_seen_at', label: 'Hoạt động cuối' }, { key: 'device_kind', label: 'Loại' }, { key: 'revoked_at', label: 'Thu hồi lúc' }]} actions={row => <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy || !!row.revoked_at} onClick={() => { if (window.confirm('Đăng xuất phiên trên thiết bị này?'))
        void action('revoke_login_session', { p_session_id: row.id }); }}>Đăng xuất từ xa</Button>{admin ? <select aria-label="Chế độ thiết bị" disabled={busy} value={String(row.device_kind)} className="min-h-11 rounded-lg border bg-card p-2" onChange={e => { const kind = e.target.value; void action('configure_login_device', { p_session_id: row.id, p_kind: kind, p_kiosk: kind === 'kds' ? '/staff/kds' : kind === 'cashier' ? '/staff/cashier' : kind === 'service' ? '/staff/order' : null }); }}><option value="personal">Cá nhân</option><option value="cashier">Quầy thu ngân</option><option value="kds">Màn KDS</option><option value="service">Phục vụ</option></select> : null}</div>}/></div>;
}
