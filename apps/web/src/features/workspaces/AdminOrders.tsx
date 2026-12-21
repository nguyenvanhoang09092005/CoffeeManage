import { useState } from 'react';
import { DataWorkspace, useWorkspace } from './WorkspacePrimitives';
import { useWorkspaceClient } from './workspace-client';
import { Button } from '../../components/ui/button';
import { Alert } from '../../components/ui/alert';
export function AdminOrders() { const client = useWorkspaceClient(); const [error, setError] = useState(''); const [branch, setBranch] = useState(''); const { data: branches } = useWorkspace('branches'); const [status, setStatus] = useState(''); return <div className="space-y-4">{error ? <Alert variant="destructive">{error}</Alert> : null}<div className="flex flex-wrap gap-2"><select aria-label="Chi nhánh xuất đơn" className="min-h-11 rounded-lg border p-2" value={branch} onChange={e => setBranch(e.target.value)}><option value="">Mọi chi nhánh</option>{branches.rows.map(b => <option key={String(b.id)} value={String(b.id)}>{b.name}</option>)}</select><select aria-label="Trạng thái đơn xuất" className="min-h-11 rounded-lg border p-2" value={status} onChange={e => setStatus(e.target.value)}><option value="">Mọi trạng thái</option>{['open', 'sent', 'preparing', 'ready', 'served', 'paid', 'void'].map(v => <option key={v}>{v}</option>)}</select><Button disabled={!client?.exportOrders} onClick={async () => { try {
    const blob = await client!.exportOrders!({ ...branch ? { branch_id: branch } : {}, ...status ? { status } : {} });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'orders.xlsx';
    a.click();
    URL.revokeObjectURL(url);
}
catch {
    setError('Không thể xuất Excel.');
} }}>Xuất Excel (tối đa 10.000 đơn)</Button></div><DataWorkspace module="order" exportable columns={[{ key: 'branch_id', label: 'Chi nhánh' }, { key: 'table_label', label: 'Bàn' }, { key: 'status', label: 'Trạng thái' }, { key: 'total_vnd', label: 'Tổng tiền' }, { key: 'created_at', label: 'Tạo lúc' }]} actions={(row, refresh) => <Button variant="outline" onClick={async () => { const to = window.prompt('Trạng thái đích (giữ trạng thái hiện tại để ghi nhận rà soát)', String(row.status)); if (!to)
    return; const reason = window.prompt('Lý do xử lý (tối thiểu 3 ký tự)'); if (!reason)
    return; try {
    await (client ?? (() => { throw new Error('Chưa kết nối dịch vụ.'); })()).action('admin_transition_order', { p_order: row.id, p_to: to, p_reason: reason, p_expected_version: row.version });
    await refresh();
}
catch {
    setError('Thao tác bị từ chối: kiểm tra trạng thái, phiên bản và các ràng buộc thanh toán.');
} }}>Xử lý có audit</Button>}/></div>; }
