import { useState } from 'react';
import { useAuth } from '../../auth/auth-context';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Alert } from '../../components/ui/alert';
import { useInventory } from '../inventory/inventory-context';
import { useWorkspace } from './WorkspacePrimitives';
import { validateWasteInput } from '../inventory/inventory-rules';
export function StaffWaste() {
    const { client } = useInventory();
    const { state } = useAuth();
    const { data } = useWorkspace('inventory');
    const items = data.rows;
    const [item, setItem] = useState('');
    const [qty, setQty] = useState('');
    const [reason, setReason] = useState('');
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    return <form className="max-w-lg space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setMessage(''); try {
        const problem = validateWasteInput({ itemId: item, qtyBase: Number(qty), reason });
        if (!problem.valid)
            throw new Error(problem.error);
        await client.recordWaste({ branchId: state.profile?.branchId ?? '', itemId: item, qtyBase: Number(qty), reason });
        setMessage('Đã ghi nhận hao hụt.');
        setQty('');
    }
    catch {
        setMessage('Không thể ghi hao hụt. Kiểm tra quyền và số lượng.');
    }
    finally {
        setBusy(false);
    } }}>{message ? <Alert>{message}</Alert> : null}<label className="block space-y-1">Nguyên liệu<select required value={item} onChange={e => setItem(e.target.value)} className="min-h-11 w-full rounded-lg border bg-card p-2"><option value="">Chọn nguyên liệu</option>{items.map(i => <option key={String(i.id)} value={String(i.id)}>{i.name} ({i.base_unit})</option>)}</select></label><label className="block space-y-1">Số lượng<Input required type="number" min="0.001" step="any" value={qty} onChange={e => setQty(e.target.value)}/></label><label className="block space-y-1">Lý do<Input required minLength={3} maxLength={300} value={reason} onChange={e => setReason(e.target.value)}/></label><Button disabled={busy || !item}>Ghi nhận hao hụt</Button></form>;
}
