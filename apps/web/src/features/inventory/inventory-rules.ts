import type { BatchRecord, InventoryItemRecord, StockLevelRecord } from './types';

export const ADMIN_VARIANCE_THRESHOLD_VND = 500_000;

export interface LowStockAlert {
  itemId: string;
  itemName: string;
  baseUnit: string;
  qtyBase: number;
  minQty: number;
  severity: 'critical' | 'warning';
}

export interface ExpiringBatchAlert {
  batchId: string;
  itemId: string;
  itemName: string;
  baseUnit: string;
  lotCode: string | null;
  expiryDate: string;
  qtyRemaining: number;
  daysLeft: number;
  status: 'expired' | 'expiring_soon';
}

export interface StockAlertsResult {
  lowStock: LowStockAlert[];
  expiringBatches: ExpiringBatchAlert[];
}

function toUtcDayNumber(isoDate: string): number {
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  return Math.floor(Date.UTC(parts[0] ?? 1970, (parts[1] ?? 1) - 1, parts[2] ?? 1) / 86_400_000);
}

export function getTodayVietnamIso(now = new Date()): string {
  const vnMs = now.getTime() + 7 * 60 * 60 * 1000;
  return new Date(vnMs).toISOString().slice(0, 10);
}

export function computeStockAlerts(
  items: InventoryItemRecord[],
  levels: StockLevelRecord[],
  batches: BatchRecord[],
  todayIso = getTodayVietnamIso(),
): StockAlertsResult {
  const levelByItem = new Map(levels.map((l) => [l.itemId, l]));
  const itemById = new Map(items.map((i) => [i.id, i]));
  const todayDay = toUtcDayNumber(todayIso);

  const lowStock: LowStockAlert[] = [];
  for (const item of items) {
    if (!item.isActive) continue;
    const qtyBase = levelByItem.get(item.id)?.qtyBase ?? 0;
    if (qtyBase <= item.minQty) {
      lowStock.push({
        itemId: item.id,
        itemName: item.name,
        baseUnit: item.baseUnit,
        qtyBase,
        minQty: item.minQty,
        severity: qtyBase <= 0 ? 'critical' : 'warning',
      });
    }
  }

  const expiringBatches: ExpiringBatchAlert[] = [];
  for (const batch of batches) {
    if (batch.qtyRemaining <= 0 || !batch.expiryDate) continue;
    const item = itemById.get(batch.itemId);
    if (!item) continue;
    const daysLeft = toUtcDayNumber(batch.expiryDate) - todayDay;
    if (daysLeft <= item.expiryWarningDays) {
      expiringBatches.push({
        batchId: batch.id,
        itemId: item.id,
        itemName: item.name,
        baseUnit: item.baseUnit,
        lotCode: batch.lotCode,
        expiryDate: batch.expiryDate,
        qtyRemaining: batch.qtyRemaining,
        daysLeft,
        status: daysLeft < 0 ? 'expired' : 'expiring_soon',
      });
    }
  }

  expiringBatches.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  return { lowStock, expiringBatches };
}

export function calculateWeightedAvgCostVnd(
  currentQty: number,
  currentAvgVnd: number,
  incomingQty: number,
  incomingTotalCostVnd: number,
): number {
  const newQty = currentQty + incomingQty;
  if (newQty <= 0) return 0;
  return Math.round((currentQty * currentAvgVnd + incomingTotalCostVnd) / newQty);
}

export interface StocktakePreviewLine {
  itemId: string;
  expectedQty: number;
  countedQty: number;
  varianceQty: number;
  unitCostVnd: number;
  varianceValueVnd: number;
}

export interface StocktakePreview {
  lines: StocktakePreviewLine[];
  totalAbsVarianceVnd: number;
  adminRequired: boolean;
}

export function evaluateStocktakePreview(
  entries: Array<{ itemId: string; countedQty: number }>,
  levels: StockLevelRecord[],
): StocktakePreview {
  const levelByItem = new Map(levels.map((l) => [l.itemId, l]));
  let totalAbsVarianceVnd = 0;
  const lines: StocktakePreviewLine[] = entries.map((entry) => {
    const level = levelByItem.get(entry.itemId);
    const expectedQty = level?.qtyBase ?? 0;
    const unitCostVnd = level?.avgCostVnd ?? 0;
    const varianceQty = Math.round((entry.countedQty - expectedQty) * 1000) / 1000;
    const varianceValueVnd = Math.round(varianceQty * unitCostVnd);
    totalAbsVarianceVnd += Math.abs(varianceValueVnd);
    return {
      itemId: entry.itemId,
      expectedQty,
      countedQty: entry.countedQty,
      varianceQty,
      unitCostVnd,
      varianceValueVnd,
    };
  });

  return {
    lines,
    totalAbsVarianceVnd,
    adminRequired: totalAbsVarianceVnd >= ADMIN_VARIANCE_THRESHOLD_VND,
  };
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function validateWasteInput(input: {
  itemId: string;
  qtyBase: number;
  reason: string;
}): ValidationResult {
  if (!input.itemId) {
    return { valid: false, error: 'Vui lòng chọn nguyên liệu.' };
  }
  if (!Number.isFinite(input.qtyBase) || input.qtyBase <= 0) {
    return { valid: false, error: 'Số lượng hao hụt phải lớn hơn 0.' };
  }
  const trimmed = input.reason.trim();
  if (trimmed.length < 3 || trimmed.length > 300) {
    return { valid: false, error: 'Vui lòng nhập lý do hao hụt (tối thiểu 3 ký tự).' };
  }
  return { valid: true };
}

export function validateReceiveLine(input: {
  poLineId: string;
  qtyReceived: number;
  unitCostVnd: number;
}): ValidationResult {
  if (!input.poLineId) {
    return { valid: false, error: 'Thiếu dòng đơn đặt hàng.' };
  }
  if (!Number.isFinite(input.qtyReceived) || input.qtyReceived <= 0) {
    return { valid: false, error: 'Số lượng thực nhận phải lớn hơn 0.' };
  }
  if (!Number.isInteger(input.unitCostVnd) || input.unitCostVnd < 0) {
    return { valid: false, error: 'Đơn giá nhập phải là số nguyên VND không âm.' };
  }
  return { valid: true };
}

export function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')}đ`;
}
