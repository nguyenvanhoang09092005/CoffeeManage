import { useState } from 'react';
import { useWorkspace } from './WorkspacePrimitives';
import { useWorkspaceClient } from './workspace-client';
import { Button } from '../../components/ui/button';
import MenuEditor from '../../pages/MenuManagePage';
export function AdminBranchMenu() { const { data } = useWorkspace('branches'); const [branch, setBranch] = useState(''); const [target, setTarget] = useState(''); const [message, setMessage] = useState(''); const client = useWorkspaceClient(); const current = branch || String(data.rows[0]?.id ?? ''); return <div className="space-y-4"><label className="block space-y-1">Chi nhánh<select className="min-h-11 w-full max-w-sm rounded-lg border bg-card px-3" value={current} onChange={e => setBranch(e.target.value)}>{data.rows.map(r => <option key={String(r.id)} value={String(r.id)}>{r.name}</option>)}</select></label><form className="flex flex-wrap gap-2" onSubmit={async (e) => { e.preventDefault(); try {
    await (client ?? (() => { throw new Error('Chưa kết nối dịch vụ.'); })()).action('clone_branch_menu', { p_source: current, p_target: target });
    setMessage('Đã nhân bản các món chưa có ở chi nhánh đích.');
}
catch {
    setMessage('Không thể nhân bản menu.');
} }}><select aria-label="Chi nhánh đích nhân bản" className="min-h-11 rounded-lg border p-2" value={target} onChange={e => setTarget(e.target.value)} required><option value="">Chọn chi nhánh đích</option>{data.rows.filter(r => r.id !== current).map(r => <option key={String(r.id)} value={String(r.id)}>{r.name}</option>)}</select><Button disabled={!target}>Nhân bản menu</Button></form>{message ? <p role="status">{message}</p> : null}{current ? <MenuEditor key={current} branchOverride={current}/> : null}</div>; }
