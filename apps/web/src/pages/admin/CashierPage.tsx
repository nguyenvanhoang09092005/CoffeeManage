import { useState } from 'react';
import { useWorkspaceClient } from '../../features/workspaces/workspace-client';
import { Button } from '../../components/ui/button';
import { WorkspaceFrame, DataWorkspace } from '../../features/workspaces/WorkspacePrimitives';
import { Link } from 'react-router';
export default function AdminCashierPage() { const client = useWorkspaceClient(); const [message, setMessage] = useState(''); return <WorkspaceFrame title="Ca két toàn hệ thống" description="Đối soát tiền và theo dõi chênh lệch giữa các chi nhánh.">{message ? <p role="status">{message}</p> : null}<Link className="inline-flex min-h-11 items-center underline" to="/admin/settings">Cấu hình vận hành hệ thống</Link><DataWorkspace module="cashier" exportable columns={[{ key: 'branch_id', label: 'Chi nhánh' }, { key: 'opened_at', label: 'Mở ca' }, { key: 'status', label: 'Trạng thái' }, { key: 'expected_cash_vnd', label: 'Dự kiến' }, { key: 'counted_cash_vnd', label: 'Thực đếm' }, { key: 'variance_vnd', label: 'Chênh lệch' }]} actions={(row, refresh) => row.status !== 'open' ? <Button variant="outline" onClick={async () => { const reason = window.prompt('Lý do mở ca kế tiếp từ ca đã chốt'); if (!reason)
    return; try {
    await (client ?? (() => { throw new Error('Chưa kết nối dịch vụ.'); })()).action('reopen_cash_shift', { p_shift: row.id, p_reason: reason });
    await refresh();
    setMessage('Đã mở ca kế tiếp; ca gốc được giữ để đối soát.');
}
catch {
    setMessage('Không thể mở lại: chi nhánh có thể đang có ca mở.');
} }}>Mở ca kế tiếp</Button> : null}/></WorkspaceFrame>; }
