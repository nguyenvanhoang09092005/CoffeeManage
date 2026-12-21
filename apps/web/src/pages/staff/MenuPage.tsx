import { useState } from 'react';
import { WorkspaceFrame, DataWorkspace } from '../../features/workspaces/WorkspacePrimitives';
import { useOperations } from '../../features/operations/operations-context';
import { Alert } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
export default function StaffMenuPage() { const { client } = useOperations(); const [error, setError] = useState(''); return <WorkspaceFrame title="Thực đơn phục vụ" description="Xem giá niêm yết và báo hết món cho chi nhánh.">{error ? <Alert variant="destructive">{error}</Alert> : null}<DataWorkspace module="menu" columns={[{ key: 'name', label: 'Món' }, { key: 'category', label: 'Nhóm' }, { key: 'price_vnd', label: 'Giá' }, { key: 'is_active', label: 'Còn món' }]} actions={(row, refresh) => <Button variant="outline" disabled={!client.toggleMenuItemSoldOut} onClick={async () => { try {
    await client.toggleMenuItemSoldOut?.(String(row.id), !row.is_active);
    await refresh();
}
catch {
    setError('Không thể thay đổi tình trạng món.');
} }}>{row.is_active ? 'Báo hết món' : 'Có món trở lại'}</Button>}/></WorkspaceFrame>; }
