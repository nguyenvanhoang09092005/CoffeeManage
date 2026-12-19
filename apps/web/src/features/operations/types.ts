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

export interface OrderItemRecord {
  id: string;
  orderId: string;
  menuItemId: string;
  menuItemName?: string;
  qty: number;
  unitPriceVnd: number;
  note: string | null;
}

export interface OrderRecord {
  id: string;
  clientKey: string | null;
  branchId: string;
  tableLabel: string | null;
  status: OrderStatus;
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

export interface OperationsClient {
  listMenuCategories(branchId: string): Promise<MenuCategory[]>;
  createMenuCategory(input: CreateMenuCategoryInput): Promise<MenuCategory>;
  updateMenuCategory(id: string, patch: UpdateMenuCategoryInput): Promise<MenuCategory>;
  listMenuItems(branchId: string, includeInactive?: boolean): Promise<MenuItem[]>;
  createMenuItem(input: CreateMenuItemInput): Promise<MenuItem>;
  updateMenuItem(id: string, patch: UpdateMenuItemInput): Promise<MenuItem>;
  uploadMenuImage(file: File, branchId: string): Promise<string>;
  submitOrder(input: SubmitOrderInput): Promise<OrderRecord>;
  listOrders(branchId: string, statuses?: OrderStatus[]): Promise<OrderRecord[]>;
  advanceOrder(orderId: string, to: OrderStatus, reason?: string): Promise<OrderRecord>;
  subscribeBranchOrders(
    branchId: string,
    onChange: (event: OrderRealtimeEvent) => void,
  ): () => void;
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
