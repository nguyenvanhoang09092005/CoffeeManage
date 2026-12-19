import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  ApproveStocktakeInput,
  BatchRecord,
  CreatePurchaseOrderInput,
  CreateStocktakeInput,
  InventoryClient,
  InventoryItemRecord,
  InventorySnapshot,
  PoLineRecord,
  PurchaseOrderRecord,
  ReceiveGoodsInput,
  RecordWasteInput,
  StockLevelRecord,
  StockMovementRecord,
  StockShortageRecord,
  StocktakeLineRecord,
  StocktakeRecord,
  SupplierRecord,
  TransferStockInput,
  UnitConversionRecord,
} from './types';

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function mapItem(r: Record<string, unknown>): InventoryItemRecord {
  return {
    id: String(r.id),
    branchId: String(r.branch_id),
    sku: r.sku ? String(r.sku) : null,
    name: String(r.name),
    baseUnit: String(r.base_unit),
    minQty: num(r.min_qty),
    expiryWarningDays: num(r.expiry_warning_days),
    isActive: Boolean(r.is_active),
  };
}

function mapConversion(r: Record<string, unknown>): UnitConversionRecord {
  return {
    id: String(r.id),
    itemId: String(r.item_id),
    branchId: String(r.branch_id),
    unitName: String(r.unit_name),
    factorToBase: num(r.factor_to_base),
  };
}

function mapSupplier(r: Record<string, unknown>): SupplierRecord {
  return {
    id: String(r.id),
    branchId: String(r.branch_id),
    name: String(r.name),
    contactName: r.contact_name ? String(r.contact_name) : null,
    phone: r.phone ? String(r.phone) : null,
    isActive: Boolean(r.is_active),
  };
}

function mapLevel(r: Record<string, unknown>): StockLevelRecord {
  return {
    id: String(r.id),
    branchId: String(r.branch_id),
    itemId: String(r.item_id),
    qtyBase: num(r.qty_base),
    avgCostVnd: num(r.avg_cost_vnd),
    updatedAt: String(r.updated_at),
  };
}

function mapBatch(r: Record<string, unknown>): BatchRecord {
  return {
    id: String(r.id),
    branchId: String(r.branch_id),
    itemId: String(r.item_id),
    poId: r.po_id ? String(r.po_id) : null,
    lotCode: r.lot_code ? String(r.lot_code) : null,
    expiryDate: r.expiry_date ? String(r.expiry_date) : null,
    qtyInitial: num(r.qty_initial),
    qtyRemaining: num(r.qty_remaining),
    unitCostVnd: num(r.unit_cost_vnd),
    receivedAt: String(r.received_at),
  };
}

function mapPoLine(r: Record<string, unknown>): PoLineRecord {
  return {
    id: String(r.id),
    poId: String(r.po_id),
    itemId: String(r.item_id),
    unitName: String(r.unit_name),
    factorToBase: num(r.factor_to_base),
    qtyOrdered: num(r.qty_ordered),
    qtyReceived: num(r.qty_received),
    unitCostVnd: num(r.unit_cost_vnd),
  };
}

function mapStocktakeLine(r: Record<string, unknown>): StocktakeLineRecord {
  return {
    id: String(r.id),
    stocktakeId: String(r.stocktake_id),
    itemId: String(r.item_id),
    expectedQty: num(r.expected_qty),
    countedQty: num(r.counted_qty),
    varianceQty: num(r.variance_qty),
    unitCostVnd: num(r.unit_cost_vnd),
    varianceValueVnd: num(r.variance_value_vnd),
  };
}

function mapMovement(r: Record<string, unknown>): StockMovementRecord {
  return {
    id: String(r.id),
    branchId: String(r.branch_id),
    itemId: String(r.item_id),
    batchId: r.batch_id ? String(r.batch_id) : null,
    movementType: String(r.movement_type) as StockMovementRecord['movementType'],
    qtyDelta: num(r.qty_delta),
    unitCostVnd: num(r.unit_cost_vnd),
    totalCostVnd: num(r.total_cost_vnd),
    refType: r.ref_type ? String(r.ref_type) : null,
    refId: r.ref_id ? String(r.ref_id) : null,
    reason: r.reason ? String(r.reason) : null,
    createdAt: String(r.created_at),
  };
}

