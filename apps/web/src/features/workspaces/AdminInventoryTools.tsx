import { useState } from 'react';
import { useWorkspace, DataWorkspace } from './WorkspacePrimitives';
import { useWorkspaceClient } from './workspace-client';
import { Input } from '../../components/ui/input';
import { Button } from '../../components/ui/button';
export function AdminInventoryTools() {
    const { data } = useWorkspace('branches');
    const client = useWorkspaceClient();
    const [branch, setBranch] = useState('');
    const current = branch || String(data.rows[0]?.id ?? '');
    const { data: menuData } = useWorkspace('menu', current || undefined);
    const { data: ingredients } = useWorkspace('inventory', current || undefined);
    const [supplier, setSupplier] = useState<string | null>(null);
    const [name, setName] = useState('');
    const [contact, setContact] = useState('');
    const [phone, setPhone] = useState('');
    const [menu, setMenu] = useState('');
    const [lines, setLines] = useState([{ item_id: '', qty_base: 1 }]);
    const [message, setMessage] = useState('');
    return <div className="space-y-5"><h2 className="font-semibold">Nhà cung cấp & định mức công thức</h2>{message ? <p role="status">{message}</p> : null}<label className="block space-y-2">Chi nhánh<select className="min-h-11 rounded-lg border p-2" value={current} onChange={e => { setBranch(e.target.value); setMenu(''); setSupplier(null); setLines([{ item_id: '', qty_base: 1 }]); }}>{data.rows.map(r => <option key={String(r.id)} value={String(r.id)}>{r.name}</option>)}</select></label>
 <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); try {
        await (client ?? (() => { throw new Error('Chưa kết nối dịch vụ.'); })()).action('save_inventory_supplier', { p_id: supplier, p_branch: current, p_name: name, p_contact: contact, p_phone: phone });
        setName('');
        setSupplier(null);
        setMessage('Đã lưu nhà cung cấp.');
    }
    catch {
        setMessage('Không thể lưu nhà cung cấp.');
    } }}><label>Tên nhà cung cấp<Input required maxLength={120} value={name} onChange={e => setName(e.target.value)}/></label><label>Người liên hệ<Input maxLength={100} value={contact} onChange={e => setContact(e.target.value)}/></label><label>Điện thoại<Input maxLength={30} value={phone} onChange={e => setPhone(e.target.value)}/></label><Button disabled={!current}>{supplier ? 'Lưu nhà cung cấp' : 'Thêm nhà cung cấp'}</Button></form>
 <DataWorkspace module="suppliers" columns={[{ key: 'name', label: 'Nhà cung cấp' }, { key: 'branch_id', label: 'Chi nhánh' }, { key: 'contact_name', label: 'Liên hệ' }]} actions={row => <Button variant="outline" onClick={() => { setSupplier(String(row.id)); setBranch(String(row.branch_id)); setName(String(row.name)); setContact(String(row.contact_name ?? '')); setPhone(String(row.phone ?? '')); }}>Sửa nhà cung cấp</Button>}/>
 <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); try {
        await (client ?? (() => { throw new Error('Chưa kết nối dịch vụ.'); })()).action('save_inventory_recipe', { p_menu: menu, p_lines: lines });
        setMessage('Đã lưu định mức công thức.');
    }
    catch {
        setMessage('Không thể lưu: kiểm tra nguyên liệu và số lượng định mức.');
    } }}><label className="block space-y-1">Món trong thực đơn<select required className="min-h-11 w-full rounded-lg border p-2" value={menu} onChange={e => setMenu(e.target.value)}><option value="">Chọn món</option>{menuData.rows.filter(r => r.branch_id === current).map(r => <option key={String(r.id)} value={String(r.id)}>{r.name}</option>)}</select></label>
 {lines.map((line, i) => <div className="flex flex-wrap items-end gap-2" key={i}><label className="min-w-40 flex-1">Nguyên liệu<select required className="min-h-11 w-full rounded-lg border p-2" value={line.item_id} onChange={e => setLines(prev => prev.map((v, j) => j === i ? { ...v, item_id: e.target.value } : v))}><option value="">Chọn nguyên liệu</option>{ingredients.rows.map(r => <option key={String(r.id)} value={String(r.id)}>{r.name} ({r.base_unit})</option>)}</select></label><label>Số lượng gốc<Input required type="number" min="0.001" step="any" value={line.qty_base} onChange={e => setLines(prev => prev.map((v, j) => j === i ? { ...v, qty_base: Number(e.target.value) } : v))}/></label><Button type="button" variant="outline" disabled={lines.length === 1} onClick={() => setLines(prev => prev.filter((_, j) => j !== i))}>Bỏ dòng</Button></div>)}
 <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={lines.length >= 100} onClick={() => setLines(prev => [...prev, { item_id: '', qty_base: 1 }])}>Thêm nguyên liệu</Button><Button disabled={!menu}>Lưu công thức</Button></div></form></div>;
}
