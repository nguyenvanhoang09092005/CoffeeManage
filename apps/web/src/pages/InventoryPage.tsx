import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/auth-context';
import { useRealtimeTables } from '../realtime/RealtimeProvider';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { useInventory } from '../features/inventory/inventory-context';
import {
  ADMIN_VARIANCE_THRESHOLD_VND,
  computeStockAlerts,
  evaluateStocktakePreview,
  formatVnd,
  getTodayVietnamIso,
  validateReceiveLine,
  validateWasteInput,
} from '../features/inventory/inventory-rules';
import type { InventorySnapshot, StocktakeRecord } from '../features/inventory/types';

type TabKey = 'stock' | 'po' | 'waste' | 'stocktake';

const EMPTY_SNAPSHOT: InventorySnapshot = {
  items: [],
  conversions: [],
  suppliers: [],
  levels: [],
  batches: [],
  purchaseOrders: [],
  stocktakes: [],
  movements: [],
};

const MOVEMENT_LABELS: Record<string, string> = {
  in: 'Nhập PO',
  out_sale: 'Xuất bán',
  in_void: 'Hoàn đơn hủy',
  waste: 'Hao hụt',
  transfer_out: 'Chuyển đi',
  transfer_in: 'Nhận chuyển',
  adjust: 'Kiểm kê',
};

export interface InventoryPageProps {
  todayIso?: string;
}