function mapShortage(r: Record<string, unknown>): StockShortageRecord {
  return {
    id: String(r.id),
    branchId: String(r.branch_id),
    itemId: String(r.item_id),
    refType: String(r.ref_type ?? 'order'),
    refId: String(r.ref_id),
    qtyRequired: num(r.qty_required),
    qtyDeducted: num(r.qty_deducted),
    qtyShortage: num(r.qty_shortage),
    unitCostVnd: num(r.unit_cost_vnd),
    estimatedCostVnd: num(r.estimated_cost_vnd),
    costUnknown: Boolean(r.cost_unknown),
    status: String(r.status) as StockShortageRecord['status'],
    reason: r.reason ? String(r.reason) : null,
    createdAt: String(r.created_at),
  };
}

export function createSupabaseInventoryClient(supabase: SupabaseClient): InventoryClient {
  return {
    async listSnapshot(branchId?: string): Promise<InventorySnapshot> {
      const itemsQ = supabase.from('inventory_items').select('*').order('name');
      const convQ = supabase.from('unit_conversions').select('*');
      const supQ = supabase.from('suppliers').select('*').order('name');
      const lvlQ = supabase.from('stock_levels').select('*');
      const batQ = supabase
        .from('batches')
        .select('*')
        .gt('qty_remaining', 0)
        .order('expiry_date', { ascending: true, nullsFirst: false });
      const poQ = supabase
        .from('purchase_orders')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(30);
      const polQ = supabase.from('po_lines').select('*');
      const stQ = supabase
        .from('stocktakes')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(30);
      const stlQ = supabase.from('stocktake_lines').select('*');
      const mvQ = supabase
        .from('stock_movements')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);
      const shortQ = supabase
        .from('stock_shortages')
        .select('*')
        .eq('status', 'open')
        .order('created_at', { ascending: false })
        .limit(200);

      const [itemsR, convR, supR, lvlR, batR, poR, polR, stR, stlR, mvR, shortR] = await Promise.all([
        branchId ? itemsQ.eq('branch_id', branchId) : itemsQ,
        branchId ? convQ.eq('branch_id', branchId) : convQ,
        branchId ? supQ.eq('branch_id', branchId) : supQ,
        branchId ? lvlQ.eq('branch_id', branchId) : lvlQ,
        branchId ? batQ.eq('branch_id', branchId) : batQ,
        branchId ? poQ.eq('branch_id', branchId) : poQ,
        polQ,
        branchId ? stQ.eq('branch_id', branchId) : stQ,
        stlQ,
        branchId ? mvQ.eq('branch_id', branchId) : mvQ,
        branchId ? shortQ.eq('branch_id', branchId) : shortQ,
      ]);

      for (const res of [itemsR, convR, supR, lvlR, batR, poR, polR, stR, stlR, mvR, shortR]) {
        if (res.error) throw new Error(res.error.message);
      }

      const poLinesByPo = new Map<string, PoLineRecord[]>();
      for (const row of (polR.data ?? []) as Record<string, unknown>[]) {
        const line = mapPoLine(row);
        const list = poLinesByPo.get(line.poId) ?? [];
        list.push(line);
        poLinesByPo.set(line.poId, list);
      }

      const stLinesBySt = new Map<string, StocktakeLineRecord[]>();
      for (const row of (stlR.data ?? []) as Record<string, unknown>[]) {
        const line = mapStocktakeLine(row);
        const list = stLinesBySt.get(line.stocktakeId) ?? [];
        list.push(line);
        stLinesBySt.set(line.stocktakeId, list);
      }

      const purchaseOrders: PurchaseOrderRecord[] = (
        (poR.data ?? []) as Record<string, unknown>[]
      ).map((r) => ({
        id: String(r.id),
        branchId: String(r.branch_id),
        supplierId: String(r.supplier_id),
        poNumber: r.po_number ? String(r.po_number) : null,
        status: String(r.status) as PurchaseOrderRecord['status'],
        expectedAt: r.expected_at ? String(r.expected_at) : null,
        note: r.note ? String(r.note) : null,
        createdAt: String(r.created_at),
        lines: poLinesByPo.get(String(r.id)) ?? [],
      }));

      const stocktakes: StocktakeRecord[] = (
        (stR.data ?? []) as Record<string, unknown>[]
      ).map((r) => ({
        id: String(r.id),
        branchId: String(r.branch_id),
        status: String(r.status) as StocktakeRecord['status'],
        note: r.note ? String(r.note) : null,
        varianceValueVnd: num(r.variance_value_vnd),
        adminRequired: Boolean(r.admin_required),
        createdAt: String(r.created_at),
        lines: stLinesBySt.get(String(r.id)) ?? [],
      }));

      return {
        items: ((itemsR.data ?? []) as Record<string, unknown>[]).map(mapItem),
        conversions: ((convR.data ?? []) as Record<string, unknown>[]).map(mapConversion),
        suppliers: ((supR.data ?? []) as Record<string, unknown>[]).map(mapSupplier),
        levels: ((lvlR.data ?? []) as Record<string, unknown>[]).map(mapLevel),
        batches: ((batR.data ?? []) as Record<string, unknown>[]).map(mapBatch),
        purchaseOrders,
        stocktakes,
        movements: ((mvR.data ?? []) as Record<string, unknown>[]).map(mapMovement),
        openShortages: ((shortR.data ?? []) as Record<string, unknown>[]).map(mapShortage),
      };
    },

    async createPurchaseOrder(input: CreatePurchaseOrderInput): Promise<void> {
      const { error } = await supabase.rpc('create_purchase_order', {
        p_branch_id: input.branchId,
        p_supplier_id: input.supplierId,
        p_expected_at: input.expectedAt ?? null,
        p_note: input.note ?? null,
        p_lines: input.lines.map((l) => ({
          item_id: l.itemId,
          unit_name: l.unitName,
          qty_ordered: l.qtyOrdered,
          unit_cost_vnd: l.unitCostVnd,
        })),
      });
      if (error) throw new Error(error.message);
    },

    async receiveGoods(input: ReceiveGoodsInput): Promise<void> {
      const { error } = await supabase.rpc('receive_goods', {
        p_po_id: input.poId,
        p_note: input.note ?? null,
        p_lines: input.lines.map((l) => ({
          po_line_id: l.poLineId,
          qty_received: l.qtyReceived,
          unit_cost_vnd: l.unitCostVnd,
          expiry_date: l.expiryDate || null,
          lot_code: l.lotCode || null,
        })),
      });
      if (error) throw new Error(error.message);
    },

    async recordWaste(input: RecordWasteInput): Promise<{ newQtyBase: number; avgCostVnd: number }> {
      const { data, error } = await supabase.rpc('record_waste', {
        p_item_id: input.itemId,
        p_qty_base: input.qtyBase,
        p_reason: input.reason,
        p_branch_id: input.branchId ?? null,
      });
      if (error) throw new Error(error.message);
      const row = (data ?? {}) as Record<string, unknown>;
      return {
        newQtyBase: num(row.new_qty_base),
        avgCostVnd: num(row.avg_cost_vnd),
      };
    },

    async transferStock(input: TransferStockInput): Promise<void> {
      const { error } = await supabase.rpc('transfer', {
        p_from_branch_id: input.fromBranchId,
        p_to_branch_id: input.toBranchId,
        p_item_id: input.itemId,
        p_qty_base: input.qtyBase,
        p_reason: input.reason,
      });
      if (error) throw new Error(error.message);
    },

    async createStocktake(input: CreateStocktakeInput): Promise<void> {
      const { error } = await supabase.rpc('create_stocktake', {
        p_branch_id: input.branchId,
        p_note: input.note ?? null,
        p_lines: input.lines.map((l) => ({
          item_id: l.itemId,
          counted_qty: l.countedQty,
          note: l.note ?? null,
        })),
      });
      if (error) throw new Error(error.message);
    },

    async approveStocktake(input: ApproveStocktakeInput): Promise<void> {
      const { error } = await supabase.rpc('approve_stocktake', {
        p_stocktake_id: input.stocktakeId,
        p_approve: input.approve,
        p_note: input.note ?? null,
      });
      if (error) throw new Error(error.message);
    },

    async resolveStockShortage(shortageId: string, note: string): Promise<void> {
      const { error } = await supabase.rpc('resolve_stock_shortage', {
        p_id: shortageId,
        p_note: note,
      });
      if (error) throw new Error(error.message);
    },
  };
}
