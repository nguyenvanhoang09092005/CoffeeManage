import type { FloorplanClient } from '../floorplan/types';

export type OrderStatus =
  | 'open'
  | 'sent'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'paid'
  | 'void';

export type PaymentMethod = 'cash' | 'vietqr';
export type PaymentStatus = 'completed' | 'refunded';
export type CashShiftStatus = 'open' | 'closed' | 'pending_approval' | 'approved';
export type InvoiceStatus = 'pending' | 'issued' | 'failed' | 'cancelled';

export interface MenuCategory {
  id: string;
  branchId: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export interface MenuItem {
  id: string;
  branchId: string;
  categoryId: string | null;
  category: string | null;
  name: string;
  priceVnd: number;
  imageUrl: string | null;
  isActive: boolean;
}

export type OrderItemStatus = 'new' | 'preparing' | 'ready' | 'served' | 'cancelled';

export interface OrderItemRecord {
  id: string;
  orderId: string;
  menuItemId: string;
  menuItemName?: string;
  qty: number;
  unitPriceVnd: number;
  note: string | null;
  status?: OrderItemStatus;
  cancelReason?: string | null;
  replacedByItemId?: string | null;
}

export interface OrderRecord {
  id: string;
  clientKey: string | null;
  branchId: string;
  tableLabel: string | null;
  tableId?: string | null;
  status: OrderStatus;
  version?: number;
  priority?: number;
  createdBy: string;
  totalVnd: number;
  voidReason: string | null;
  voidedBy: string | null;
  voidedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItemRecord[];
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  branchId: string;
  cashShiftId: string | null;
  method: PaymentMethod;
  amountVnd: number;
  cashTenderedVnd: number | null;
  changeVnd: number;
  transferRef: string | null;
  status: PaymentStatus;
  paidBy: string;
  paidAt: string;
  refundReason: string | null;
}

export interface CashShiftRecord {
  id: string;
  branchId: string;
  openedBy: string;
  openedAt: string;
  openingFloatVnd: number;
  closedBy: string | null;
  closedAt: string | null;
  expectedCashVnd: number | null;
  countedCashVnd: number | null;
  varianceVnd: number | null;
  closeNote: string | null;
  status: CashShiftStatus;
  approvedBy: string | null;
  approvedAt: string | null;
  approvalNote: string | null;
}

export interface InvoiceRecord {
  id: string;
  orderId: string;
  branchId: string;
  provider: string;
  invoiceNumber: string | null;
  lookupCode: string | null;
  status: InvoiceStatus;
  totalVnd: number;
  issuedAt: string | null;
  errorMessage: string | null;
}

export interface SubmitOrderItemInput {
  menuItemId: string;
  qty: number;
  note?: string;
}

export interface SubmitOrderInput {
  clientKey: string;
  branchId: string;
  tableLabel: string;
  tableId?: string | null;
  items: SubmitOrderItemInput[];
}

export interface OrderRealtimeEvent {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  order: OrderRecord;
}

export interface CreateMenuCategoryInput {
  branchId: string;
  name: string;
  sortOrder?: number;
}

export interface UpdateMenuCategoryInput {
  name?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface CreateMenuItemInput {
  branchId: string;
  categoryId: string | null;
  category: string | null;
  name: string;
  priceVnd: number;
  imageUrl?: string | null;
  isActive?: boolean;
}

export interface UpdateMenuItemInput {
  categoryId?: string | null;
  category?: string | null;
  name?: string;
  priceVnd?: number;
  imageUrl?: string | null;
  isActive?: boolean;
}

export interface PayAndCompleteOrderInput {
  orderId: string;
  method: PaymentMethod;
  cashTenderedVnd?: number | null;
  transferRef?: string | null;
  cashShiftId?: string | null;
  idempotencyKey?: string | null;
}

export interface OrderShortageSummary {
  shortageId: string;
  itemId: string;
  qtyShortage: number;
}

export interface PayAndCompleteOrderResult {
  order: OrderRecord;
  payment: PaymentRecord;
  shortages: OrderShortageSummary[];
}

export interface SaveInvoiceInput {
  orderId: string;
  provider: string;
  invoiceNumber: string | null;
  lookupCode: string | null;
  status: InvoiceStatus;
  providerPayload?: Record<string, unknown> | null;
  errorMessage?: string | null;
}

export type EditOrderOperation =
  | { op: 'add'; menuItemId: string; qty: number; note?: string }
  | { op: 'update_qty'; orderItemId: string; qty: number; reason?: string }
  | { op: 'update_note'; orderItemId: string; note: string }
  | { op: 'remove'; orderItemId: string; reason?: string }
  | {
      op: 'replace';
      orderItemId: string;
      newMenuItemId: string;
      qty: number;
      note?: string;
      reason?: string;
    };

export interface EditOrderInput {
  orderId: string;
  expectedVersion: number;
  idempotencyKey: string;
  tableLabel?: string;
  operations: EditOrderOperation[];
}

export interface OrderEditDelta {
  added: Array<{ id: string; menuItemId: string; qty: number; note: string | null; status: string }>;
  cancelled: Array<{
    id: string;
    menuItemId: string;
    qty?: number;
    status?: string;
    reason?: string | null;
    replacedByItemId?: string;
  }>;
  updated: Array<{ id: string; qty?: number; note?: string | null; status?: string }>;
}

export interface EditOrderResult {
  order: OrderRecord;
  delta: OrderEditDelta;
}

export interface SetBranchKdsResult {
  branchId: string;
  kdsEnabled: boolean;
  transitionedOrderCount: number;
}

export type BranchBroadcastEvent =
  | { type: 'editing_order'; branchId: string; orderId: string; deviceId: string }
  | { type: 'kds_setting_changed'; branchId: string; kdsEnabled: boolean; transitionedOrderCount: number }
  | { type: 'menu_item_sold_out'; branchId: string; menuItemId: string; isActive: boolean }
  | { type: 'order_edited'; branchId: string; orderId: string; delta: OrderEditDelta }
  | { type: 'floorplan_updated'; branchId: string; zoneId: string | null; version: number }
  | {
      type: 'table_status';
      branchId: string;
      tableKey: string;
      tableId?: string | null;
      orderId: string;
      status: OrderStatus;
      totalVnd: number;
      createdAt: string;
      updatedAt: string;
    };

export interface OperationsClient {
  floorplan?: FloorplanClient;
  listMenuCategories(branchId: string): Promise<MenuCategory[]>;
  createMenuCategory(input: CreateMenuCategoryInput): Promise<MenuCategory>;
  updateMenuCategory(id: string, patch: UpdateMenuCategoryInput): Promise<MenuCategory>;
  listMenuItems(branchId: string, includeInactive?: boolean): Promise<MenuItem[]>;
  createMenuItem(input: CreateMenuItemInput): Promise<MenuItem>;
  updateMenuItem(id: string, patch: UpdateMenuItemInput): Promise<MenuItem>;
  toggleMenuItemSoldOut?(id: string, isActive: boolean): Promise<MenuItem>;
  uploadMenuImage(file: File, branchId: string): Promise<string>;
  submitOrder(input: SubmitOrderInput): Promise<OrderRecord>;
  editOrder?(input: EditOrderInput): Promise<EditOrderResult>;
  listOrders(branchId: string, statuses?: OrderStatus[]): Promise<OrderRecord[]>;
  advanceOrder(orderId: string, to: OrderStatus, reason?: string): Promise<OrderRecord>;
  getBranchKdsEnabled?(branchId: string): Promise<boolean>;
  setBranchKdsEnabled?(
    branchId: string,
    enabled: boolean,
    completeActiveKds?: boolean,
  ): Promise<SetBranchKdsResult>;
  subscribeBranchOrders(
    branchId: string,
    onChange: (event: OrderRealtimeEvent) => void,
  ): () => void;
  subscribeBranchBroadcast?(
    branchId: string,
    onEvent: (event: BranchBroadcastEvent) => void,
  ): () => void;
  broadcastBranchEvent?(branchId: string, event: BranchBroadcastEvent): Promise<void>;
  payAndCompleteOrder(input: PayAndCompleteOrderInput): Promise<PayAndCompleteOrderResult>;
  listPayments(branchId: string): Promise<PaymentRecord[]>;
  getActiveCashShift(branchId: string): Promise<CashShiftRecord | null>;
  listCashShifts(branchId: string): Promise<CashShiftRecord[]>;
  openCashShift(openingFloatVnd: number): Promise<CashShiftRecord>;
  closeCashShift(
    shiftId: string,
    countedCashVnd: number,
    note?: string,
  ): Promise<CashShiftRecord>;
  approveCashShift(shiftId: string, note?: string): Promise<CashShiftRecord>;
  saveInvoiceResult(input: SaveInvoiceInput): Promise<InvoiceRecord>;
  listInvoices(branchId: string): Promise<InvoiceRecord[]>;
}
