import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Alert } from '../../components/ui/alert';
import { DataWorkspace } from './WorkspacePrimitives';
import { useWorkspaceClient } from './workspace-client';
export function BranchPrivacy() { const client = useWorkspaceClient(); const [error, setError] = useState(''); return <div className="space-y-3">{error ? <Alert variant="destructive">{error}</Alert> : null} <DataWorkspace module="privacy" columns={[{ key: 'id', label: 'Yêu cầu' }, { key: 'kind', label: 'Loại' }, { key: 'status', label: 'Trạng thái' }, { key: 'created_at', label: 'Thời điểm' }]} actions={(row, refresh) => <div className="flex flex-wrap gap-2">{['in_review', 'completed', 'rejected'].map(status => <Button key={status} variant="outline" onClick={async () => { const note = window.prompt('Ghi chú xử lý (tối thiểu 3 ký tự)'); if (!note)
    return; try {
    await (client ?? (() => { throw new Error('Chưa kết nối dịch vụ.'); })()).action('resolve_branch_privacy', { p_id: row.id, p_status: status, p_note: note });
    await refresh();
}
catch {
    setError('Không thể xử lý yêu cầu.');
} }}>{status === 'in_review' ? 'Tiếp nhận' : status === 'completed' ? 'Hoàn tất' : 'Từ chối'}</Button>)}</div>}/></div>; }
