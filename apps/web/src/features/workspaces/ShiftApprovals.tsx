import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Alert } from '../../components/ui/alert';
import { DataWorkspace } from './WorkspacePrimitives';
import { useOperations } from '../operations/operations-context';
export function ShiftApprovals() { const { client } = useOperations(); const [message, setMessage] = useState(''); return <div className="space-y-4">{message ? <Alert>{message}</Alert> : null}<DataWorkspace module="cashier" columns={[{ key: 'opened_at', label: 'Mở ca' }, { key: 'status', label: 'Trạng thái' }, { key: 'expected_cash_vnd', label: 'Dự kiến' }, { key: 'variance_vnd', label: 'Chênh lệch' }]} actions={(row, refresh) => row.status === 'pending_approval' ? <Button onClick={async () => { try {
    await client.approveCashShift(String(row.id), 'Duyệt từ khu vực quản lý');
    await refresh();
}
catch {
    setMessage('Không thể duyệt kết ca.');
} }}>Duyệt kết ca</Button> : null}/></div>; }
