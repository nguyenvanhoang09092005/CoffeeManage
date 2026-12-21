import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Alert } from '../../components/ui/alert';
import { DataWorkspace } from './WorkspacePrimitives';
import { useWorkspaceClient } from './workspace-client';
export function AdminKds() { const client = useWorkspaceClient(); const [error, setError] = useState(''); return <div className="space-y-4">{error ? <Alert variant="destructive">{error}</Alert> : null}<DataWorkspace module="branches" columns={[{ key: 'name', label: 'Chi nhánh' }, { key: 'kds_enabled', label: 'KDS' }]} actions={(row, refresh) => <Button variant="outline" onClick={async () => { try {
    await (client ?? (() => { throw new Error('Chưa kết nối dịch vụ.'); })()).action('set_branch_kds_enabled', { p_branch_id: row.id, p_enabled: !row.kds_enabled, p_complete_active_kds: false });
    await refresh();
}
catch (e) {
    setError(e instanceof Error ? e.message : 'Không thể đổi KDS.');
} }}>{row.kds_enabled ? 'Tắt KDS' : 'Bật KDS'}</Button>}/><DataWorkspace module="kds" columns={[{ key: 'branch_id', label: 'Chi nhánh' }, { key: 'status', label: 'Tiến độ' }, { key: 'created_at', label: 'Chờ từ' }]}/></div>; }
