import { useWorkspaceClient } from './workspace-client';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { DataWorkspace } from './WorkspacePrimitives';
import OrderEntry from '../../pages/OrderPage';
export function ManagerOrders() { const [open, setOpen] = useState(false); const client = useWorkspaceClient(); const [message, setMessage] = useState(''); return <div className="space-y-4">{message ? <p role="alert">{message}</p> : null}<Button onClick={() => setOpen(true)}>Tạo đơn hộ</Button><DataWorkspace module="order" columns={[{ key: 'table_label', label: 'Bàn' }, { key: 'status', label: 'Trạng thái' }, { key: 'total_vnd', label: 'Tổng tiền' }, { key: 'created_at', label: 'Tạo lúc' }]} actions={(row, refresh) => <Button variant="outline" onClick={async () => { const amount = window.prompt('Số tiền giảm (VND nguyên)'); if (amount === null)
    return; const reason = window.prompt('Lý do giảm giá'); if (!reason)
    return; try {
    await (client ?? (() => { throw new Error('Chưa kết nối dịch vụ.'); })()).action('apply_order_discount', { p_order: row.id, p_version: row.version, p_discount: Number(amount), p_reason: reason });
    await refresh();
}
catch {
    setMessage('Không thể giảm giá: kiểm tra hạn mức và phiên bản đơn.');
} }}>Giảm giá trong hạn mức</Button>}/>{open ? <div role="dialog" aria-modal="true" aria-label="Tạo đơn hộ" className="fixed inset-0 z-50 overflow-y-auto bg-background p-4 pb-24"><Button variant="outline" onClick={() => setOpen(false)}>Đóng tạo đơn</Button><OrderEntry embedded/></div> : null}</div>; }
