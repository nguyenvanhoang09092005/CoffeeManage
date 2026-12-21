import { useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../auth/auth-context';
import { useTableBoard } from '../../features/floorplan/use-floorplan';
import { FloorplanCanvas } from '../../features/floorplan/FloorplanCanvas';
import { WorkspaceFrame } from '../../features/workspaces/WorkspacePrimitives';
export default function StaffFloorplanPage() {
    const { state } = useAuth();
    const [zoneId, setZoneId] = useState('');
    const [selected, setSelected] = useState('');
    const board = useTableBoard(state.profile?.branchId ?? '', [], 0);
    const snapshot = board.snapshot;
    const zone = snapshot?.zones.find(z => z.id === zoneId) ?? snapshot?.zones[0];
    return <WorkspaceFrame title="Sơ đồ phục vụ" description="Xem vị trí bàn và chọn bàn để phục vụ. Bố cục chỉ đọc."><div className="flex flex-wrap gap-2">{snapshot?.zones.map(z => <button className="min-h-11 rounded-lg border px-4" key={z.id} onClick={() => setZoneId(z.id)}>{z.name}</button>)}</div>{zone ? <FloorplanCanvas zone={zone} tables={snapshot?.tables.filter(t => t.zoneId === zone.id) ?? []} decor={snapshot?.decor.filter(d => d.zoneId === zone.id) ?? []} statusByTableId={board.statusByTableId} selectedIds={new Set(selected ? [selected] : [])} onSelect={table => setSelected(table.id)}/> : <p className="p-6 text-sm">Chưa có sơ đồ bàn.</p>}<Link to={selected ? `/staff/order?table=${encodeURIComponent(selected)}` : '/staff/order'} className="inline-flex min-h-11 items-center rounded-lg bg-primary px-5 text-on-primary">Phục vụ bàn đã chọn</Link></WorkspaceFrame>;
}
