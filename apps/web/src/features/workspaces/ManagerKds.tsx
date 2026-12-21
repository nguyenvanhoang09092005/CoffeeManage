import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Alert } from '../../components/ui/alert';
import { DataWorkspace } from './WorkspacePrimitives';
import { useWorkspaceClient } from './workspace-client';
export function ManagerKds() { const client = useWorkspaceClient(); const [error, setError] = useState(''); return <div className="space-y-4">{error ? <Alert variant="destructive">{error}</Alert> : null}<DataWorkspace module="kds" columns={[{ key: 'table_label', label: 'Bàn' }, { key: 'status', label: 'Tiến độ' }, { key: 'priority', label: 'Ưu tiên' }, { key: 'created_at', label: 'Chờ từ' }]} actions={(row, refresh) => <Button variant="outline" onClick={async () => { try {
    await (client ?? (() => { throw new Error('Chưa kết nối dịch vụ.'); })()).action('prioritize_order', { p_order: row.id, p_version: row.version });
    await refresh();
}
catch (e) {
    setError(e instanceof Error ? e.message : 'Không thể ưu tiên.');
} }}>Ưu tiên pha chế</Button>}/></div>; }
