export type StockMovementType =
  | 'in'
  | 'out_sale'
  | 'in_void'
  | 'waste'
  | 'transfer_out'
  | 'transfer_in'
  | 'adjust';

export type PoStatus = 'draft' | 'ordered' | 'partial' | 'received' | 'cancelled';

export type StocktakeStatus =
  | 'draft'
  | 'pending_approval'
  | 'pending_admin'
  | 'approved'
  | 'rejected';

export interface InventoryItemRecord {
  id: string;
  branchId: string;
  sku: string | null;
  name: string;
  baseUnit: string;
  minQty: number;
  expiryWarningDays: number;
  isActive: boolean;
}

export interface UnitConversionRecord {
  id: string;
  itemId: string;
  branchId: string;
  unitName: string;
  factorToBase: number;
}

export interface SupplierRecord {
  id: string;
  branchId: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  isActive: boolean;
}

export interface StockLevelRecord {
  id: string;
  branchId: string;
  itemId: string;
  qtyBase: number;
  avgCostVnd: number;
  updatedAt: string;
}

export interface BatchRecord {
  id: string;
  branchId: string;
  itemId: string;
  poId: string | null;
  lotCode: string | null;
  expiryDate: string | null;
  qtyInitial: number;
  qtyRemaining: number;
  unitCostVnd: number;
  receivedAt: string;
}

export interface PoLineRecord {
  id: string;
  poId: string;
  itemId: string;
  unitName: string;
  factorToBase: number;
  qtyOrdered: number;
  qtyReceived: number;
  unitCostVnd: number;
}

export interface PurchaseOrderRecord {
  id: string;
  branchId: string;
  supplierId: string;
  poNumber: string | null;
  status: PoStatus;
  expectedAt: string | null;
  note: string | null;
  createdAt: string;
  lines: PoLineRecord[];
}

export interface StocktakeLineRecord {
  id: string;
  stocktakeId: string;
  itemId: string;
  expectedQty: number;
  countedQty: number;
  varianceQty: number;
  unitCostVnd: number;
  varianceValueVnd: number;
}

export interface StocktakeRecord {
  id: string;
  branchId: string;
  status: StocktakeStatus;
  note: string | null;
  varianceValueVnd: number;
  adminRequired: boolean;
  createdAt: string;
  lines: StocktakeLineRecord[];
}

export interface StockMovementRecord {
  id: string;
  branchId: string;
  itemId: string;
  batchId: string | null;
  movementType: StockMovementType;
  qtyDelta: number;
  unitCostVnd: number;
  totalCostVnd: number;
  refType: string | null;
  refId: string | null;
  reason: string | null;
  createdAt: string;
}

export interface StockShortageRecord {
  id: string;
  branchId: string;
  itemId: string;
  refType: string;
  refId: string;
  qtyRequired: number;
  qtyDeducted: number;
  qtyShortage: number;
  unitCostVnd: number;
  estimatedCostVnd: number;
  costUnknown: boolean;
  status: 'open' | 'resolved' | 'voided';
  reason: string | null;
  createdAt: string;
}

export interface InventorySnapshot {
  items: InventoryItemRecord[];
  conversions: UnitConversionRecord[];
  suppliers: SupplierRecord[];
  levels: StockLevelRecord[];
  batches: BatchRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  stocktakes: StocktakeRecord[];
  movements: StockMovementRecord[];
  openShortages?: StockShortageRecord[];
}

export interface CreatePurchaseOrderInput {
  branchId: string;
  supplierId: string;
  expectedAt?: string | null;
  note?: string | null;
  lines: Array<{
    itemId: string;
    unitName: string;
    qtyOrdered: number;
    unitCostVnd: number;
  }>;
}

export interface ReceiveGoodsInput {
  poId: string;
  note?: string | null;
  lines: Array<{
    poLineId: string;
    qtyReceived: number;
    unitCostVnd: number;
    expiryDate?: string | null;
    lotCode?: string | null;
  }>;
}

export interface RecordWasteInput {
  itemId: string;
  qtyBase: number;
  reason: string;
  branchId?: string | null;
}

export interface TransferStockInput {
  fromBranchId: string;
  toBranchId: string;
  itemId: string;
  qtyBase: number;
  reason: string;
}

export interface CreateStocktakeInput {
  branchId: string;
  note?: string | null;
  lines: Array<{
    itemId: string;
    countedQty: number;
    note?: string | null;
  }>;
}

export interface ApproveStocktakeInput {
  stocktakeId: string;
  approve: boolean;
  note?: string | null;
}

export interface InventoryClient {
  listSnapshot(branchId?: string): Promise<InventorySnapshot>;
  createPurchaseOrder(input: CreatePurchaseOrderInput): Promise<void>;
  receiveGoods(input: ReceiveGoodsInput): Promise<void>;
  recordWaste(input: RecordWasteInput): Promise<{ newQtyBase: number; avgCostVnd: number }>;
  transferStock(input: TransferStockInput): Promise<void>;
  createStocktake(input: CreateStocktakeInput): Promise<void>;
  approveStocktake(input: ApproveStocktakeInput): Promise<void>;
  resolveStockShortage?(shortageId: string, note: string): Promise<void>;
}
