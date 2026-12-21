import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlignHorizontalJustifyStart, AlignVerticalJustifyStart, Copy, Plus, Redo2, RotateCw, Save, Trash2, Undo2 } from 'lucide-react';
import { useAuth } from '../auth/auth-context';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { PageContainer, PageHeader } from '../layouts/PageLayout';
import { useOperations } from '../features/operations/operations-context';
import { useAdminUsers } from '../features/admin-users/api-admin-users-client';
import type { OrderRecord } from '../features/operations/types';
import { useRealtimeDomain } from '../realtime/RealtimeProvider';
import { FloorplanCanvas } from '../features/floorplan/FloorplanCanvas';
import { useFloorplan, useTableBoard, writeCachedFloorplan } from '../features/floorplan/use-floorplan';
import { DECOR_KIND_LABELS, TABLE_SHAPE_LABELS, type CafeTable, type FloorDecor, type FloorDecorKind, type FloorZone, type LayoutDecorInput, type LayoutTableInput, type TableShape } from '../features/floorplan/types';

type DraftTable = LayoutTableInput & { draftId: string };
type DraftDecor = LayoutDecorInput & { draftId: string };
type Draft = { tables: DraftTable[]; decor: DraftDecor[] };

function newId() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `draft-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function fromTable(table: CafeTable): DraftTable {
  return { ...table, draftId: table.id };
}

function fromDecor(item: FloorDecor): DraftDecor {
  return { ...item, draftId: item.id };
}

const OPEN_STATUSES: OrderRecord['status'][] = ['open', 'sent', 'preparing', 'ready', 'served'];
const EMPTY_ZONES: FloorZone[] = [];

export default function FloorplanManagePage() {
  const { state } = useAuth();
  const { client } = useOperations();
  const adminUsers = useAdminUsers();
  const queryClient = useQueryClient();
  const profileBranchId = state.profile?.branchId ?? '';
  const isAdmin = state.profile?.role === 'admin';
  const [adminBranchId, setAdminBranchId] = useState('');
  const branchesQuery = useQuery({
    queryKey: ['floorplan-branches'],
    enabled: isAdmin,
    staleTime: 60_000,
    queryFn: () => adminUsers.listBranches(),
  });
  const branchId = isAdmin ? adminBranchId || profileBranchId : profileBranchId;
  useEffect(() => {
    if (isAdmin && !profileBranchId && !adminBranchId && branchesQuery.data?.[0]) {
      setAdminBranchId(branchesQuery.data[0].id);
    }
  }, [adminBranchId, branchesQuery.data, isAdmin, profileBranchId]);
  const floorplanQuery = useFloorplan(branchId);
  const snapshot = floorplanQuery.data ?? null;
  const [zoneId, setZoneId] = useState('');
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState<Draft>({ tables: [], decor: [] });
  const [history, setHistory] = useState<Draft[]>([]);
  const [future, setFuture] = useState<Draft[]>([]);
  const [zoneName, setZoneName] = useState('');
  const [bulkPrefix, setBulkPrefix] = useState('Bàn ');
  const [bulkStart, setBulkStart] = useState('1');
  const [bulkCount, setBulkCount] = useState('8');
  const [bulkSeats, setBulkSeats] = useState('4');
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const zones = snapshot?.zones ?? EMPTY_ZONES;
  const activeZone = zones.find((zone) => zone.id === zoneId) ?? zones[0] ?? null;

  useEffect(() => {
    if (!zones.some((zone) => zone.id === zoneId)) setZoneId(zones[0]?.id ?? '');
  }, [zoneId, zones]);

  const ordersQuery = useQuery<OrderRecord[]>({
    queryKey: ['floorplan-live-orders', branchId],
    enabled: Boolean(branchId),
    staleTime: 10_000,
    queryFn: () => client.listOrders(branchId, OPEN_STATUSES),
  });
  useRealtimeDomain('ops', (events) => {
    if (events.some((event) => event.table === 'orders')) {
      void queryClient.invalidateQueries({ queryKey: ['floorplan-live-orders', branchId] });
    }
  }, Boolean(branchId));
  const board = useTableBoard(branchId, ordersQuery.data ?? [], ordersQuery.dataUpdatedAt);

  useEffect(() => {
    if (!activeZone || dirty) return;
    setDraft({
      tables: (snapshot?.tables ?? []).filter((table) => table.zoneId === activeZone.id).map(fromTable),
      decor: (snapshot?.decor ?? []).filter((item) => item.zoneId === activeZone.id).map(fromDecor),
    });
    setSelectedIds(new Set());
    setZoneName(activeZone.name);
  }, [activeZone, snapshot, dirty]);

  const renderedTables = useMemo<CafeTable[]>(() => draft.tables.map((table) => ({
    id: table.draftId,
    branchId,
    zoneId: activeZone?.id ?? '',
    name: table.name,
    seats: table.seats,
    shape: table.shape,
    width: table.width,
    height: table.height,
    posX: table.posX,
    posY: table.posY,
    rotation: table.rotation,
    color: table.color,
    badgeLabel: table.badgeLabel,
    isLocked: table.isLocked,
    sortOrder: table.sortOrder,
    version: 1,
  })), [activeZone?.id, branchId, draft.tables]);

  function updateDraft(change: (current: Draft) => Draft, record = true) {
    setDraft((current) => {
      if (record) {
        setHistory((items) => [...items.slice(-39), current]);
        setFuture([]);
      }
      return change(current);
    });
    setDirty(true);
  }

  function applyUndo() {
    setHistory((items) => {
      const previous = items.at(-1);
      if (!previous) return items;
      setFuture((redo) => [draft, ...redo].slice(0, 40));
      setDraft(previous);
      setDirty(true);
      return items.slice(0, -1);
    });
  }

  function applyRedo() {
    setFuture((items) => {
      const next = items[0];
      if (!next) return items;
      setHistory((undo) => [...undo.slice(-39), draft]);
      setDraft(next);
      setDirty(true);
      return items.slice(1);
    });
  }

  function selectTable(table: CafeTable, multi: boolean) {
    setSelectedIds((current) => {
      if (!multi) return new Set([table.id]);
      const next = new Set(current);
      if (next.has(table.id)) next.delete(table.id); else next.add(table.id);
      return next;
    });
  }

  function addTable(name?: string, seats = 4, shape: TableShape = 'square') {
    const nextName = name ?? `Bàn ${draft.tables.length + 1}`;
    if (draft.tables.some((table) => table.name.trim().toLocaleLowerCase() === nextName.trim().toLocaleLowerCase())) {
      setFeedback({ kind: 'error', text: `Tên bàn “${nextName}” đã có trong khu vực.` });
      return;
    }
    const table: DraftTable = {
      id: null, draftId: newId(), name: nextName, seats, shape, width: shape === 'bar' ? 180 : 100, height: shape === 'bar' ? 60 : 90,
      posX: 40 + (draft.tables.length % 6) * 150, posY: 40 + Math.floor(draft.tables.length / 6) * 130,
      rotation: 0, color: null, badgeLabel: null, isLocked: false, sortOrder: draft.tables.length + 1,
    };
    updateDraft((current) => ({ ...current, tables: [...current.tables, table] }));
    setSelectedIds(new Set([table.draftId]));
    setFeedback(null);
  }

  function createBulk() {
    const start = Number.parseInt(bulkStart, 10);
    const count = Number.parseInt(bulkCount, 10);
    const seats = Number.parseInt(bulkSeats, 10);
    if (!Number.isInteger(start) || start < 1 || !Number.isInteger(count) || count < 1 || count > 50 || !Number.isInteger(seats) || seats < 1 || seats > 50) {
      setFeedback({ kind: 'error', text: 'Số bắt đầu, số bàn (1–50) và số ghế (1–50) chưa hợp lệ.' });
      return;
    }
    const existing = new Set(draft.tables.map((table) => table.name.trim().toLocaleLowerCase()));
    const additions: DraftTable[] = [];
    for (let i = start; i < start + count; i += 1) {
      const name = `${bulkPrefix}${i}`.trim();
      if (existing.has(name.toLocaleLowerCase())) continue;
      existing.add(name.toLocaleLowerCase());
      const slot = draft.tables.length + additions.length;
      additions.push({ id: null, draftId: newId(), name, seats, shape: 'square', width: 100, height: 90, posX: 40 + (slot % 6) * 150, posY: 40 + Math.floor(slot / 6) * 130, rotation: 0, color: null, badgeLabel: null, isLocked: false, sortOrder: slot + 1 });
    }
    if (additions.length) updateDraft((current) => ({ ...current, tables: [...current.tables, ...additions] }));
    setFeedback({ kind: 'success', text: additions.length ? `Đã xếp ${additions.length} bàn nháp. Bấm Lưu để áp dụng.` : 'Các tên bàn này đã tồn tại.' });
  }

  function duplicateSelected() {
    const source = draft.tables.find((table) => selectedIds.has(table.draftId));
    if (!source) return;
    const copy: DraftTable = { ...source, id: null, draftId: newId(), name: `${source.name} (bản sao)`, posX: source.posX + (activeZone?.gridSize ?? 20) * 2, posY: source.posY + (activeZone?.gridSize ?? 20) * 2, sortOrder: draft.tables.length + 1 };
    updateDraft((current) => ({ ...current, tables: [...current.tables, copy] }));
    setSelectedIds(new Set([copy.draftId]));
  }

  function alignSelected(axis: 'x' | 'y') {
    const selected = draft.tables.filter((table) => selectedIds.has(table.draftId));
    if (selected.length < 2) return;
    const anchor = selected[0]!;
    updateDraft((current) => ({ ...current, tables: current.tables.map((table) => selectedIds.has(table.draftId) ? { ...table, ...(axis === 'x' ? { posX: anchor.posX } : { posY: anchor.posY }) } : table) }));
  }

  async function saveLayout() {
    if (!client.floorplan || !activeZone || !snapshot) return;
    try {
      const saved = await client.floorplan.saveZoneLayout({
        branchId,
        zoneId: activeZone.id,
        expectedVersion: activeZone.version,
        tables: draft.tables.map(({ draftId: _draftId, ...table }) => table),
        decor: draft.decor.map(({ draftId: _draftId, ...item }) => item),
      });
      const next = { ...snapshot, zones: snapshot.zones.map((zone) => zone.id === saved.zone.id ? saved.zone : zone), tables: [...snapshot.tables.filter((table) => table.zoneId !== saved.zone.id), ...saved.tables], decor: [...snapshot.decor.filter((item) => item.zoneId !== saved.zone.id), ...saved.decor] };
      queryClient.setQueryData(['floorplan', branchId], next);
      writeCachedFloorplan(branchId, next);
      if (client.broadcastBranchEvent) {
        void client.broadcastBranchEvent(branchId, { type: 'floorplan_updated', branchId, zoneId: saved.zone.id, version: saved.zone.version });
      }
      setDraft({ tables: saved.tables.map(fromTable), decor: saved.decor.map(fromDecor) });
      setDirty(false);
      setHistory([]);
      setFuture([]);
      setFeedback({ kind: 'success', text: 'Đã lưu sơ đồ khu vực.' });
    } catch (error) {
      setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'Không thể lưu sơ đồ bàn.' });
    }
  }

  function cancelEdit() {
    if (!activeZone) return;
    setDraft({ tables: (snapshot?.tables ?? []).filter((table) => table.zoneId === activeZone.id).map(fromTable), decor: (snapshot?.decor ?? []).filter((item) => item.zoneId === activeZone.id).map(fromDecor) });
    setDirty(false);
    setHistory([]);
    setFuture([]);
    setSelectedIds(new Set());
  }

  async function createZone() {
    const name = window.prompt('Tên khu vực mới (ví dụ: Tầng 2, Sân vườn):')?.trim();
    if (!name || !client.floorplan) return;
    try {
      const zone = await client.floorplan.createZone(branchId, { name, sortOrder: zones.length });
      await queryClient.invalidateQueries({ queryKey: ['floorplan', branchId] });
      if (client.broadcastBranchEvent) void client.broadcastBranchEvent(branchId, { type: 'floorplan_updated', branchId, zoneId: zone.id, version: zone.version });
      setZoneId(zone.id);
      setFeedback({ kind: 'success', text: `Đã tạo khu vực ${zone.name}.` });
    } catch (error) {
      setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'Không thể tạo khu vực.' });
    }
  }

  async function renameZone() {
    if (!activeZone || !client.floorplan || !zoneName.trim()) return;
    try {
      await client.floorplan.updateZone(activeZone.id, { name: zoneName.trim() });
      await queryClient.invalidateQueries({ queryKey: ['floorplan', branchId] });
      if (client.broadcastBranchEvent) void client.broadcastBranchEvent(branchId, { type: 'floorplan_updated', branchId, zoneId: activeZone.id, version: activeZone.version + 1 });
      setFeedback({ kind: 'success', text: 'Đã cập nhật tên khu vực.' });
    } catch (error) {
      setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'Không thể cập nhật khu vực.' });
    }
  }

  async function archiveZone() {
    if (!activeZone || !client.floorplan || zones.length < 2 || !window.confirm(`Lưu trữ khu vực “${activeZone.name}”?`)) return;
    try {
      await client.floorplan.archiveZone(activeZone.id);
      await queryClient.invalidateQueries({ queryKey: ['floorplan', branchId] });
      if (client.broadcastBranchEvent) void client.broadcastBranchEvent(branchId, { type: 'floorplan_updated', branchId, zoneId: activeZone.id, version: activeZone.version + 1 });
      setZoneId(zones.find((zone) => zone.id !== activeZone.id)?.id ?? '');
      setFeedback({ kind: 'success', text: `Đã lưu trữ khu vực ${activeZone.name}.` });
    } catch (error) {
      setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'Không thể lưu trữ khu vực.' });
    }
  }

  function addDecor(kind: FloorDecorKind) {
    const item: DraftDecor = { id: null, draftId: newId(), kind, label: null, posX: 60 + draft.decor.length * 35, posY: 30 + draft.decor.length * 25, width: kind === 'wall' ? 240 : 100, height: kind === 'wall' ? 18 : 50, rotation: 0, color: null, sortOrder: draft.decor.length };
    updateDraft((current) => ({ ...current, decor: [...current.decor, item] }));
  }

  function patchSelectedTable(draftId: string, patch: Partial<LayoutTableInput>) {
    updateDraft((current) => ({
      ...current,
      tables: current.tables.map((table) => table.draftId === draftId ? { ...table, ...patch } : table),
    }));
  }

  if (!branchId) return <PageContainer><Alert variant="destructive"><AlertDescription>Tài khoản chưa được gán chi nhánh.</AlertDescription></Alert></PageContainer>;

  return (
    <PageContainer size="full">
      <PageHeader title="Sơ đồ bàn" description="Quản lý khu vực, hình dạng bàn và bố trí phục vụ cho Order và Thu ngân." badge={<Badge variant="outline">{snapshot?.tables.length ?? 0} bàn</Badge>} actions={<>{isAdmin && <select aria-label="Chi nhánh sơ đồ bàn" value={branchId} onChange={(event) => { if (dirty && !window.confirm('Bỏ thay đổi chưa lưu và chuyển chi nhánh?')) return; setDirty(false); setAdminBranchId(event.target.value); setZoneId(''); }} className="min-h-11 min-w-48 rounded-lg border border-border bg-card px-3 text-sm">{(branchesQuery.data ?? []).map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select>}<Button type="button" variant={editing ? 'default' : 'outline'} onClick={() => { if (editing) { if (dirty && !window.confirm('Bỏ các thay đổi chưa lưu?')) return; cancelEdit(); } setEditing((value) => !value); }}>{editing ? 'Xem trực tiếp' : 'Chỉnh sửa'}</Button></>} />

      {feedback && <Alert variant={feedback.kind === 'error' ? 'destructive' : 'default'}><AlertDescription>{feedback.text}</AlertDescription></Alert>}
      {floorplanQuery.isLoading && !snapshot ? <p className="p-8 text-center text-sm text-muted-foreground">Đang tải sơ đồ…</p> : null}
      {!floorplanQuery.isLoading && zones.length === 0 ? <Card><CardContent className="p-8 text-center"><p className="mb-3 text-sm">Chi nhánh chưa có khu vực bàn.</p><Button type="button" onClick={() => void createZone()}>Tạo khu vực đầu tiên</Button></CardContent></Card> : null}

      {activeZone && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Card className="min-w-0">
            <CardHeader className="gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Khu vực sơ đồ bàn">
                  {zones.map((zone) => <button key={zone.id} type="button" role="tab" aria-selected={zone.id === activeZone.id} onClick={() => { if (dirty && !window.confirm('Bỏ các thay đổi chưa lưu?')) return; setDirty(false); setZoneId(zone.id); }} className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${zone.id === activeZone.id ? 'border-primary bg-primary text-on-primary' : 'border-border hover:bg-muted'}`}>{zone.name}</button>)}
                  {editing && <Button type="button" variant="outline" size="sm" onClick={() => void createZone()}><Plus className="h-4 w-4" />Khu vực</Button>}
                </div>
                {editing ? <div className="flex gap-2"><Button type="button" variant="outline" disabled={!history.length} aria-label="Hoàn tác" onClick={applyUndo}><Undo2 className="h-4 w-4" /></Button><Button type="button" variant="outline" disabled={!future.length} aria-label="Làm lại" onClick={applyRedo}><Redo2 className="h-4 w-4" /></Button></div> : <Badge variant="outline">Xem trực tiếp</Badge>}
              </div>
              {editing && <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3"><div className="min-w-40 flex-1"><Label htmlFor="floor-zone-name">Tên khu vực</Label><Input id="floor-zone-name" value={zoneName} onChange={(event) => setZoneName(event.target.value)} /></div><Button type="button" variant="outline" onClick={() => void renameZone()}>Đổi tên</Button><Button type="button" variant="outline" disabled={zones.length < 2} onClick={() => void archiveZone()}><Trash2 className="h-4 w-4" />Lưu trữ khu vực</Button></div>}
            </CardHeader>
            <CardContent>
              <FloorplanCanvas zone={activeZone} tables={editing ? renderedTables : (snapshot?.tables ?? []).filter((table) => table.zoneId === activeZone.id)} decor={editing ? draft.decor.map((item) => ({ id: item.draftId, branchId, zoneId: activeZone.id, kind: item.kind, label: item.label, posX: item.posX, posY: item.posY, width: item.width, height: item.height, rotation: item.rotation, color: item.color, sortOrder: item.sortOrder })) : (snapshot?.decor ?? []).filter((item) => item.zoneId === activeZone.id)} statusByTableId={board.statusByTableId} selectedIds={selectedIds} editable={editing} onSelect={(table, multi) => editing ? selectTable(table, multi) : undefined} onInteractionStart={() => { setHistory((items) => [...items.slice(-39), draft]); setFuture([]); }} onMove={(tableId, posX, posY) => updateDraft((current) => ({ ...current, tables: current.tables.map((table) => table.draftId === tableId ? { ...table, posX, posY } : table) }), false)} onResize={(tableId, width, height) => updateDraft((current) => ({ ...current, tables: current.tables.map((table) => table.draftId === tableId ? { ...table, width, height } : table) }), false)} onMoveDecor={(decorId, posX, posY) => updateDraft((current) => ({ ...current, decor: current.decor.map((item) => item.draftId === decorId ? { ...item, posX, posY } : item) }), false)} />
              {editing && <div className="mt-3 flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={cancelEdit}>Hủy</Button><Button type="button" disabled={!dirty} onClick={() => void saveLayout()}><Save className="h-4 w-4" />Lưu sơ đồ</Button></div>}
            </CardContent>
          </Card>

          {editing && <Card className="h-fit"><CardHeader><CardTitle className="text-base">Công cụ chỉnh sơ đồ</CardTitle></CardHeader><CardContent className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-2"><Button type="button" variant="outline" onClick={() => addTable()}><Plus className="h-4 w-4" />Thêm bàn</Button><Button type="button" variant="outline" disabled={!selectedIds.size} onClick={duplicateSelected}><Copy className="h-4 w-4" />Nhân bản</Button><Button type="button" variant="outline" disabled={selectedIds.size < 2} onClick={() => alignSelected('x')}><AlignHorizontalJustifyStart className="h-4 w-4" />Căn trái</Button><Button type="button" variant="outline" disabled={selectedIds.size < 2} onClick={() => alignSelected('y')}><AlignVerticalJustifyStart className="h-4 w-4" />Căn trên</Button></div>
            {selectedIds.size === 1 && (() => {
              const selected = draft.tables.find((table) => selectedIds.has(table.draftId));
              if (!selected) return null;
              return (
                <div className="flex flex-col gap-2 border-y border-border py-3">
                  <Label htmlFor="floor-table-name">Bàn đang chọn</Label>
                  <Input id="floor-table-name" value={selected.name} onChange={(event) => patchSelectedTable(selected.draftId, { name: event.target.value })} />
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label htmlFor="floor-table-seats">Số ghế</Label><Input id="floor-table-seats" type="number" min={1} max={50} value={selected.seats} onChange={(event) => patchSelectedTable(selected.draftId, { seats: Math.max(1, Math.min(50, Number(event.target.value) || 1)) })} /></div>
                    <div><Label htmlFor="floor-table-shape">Hình dạng</Label><select id="floor-table-shape" value={selected.shape} onChange={(event) => patchSelectedTable(selected.draftId, { shape: event.target.value as TableShape })} className="min-h-11 w-full rounded-lg border border-border bg-card px-2 text-xs">{Object.entries(TABLE_SHAPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
                    <div><Label htmlFor="floor-table-badge">Nhãn</Label><Input id="floor-table-badge" value={selected.badgeLabel ?? ''} maxLength={32} placeholder="Ví dụ: VIP" onChange={(event) => patchSelectedTable(selected.draftId, { badgeLabel: event.target.value || null })} /></div>
                    <div><Label htmlFor="floor-table-color">Màu</Label><Input id="floor-table-color" type="color" value={selected.color ?? '#A16207'} onChange={(event) => patchSelectedTable(selected.draftId, { color: event.target.value })} className="h-11 p-1" /></div>
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" className="flex-1" onClick={() => patchSelectedTable(selected.draftId, { rotation: (selected.rotation + 15) % 360 })}><RotateCw className="h-4 w-4" />Xoay 15°</Button>
                    <Button type="button" variant="destructive" className="flex-1" onClick={() => { updateDraft((current) => ({ ...current, tables: current.tables.filter((table) => table.draftId !== selected.draftId) })); setSelectedIds(new Set()); }}>Xóa bàn</Button>
                  </div>
                  <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={selected.isLocked} onChange={(event) => patchSelectedTable(selected.draftId, { isLocked: event.target.checked })} />Tạm khóa bàn</label>
                </div>
              );
            })()}
            <div className="flex flex-col gap-2 border-t border-border pt-3"><p className="text-sm font-semibold">Thêm nhanh nhiều bàn</p><div className="grid grid-cols-2 gap-2"><div><Label htmlFor="bulk-prefix">Tiền tố</Label><Input id="bulk-prefix" value={bulkPrefix} onChange={(event) => setBulkPrefix(event.target.value)} /></div><div><Label htmlFor="bulk-start">Từ số</Label><Input id="bulk-start" type="number" value={bulkStart} onChange={(event) => setBulkStart(event.target.value)} /></div><div><Label htmlFor="bulk-count">Số bàn</Label><Input id="bulk-count" type="number" value={bulkCount} onChange={(event) => setBulkCount(event.target.value)} /></div><div><Label htmlFor="bulk-seats">Ghế/bàn</Label><Input id="bulk-seats" type="number" value={bulkSeats} onChange={(event) => setBulkSeats(event.target.value)} /></div></div><Button type="button" variant="outline" onClick={createBulk}>Xếp bàn vào sơ đồ</Button></div>
            <div className="flex flex-col gap-2 border-t border-border pt-3"><p className="text-sm font-semibold">Phần tử trang trí</p><div className="grid grid-cols-3 gap-1.5">{(['wall', 'door', 'counter', 'plant'] as FloorDecorKind[]).map((kind) => <Button key={kind} type="button" size="sm" variant="outline" onClick={() => addDecor(kind)}>{DECOR_KIND_LABELS[kind]}</Button>)}</div><div className="flex flex-col gap-1">{draft.decor.map((item) => <button key={item.draftId} type="button" onClick={() => updateDraft((current) => ({ ...current, decor: current.decor.filter((decor) => decor.draftId !== item.draftId) }))} className="min-h-9 rounded border border-border px-2 text-left text-xs hover:bg-muted">{DECOR_KIND_LABELS[item.kind]} · bấm để bỏ</button>)}</div></div>
            <div className="text-xs text-muted-foreground">{draft.tables.length} bàn · {draft.decor.length} phần tử · thay đổi chỉ được gửi khi bấm Lưu.</div>
          </CardContent></Card>}
        </div>
      )}
    </PageContainer>
  );
}
