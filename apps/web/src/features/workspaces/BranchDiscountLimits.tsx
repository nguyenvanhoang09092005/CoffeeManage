import { useState } from 'react';
import { DataWorkspace } from './WorkspacePrimitives';
import { useWorkspaceClient } from './workspace-client';
import { Button } from '../../components/ui/button';
export function BranchDiscountLimits() { const client = useWorkspaceClient(); const [message, setMessage] = useState(''); return <div className="space-y-3"><h2 className="font-semibold">Hạn mức giảm giá của quản lý (VND)</h2>{message ? <p role="status">{message}</p> : null}<DataWorkspace module="branches" columns={[{ key: 'name', label: 'Chi nhánh' }, { key: 'manager_discount_limit_vnd', label: 'Hạn mức' }]} actions={(row, refresh) => <Button variant="outline" onClick={async () => { const value = window.prompt('Hạn mức VND nguyên, 0 để tắt quyền giảm giá', String(row.manager_discount_limit_vnd ?? 0)); if (value === null)
    return; try {
    await (client ?? (() => { throw new Error('Chưa kết nối dịch vụ.'); })()).action('set_branch_discount_limit', { p_branch: row.id, p_limit: Number(value) });
    await refresh();
}
catch {
    setMessage('Không thể lưu hạn mức.');
} }}>Đổi hạn mức</Button>}/></div>; }