export default function InventoryPage({ todayIso }: InventoryPageProps) {
  const { state } = useAuth();
  const { client } = useInventory();
  const profile = state.profile;
  const role = profile?.role ?? 'staff';
  const branchId = profile?.branchId ?? '';
  const isAdmin = role === 'admin';
  const isManagerUp = role === 'admin' || role === 'manager';

  const [tab, setTab] = useState<TabKey>('stock');
  const [snapshot, setSnapshot] = useState<InventorySnapshot>(EMPTY_SNAPSHOT);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  // PO receive state
  const [selectedPoId, setSelectedPoId] = useState('');
  const [receiveLineId, setReceiveLineId] = useState('');
  const [receiveQty, setReceiveQty] = useState('');
  const [receiveCost, setReceiveCost] = useState('');
  const [receiveExpiry, setReceiveExpiry] = useState('');
  const [receiveLot, setReceiveLot] = useState('');
  const [receiveNote, setReceiveNote] = useState('');

  // Quick create PO state
  const [newPoSupplierId, setNewPoSupplierId] = useState('');
  const [newPoItemId, setNewPoItemId] = useState('');
  const [newPoUnit, setNewPoUnit] = useState('');
  const [newPoQty, setNewPoQty] = useState('');
  const [newPoCost, setNewPoCost] = useState('');

  // Waste state
  const [wasteItemId, setWasteItemId] = useState('');
  const [wasteQty, setWasteQty] = useState('');
  const [wasteReason, setWasteReason] = useState('');

  // Stocktake state
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [stocktakeNote, setStocktakeNote] = useState('');

  const effectiveToday = todayIso ?? getTodayVietnamIso();

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await client.listSnapshot(isAdmin ? undefined : branchId || undefined);
      setSnapshot(data);
      setWasteItemId((prev) => prev || data.items[0]?.id || '');
      setNewPoSupplierId((prev) => prev || data.suppliers[0]?.id || '');
      setNewPoItemId((prev) => prev || data.items[0]?.id || '');
      setNewPoUnit((prev) => prev || data.items[0]?.baseUnit || '');
      const openPo = data.purchaseOrders.find(
        (po) => po.status === 'ordered' || po.status === 'partial',
      );
      if (openPo) {
        setSelectedPoId((prev) => prev || openPo.id);
        const firstLine = openPo.lines[0];
        if (firstLine) {
          setReceiveLineId((prev) => prev || firstLine.id);
          setReceiveCost((prev) => prev || String(firstLine.unitCostVnd));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu kho.');
    } finally {
      setLoading(false);
      setLastUpdatedAt(new Date().toISOString());
    }
  }, [branchId, client, isAdmin]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useRealtimeTables('ops', ['stock_levels', 'stock_shortages', 'purchase_orders', 'stocktakes'], () => void refresh(), Boolean(branchId) || isAdmin);

  const itemById = useMemo(
    () => new Map(snapshot.items.map((item) => [item.id, item])),
    [snapshot.items],
  );
  const levelByItem = useMemo(
    () => new Map(snapshot.levels.map((level) => [level.itemId, level])),
    [snapshot.levels],
  );
  const supplierById = useMemo(
    () => new Map(snapshot.suppliers.map((sup) => [sup.id, sup])),
    [snapshot.suppliers],
  );
  const batchesByItem = useMemo(() => {
    const map = new Map<string, InventorySnapshot['batches']>();
    for (const batch of snapshot.batches) {
      const list = map.get(batch.itemId);
      if (list) list.push(batch);
      else map.set(batch.itemId, [batch]);
    }
    return map;
  }, [snapshot.batches]);

  const alerts = useMemo(
    () => computeStockAlerts(snapshot.items, snapshot.levels, snapshot.batches, effectiveToday),
    [snapshot.items, snapshot.levels, snapshot.batches, effectiveToday],
  );

  const openPOs = useMemo(
    () => snapshot.purchaseOrders.filter((po) => po.status === 'ordered' || po.status === 'partial'),
    [snapshot.purchaseOrders],
  );

  const selectedPo = useMemo(
    () => openPOs.find((po) => po.id === selectedPoId) ?? openPOs[0] ?? null,
    [openPOs, selectedPoId],
  );

  const stocktakeEntries = useMemo(() => {
    return snapshot.items
      .filter((item) => counts[item.id] !== undefined && counts[item.id] !== '')
      .map((item) => ({
        itemId: item.id,
        countedQty: Number(counts[item.id]),
      }))
      .filter((e) => Number.isFinite(e.countedQty) && e.countedQty >= 0);
  }, [counts, snapshot.items]);

  const stocktakePreview = useMemo(
    () => evaluateStocktakePreview(stocktakeEntries, snapshot.levels),
    [stocktakeEntries, snapshot.levels],
  );

  async function handleReceiveSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!selectedPo) {
      setError('Không có đơn đặt hàng (PO) đang chờ nhận.');
      return;
    }
    const lineId = receiveLineId || selectedPo.lines[0]?.id || '';
    const qty = Number(receiveQty);
    const cost = Number(receiveCost);
    const check = validateReceiveLine({ poLineId: lineId, qtyReceived: qty, unitCostVnd: cost });
    if (!check.valid) {
      setError(check.error ?? 'Dữ liệu nhập hàng không hợp lệ.');
      return;
    }
    setBusy(true);
    try {
      await client.receiveGoods({
        poId: selectedPo.id,
        note: receiveNote.trim() || null,
        lines: [
          {
            poLineId: lineId,
            qtyReceived: qty,
            unitCostVnd: cost,
            expiryDate: receiveExpiry || null,
            lotCode: receiveLot.trim() || null,
          },
        ],
      });
      setReceiveQty('');
      setReceiveLot('');
      setReceiveNote('');
      setNotice('Đã nhập hàng và cập nhật tồn kho & giá vốn bình quân.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nhập hàng thất bại.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreatePo(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const qty = Number(newPoQty);
    const cost = Number(newPoCost);
    if (!newPoSupplierId || !newPoItemId || !Number.isFinite(qty) || qty <= 0 || !Number.isInteger(cost) || cost < 0) {
      setError('Vui lòng nhập đầy đủ nhà cung cấp, nguyên liệu, số lượng (>0) và đơn giá VND.');
      return;
    }
    const item = itemById.get(newPoItemId);
    setBusy(true);
    try {
      await client.createPurchaseOrder({
        branchId: item?.branchId || branchId,
        supplierId: newPoSupplierId,
        lines: [
          {
            itemId: newPoItemId,
            unitName: newPoUnit.trim() || item?.baseUnit || 'g',
            qtyOrdered: qty,
            unitCostVnd: cost,
          },
        ],
      });
      setNewPoQty('');
      setNewPoCost('');
      setNotice('Đã tạo đơn đặt hàng (PO) mới.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tạo PO thất bại.');
    } finally {
      setBusy(false);
    }
  }

  async function handleWasteSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const check = validateWasteInput({
      itemId: wasteItemId,
      qtyBase: Number(wasteQty),
      reason: wasteReason,
    });
    if (!check.valid) {
      setError(check.error ?? 'Dữ liệu hao hụt không hợp lệ.');
      return;
    }
    setBusy(true);
    try {
      await client.recordWaste({
        itemId: wasteItemId,
        qtyBase: Number(wasteQty),
        reason: wasteReason.trim(),
        branchId: itemById.get(wasteItemId)?.branchId || branchId || null,
      });
      setWasteQty('');
      setWasteReason('');
      setNotice('Đã ghi nhận hao hụt theo thứ tự FEFO.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ghi nhận hao hụt thất bại.');
    } finally {
      setBusy(false);
    }
  }

  async function handleStocktakeSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (stocktakeEntries.length === 0) {
      setError('Nhập ít nhất 1 số lượng thực đếm để tạo phiếu kiểm kê.');
      return;
    }
    setBusy(true);
    try {
      await client.createStocktake({
        branchId: branchId || snapshot.items[0]?.branchId || '',
        note: stocktakeNote.trim() || null,
        lines: stocktakeEntries,
      });
      setCounts({});
      setStocktakeNote('');
      setNotice(
        stocktakePreview.adminRequired
          ? 'Đã tạo phiếu kiểm kê — chênh lệch vượt ngưỡng 500.000đ, chờ Admin duyệt.'
          : 'Đã tạo phiếu kiểm kê chờ Quản lý duyệt.',
      );
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tạo phiếu kiểm kê thất bại.');
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveStocktake(st: StocktakeRecord, approve: boolean) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await client.approveStocktake({
        stocktakeId: st.id,
        approve,
        note: approve ? 'Đã duyệt điều chỉnh kiểm kê' : 'Từ chối phiếu kiểm kê',
      });
      setNotice(approve ? 'Đã duyệt kiểm kê và cập nhật tồn kho.' : 'Đã từ chối phiếu kiểm kê.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xử lý duyệt kiểm kê thất bại.');
    } finally {
      setBusy(false);
    }
  }

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'stock', label: 'Tồn kho & Cảnh báo' },
    ...(isManagerUp ? [{ key: 'po' as const, label: 'Nhập hàng (PO)' }] : []),
    { key: 'waste', label: 'Hao hụt' },
    { key: 'stocktake', label: 'Kiểm kê' },
  ];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-foreground">Kho nguyên liệu</h1>
          <p className="text-sm text-muted-foreground">
            Xuất FEFO, giá vốn bình quân gia quyền, tự trừ khi đơn thanh toán (paid).
          </p>
        </div>
        <span className="text-xs text-muted-foreground">
          Tự cập nhật qua Realtime/fallback · {lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleTimeString('vi-VN') : 'chưa có mốc'}
        </span>
      </div>

      <div role="tablist" aria-label="Phân hệ kho" className="flex flex-wrap gap-2">
        {tabs.map((item) => (
          <Button
            key={item.key}
            role="tab"
            type="button"
            aria-selected={tab === item.key}
            variant={tab === item.key ? 'default' : 'outline'}
            onClick={() => {
              setTab(item.key);
              setError(null);
              setNotice(null);
            }}
          >
            {item.label}
          </Button>
        ))}
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {notice ? (
        <Alert>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}

      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải dữ liệu kho...</p>
      ) : null}

      {!loading && tab === 'stock' ? (
        <div className="flex flex-col gap-4">
          {alerts.lowStock.length > 0 ? (
            <Alert variant="warning">
              <AlertDescription>
                <p className="font-semibold">
                  Cảnh báo dưới mức tối thiểu ({alerts.lowStock.length} nguyên liệu):
                </p>
                <ul className="mt-1 list-disc pl-5">
                  {alerts.lowStock.map((a) => (
                    <li key={a.itemId}>
                      {a.itemName}: còn {a.qtyBase} {a.baseUnit} (tối thiểu {a.minQty} {a.baseUnit})
                    </li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}

          {alerts.expiringBatches.length > 0 ? (
            <Alert variant="destructive">
              <AlertDescription>
                <p className="font-semibold">
                  Cảnh báo lô sắp hết hạn / hết hạn FEFO ({alerts.expiringBatches.length} lô):
                </p>
                <ul className="mt-1 list-disc pl-5">
                  {alerts.expiringBatches.map((b) => (
                    <li key={b.batchId}>
                      {b.itemName} — Lô {b.lotCode ?? b.batchId.slice(0, 8)} (HSD {b.expiryDate}, còn{' '}
                      {b.qtyRemaining} {b.baseUnit}) —{' '}
                      {b.status === 'expired' ? 'Đã hết hạn' : `Còn ${b.daysLeft} ngày`}
                    </li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Tồn kho hiện tại</CardTitle>
            </CardHeader>
            <CardContent>
              {snapshot.items.length === 0 ? (
                <p className="text-sm text-muted-foreground">Chưa có nguyên liệu nào.</p>
              ) : (
                <div className="divide-y divide-border">
                  {snapshot.items.map((item) => {
                    const lvl = levelByItem.get(item.id);
                    const qty = lvl?.qtyBase ?? 0;
                    const avg = lvl?.avgCostVnd ?? 0;
                    const isLow = qty <= item.minQty;
                    const itemBatches = batchesByItem.get(item.id) ?? [];
                    return (
                      <div key={item.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">{item.name}</span>
                            {isLow ? <Badge variant="destructive">Dưới mức tối thiểu</Badge> : null}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Tối thiểu: {item.minQty} {item.baseUnit} · Giá vốn BQ: {formatVnd(avg)}/{item.baseUnit}
                          </p>
                          {itemBatches.length > 0 ? (
                            <p className="text-xs text-muted-foreground">
                              Lô FEFO:{' '}
                              {itemBatches
                                .slice(0, 3)
                                .map((b) => `${b.lotCode ?? 'Lô'} (${b.qtyRemaining}${item.baseUnit}, HSD ${b.expiryDate ?? '—'})`)
                                .join(' · ')}
                            </p>
                          ) : null}
                        </div>
                        <div className="text-right">
                          <span className="text-base font-bold text-foreground">
                            {qty} {item.baseUnit}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {!loading && tab === 'po' && isManagerUp ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Nhận hàng theo PO</CardTitle>
            </CardHeader>
            <CardContent>
              {openPOs.length === 0 ? (
                <p className="text-sm text-muted-foreground">Không có PO đang mở để nhận hàng.</p>
              ) : (
                <form className="flex flex-col gap-3" onSubmit={(e) => void handleReceiveSubmit(e)}>
                  <div>
                    <Label htmlFor="po-select">Đơn đặt hàng (PO)</Label>
                    <select
                      id="po-select"
                      className="mt-1 flex min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm"
                      value={selectedPo?.id ?? ''}
                      onChange={(e) => {
                        setSelectedPoId(e.target.value);
                        const nextPo = openPOs.find((p) => p.id === e.target.value);
                        if (nextPo?.lines[0]) {
                          setReceiveLineId(nextPo.lines[0].id);
                          setReceiveCost(String(nextPo.lines[0].unitCostVnd));
                        }
                      }}
                    >
                      {openPOs.map((po) => (
                        <option key={po.id} value={po.id}>
                          {po.poNumber ?? po.id.slice(0, 8)} — {supplierById.get(po.supplierId)?.name ?? 'NCC'} ({po.status})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedPo ? (
                    <div>
                      <Label htmlFor="po-line-select">Dòng nguyên liệu</Label>
                      <select
                        id="po-line-select"
                        className="mt-1 flex min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm"
                        value={receiveLineId || selectedPo.lines[0]?.id || ''}
                        onChange={(e) => {
                          setReceiveLineId(e.target.value);
                          const l = selectedPo.lines.find((x) => x.id === e.target.value);
                          if (l) setReceiveCost(String(l.unitCostVnd));
                        }}
                      >
                        {selectedPo.lines.map((line) => (
                          <option key={line.id} value={line.id}>
                            {itemById.get(line.itemId)?.name ?? line.itemId} ({line.qtyReceived}/{line.qtyOrdered} {line.unitName})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="receive-qty">Số lượng nhận</Label>
                      <Input
                        id="receive-qty"
                        type="number"
                        step="0.001"
                        min="0"
                        value={receiveQty}
                        onChange={(e) => setReceiveQty(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="receive-cost">Đơn giá nhập (VND)</Label>
                      <Input
                        id="receive-cost"
                        type="number"
                        step="1"
                        min="0"
                        value={receiveCost}
                        onChange={(e) => setReceiveCost(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="receive-expiry">Hạn sử dụng</Label>
                      <Input
                        id="receive-expiry"
                        type="date"
                        value={receiveExpiry}
                        onChange={(e) => setReceiveExpiry(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="receive-lot">Mã lô</Label>
                      <Input
                        id="receive-lot"
                        value={receiveLot}
                        onChange={(e) => setReceiveLot(e.target.value)}
                        placeholder="LOT-01"
                      />
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="receive-note">Ghi chú nhận hàng</Label>
                    <Input
                      id="receive-note"
                      value={receiveNote}
                      onChange={(e) => setReceiveNote(e.target.value)}
                      placeholder="Kiểm đủ bao bì, nguyên tem"
                    />
                  </div>

                  <Button type="submit" disabled={busy}>
                    Xác nhận nhập kho
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tạo đơn đặt hàng (PO)</CardTitle>
            </CardHeader>
            <CardContent>
              <form className="flex flex-col gap-3" onSubmit={(e) => void handleCreatePo(e)}>
                <div>
                  <Label htmlFor="new-po-supplier">Nhà cung cấp</Label>
                  <select
                    id="new-po-supplier"
                    className="mt-1 flex min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm"
                    value={newPoSupplierId}
                    onChange={(e) => setNewPoSupplierId(e.target.value)}
                  >
                    {snapshot.suppliers.map((sup) => (
                      <option key={sup.id} value={sup.id}>
                        {sup.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="new-po-item">Nguyên liệu</Label>
                  <select
                    id="new-po-item"
                    className="mt-1 flex min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm"
                    value={newPoItemId}
                    onChange={(e) => {
                      setNewPoItemId(e.target.value);
                      const it = itemById.get(e.target.value);
                      if (it) setNewPoUnit(it.baseUnit);
                    }}
                  >
                    {snapshot.items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.baseUnit})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <Label htmlFor="new-po-unit">Đơn vị</Label>
                    <Input id="new-po-unit" value={newPoUnit} onChange={(e) => setNewPoUnit(e.target.value)} />
                  </div>
                  <div>
                    <Label htmlFor="new-po-qty">Số lượng</Label>
                    <Input
                      id="new-po-qty"
                      type="number"
                      step="0.001"
                      min="0"
                      value={newPoQty}
                      onChange={(e) => setNewPoQty(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="new-po-cost">Đơn giá VND</Label>
                    <Input
                      id="new-po-cost"
                      type="number"
                      step="1"
                      min="0"
                      value={newPoCost}
                      onChange={(e) => setNewPoCost(e.target.value)}
                    />
                  </div>
                </div>
                <Button type="submit" variant="secondary" disabled={busy}>
                  Tạo PO mới
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {!loading && tab === 'waste' ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Ghi nhận hao hụt / đổ bỏ</CardTitle>
            </CardHeader>
            <CardContent>
              <form className="flex flex-col gap-3" onSubmit={(e) => void handleWasteSubmit(e)} noValidate>
                <div>
                  <Label htmlFor="waste-item">Nguyên liệu</Label>
                  <select
                    id="waste-item"
                    className="mt-1 flex min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm"
                    value={wasteItemId}
                    onChange={(e) => setWasteItemId(e.target.value)}
                  >
                    {snapshot.items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} (tồn {levelByItem.get(item.id)?.qtyBase ?? 0} {item.baseUnit})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="waste-qty">Số lượng hao hụt (đơn vị gốc)</Label>
                  <Input
                    id="waste-qty"
                    type="number"
                    step="0.001"
                    min="0"
                    value={wasteQty}
                    onChange={(e) => setWasteQty(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="waste-reason">Lý do hao hụt (bắt buộc)</Label>
                  <Input
                    id="waste-reason"
                    value={wasteReason}
                    onChange={(e) => setWasteReason(e.target.value)}
                    placeholder="Ví dụ: Đổ bể khi pha chế, sữa hết hạn"
                  />
                </div>
                <Button type="submit" disabled={busy}>
                  Ghi nhận hao hụt
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Sổ cái biến động gần đây</CardTitle>
            </CardHeader>
            <CardContent>
              {snapshot.movements.length === 0 ? (
                <p className="text-sm text-muted-foreground">Chưa có bút toán nào.</p>
              ) : (
                <ul className="divide-y divide-border text-sm">
                  {snapshot.movements.slice(0, 12).map((mv) => {
                    const item = itemById.get(mv.itemId);
                    return (
                      <li key={mv.id} className="flex items-center justify-between gap-2 py-2">
                        <div>
                          <p className="font-medium text-foreground">
                            {MOVEMENT_LABELS[mv.movementType] ?? mv.movementType} · {item?.name ?? mv.itemId}
                          </p>
                          {mv.reason ? <p className="text-xs text-muted-foreground">{mv.reason}</p> : null}
                        </div>
                        <span className={mv.qtyDelta >= 0 ? 'font-semibold text-foreground' : 'font-semibold text-destructive'}>
                          {mv.qtyDelta > 0 ? `+${mv.qtyDelta}` : mv.qtyDelta} {item?.baseUnit ?? ''}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {!loading && tab === 'stocktake' ? (
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Tạo phiếu kiểm kê</CardTitle>
            </CardHeader>
            <CardContent>
              <form className="flex flex-col gap-3" onSubmit={(e) => void handleStocktakeSubmit(e)}>
                <div className="divide-y divide-border">
                  {snapshot.items.map((item) => {
                    const lvl = levelByItem.get(item.id);
                    const expected = lvl?.qtyBase ?? 0;
                    const rawVal = counts[item.id] ?? '';
                    const diff = rawVal !== '' ? Number(rawVal) - expected : null;
                    return (
                      <div key={item.id} className="grid grid-cols-1 gap-2 py-2 sm:grid-cols-3 sm:items-center">
                        <div>
                          <p className="font-medium text-foreground">{item.name}</p>
                          <p className="text-xs text-muted-foreground">
                            Sổ sách: {expected} {item.baseUnit}
                          </p>
                        </div>
                        <div>
                          <Label htmlFor={`st-count-${item.id}`} className="sr-only">
                            Thực đếm {item.name}
                          </Label>
                          <Input
                            id={`st-count-${item.id}`}
                            type="number"
                            step="0.001"
                            min="0"
                            placeholder={`Thực đếm (${item.baseUnit})`}
                            value={rawVal}
                            onChange={(e) => setCounts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                          />
                        </div>
                        <div className="text-right text-xs text-muted-foreground">
                          {diff !== null && Number.isFinite(diff)
                            ? `Chênh lệch: ${diff > 0 ? `+${diff}` : diff} ${item.baseUnit}`
                            : 'Chưa nhập'}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {stocktakeEntries.length > 0 ? (
                  <Alert variant={stocktakePreview.adminRequired ? 'destructive' : 'default'}>
                    <AlertDescription>
                      Tổng giá trị chênh lệch: <strong>{formatVnd(stocktakePreview.totalAbsVarianceVnd)}</strong>.{' '}
                      {stocktakePreview.adminRequired
                        ? `Vượt ngưỡng ${formatVnd(ADMIN_VARIANCE_THRESHOLD_VND)} — cần Admin duyệt.`
                        : 'Trong ngưỡng Quản lý duyệt.'}
                    </AlertDescription>
                  </Alert>
                ) : null}

                <div>
                  <Label htmlFor="stocktake-note">Ghi chú kiểm kê</Label>
                  <Input
                    id="stocktake-note"
                    value={stocktakeNote}
                    onChange={(e) => setStocktakeNote(e.target.value)}
                    placeholder="Kiểm kê cuối ngày"
                  />
                </div>

                <Button type="submit" disabled={busy}>
                  Gửi phiếu kiểm kê
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Danh sách phiếu kiểm kê & phê duyệt</CardTitle>
            </CardHeader>
            <CardContent>
              {snapshot.stocktakes.length === 0 ? (
                <p className="text-sm text-muted-foreground">Chưa có phiếu kiểm kê nào.</p>
              ) : (
                <div className="divide-y divide-border">
                  {snapshot.stocktakes.map((st) => {
                    const isPending = st.status === 'pending_approval' || st.status === 'pending_admin';
                    const needsAdmin = st.adminRequired || st.status === 'pending_admin';
                    const canApprove = isPending && (isAdmin || (isManagerUp && !needsAdmin));
                    return (
                      <div key={st.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">Phiếu {st.id}</span>
                            <Badge variant={needsAdmin ? 'destructive' : 'outline'}>
                              {st.status === 'approved'
                                ? 'Đã duyệt'
                                : st.status === 'rejected'
                                  ? 'Từ chối'
                                  : needsAdmin
                                    ? 'Cần Admin duyệt'
                                    : 'Chờ quản lý duyệt'}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Chênh lệch: {formatVnd(st.varianceValueVnd)} {st.note ? `· ${st.note}` : ''}
                          </p>
                        </div>
                        {canApprove ? (
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              size="sm"
                              aria-label={`Duyệt phiếu ${st.id}`}
                              disabled={busy}
                              onClick={() => void handleApproveStocktake(st, true)}
                            >
                              Duyệt
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              aria-label={`Từ chối phiếu ${st.id}`}
                              disabled={busy}
                              onClick={() => void handleApproveStocktake(st, false)}
                            >
                              Từ chối
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
