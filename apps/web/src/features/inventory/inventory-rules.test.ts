import { describe, expect, it } from 'vitest';
import {
  ADMIN_VARIANCE_THRESHOLD_VND,
  calculateWeightedAvgCostVnd,
  computeStockAlerts,
  evaluateStocktakePreview,
  validateReceiveLine,
  validateWasteInput,
} from './inventory-rules';
import type { BatchRecord, InventoryItemRecord, StockLevelRecord } from './types';

const ITEMS: InventoryItemRecord[] = [
  {
    id: 'item-1',
    branchId: 'b1',
    sku: 'CF-01',
    name: 'Cà phê hạt',
    baseUnit: 'g',
    minQty: 500,
    expiryWarningDays: 14,
    isActive: true,
  },
  {
    id: 'item-2',
    branchId: 'b1',
    sku: 'MK-01',
    name: 'Sữa tươi',
    baseUnit: 'ml',
    minQty: 1000,
    expiryWarningDays: 5,
    isActive: true,
  },
];

const LEVELS: StockLevelRecord[] = [
  { id: 'sl-1', branchId: 'b1', itemId: 'item-1', qtyBase: 400, avgCostVnd: 250, updatedAt: '2026-12-18T00:00:00Z' },
  { id: 'sl-2', branchId: 'b1', itemId: 'item-2', qtyBase: 3000, avgCostVnd: 35, updatedAt: '2026-12-18T00:00:00Z' },
];

const BATCHES: BatchRecord[] = [
  {
    id: 'bat-late',
    branchId: 'b1',
    itemId: 'item-1',
    poId: null,
    lotCode: 'LOT-LATE',
    expiryDate: '2026-12-28',
    qtyInitial: 1000,
    qtyRemaining: 400,
    unitCostVnd: 250,
    receivedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'bat-exp',
    branchId: 'b1',
    itemId: 'item-2',
    poId: null,
    lotCode: 'LOT-OLD',
    expiryDate: '2026-12-17',
    qtyInitial: 1000,
    qtyRemaining: 500,
    unitCostVnd: 35,
    receivedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'bat-empty',
    branchId: 'b1',
    itemId: 'item-2',
    poId: null,
    lotCode: 'LOT-EMPTY',
    expiryDate: '2026-12-15',
    qtyInitial: 1000,
    qtyRemaining: 0,
    unitCostVnd: 35,
    receivedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'bat-ok',
    branchId: 'b1',
    itemId: 'item-2',
    poId: null,
    lotCode: 'LOT-FRESH',
    expiryDate: '2027-02-01',
    qtyInitial: 2500,
    qtyRemaining: 2500,
    unitCostVnd: 35,
    receivedAt: '2026-12-10T00:00:00Z',
  },
];

describe('inventory-rules', () => {
  it('computes low-stock and FEFO expiring/expired alerts accurately', () => {
    const { lowStock, expiringBatches } = computeStockAlerts(
      ITEMS,
      LEVELS,
      BATCHES,
      '2026-12-18',
    );

    expect(lowStock).toHaveLength(1);
    expect(lowStock[0]).toMatchObject({
      itemId: 'item-1',
      qtyBase: 400,
      minQty: 500,
      severity: 'warning',
    });

    // bat-empty (qtyRemaining=0) and bat-ok (45 days left > 5) excluded; sorted FEFO
    expect(expiringBatches).toHaveLength(2);
    expect(expiringBatches[0]).toMatchObject({
      batchId: 'bat-exp',
      status: 'expired',
      daysLeft: -1,
    });
    expect(expiringBatches[1]).toMatchObject({
      batchId: 'bat-late',
      status: 'expiring_soon',
      daysLeft: 10,
    });
  });

  it('calculates integer VND weighted average cost', () => {
    expect(calculateWeightedAvgCostVnd(1000, 200, 1000, 300000)).toBe(250);
    expect(calculateWeightedAvgCostVnd(0, 0, 500, 125000)).toBe(250);
    expect(calculateWeightedAvgCostVnd(0, 0, 0, 0)).toBe(0);
  });

  it('evaluates stocktake preview and enforces 500,000 VND admin threshold', () => {
    const small = evaluateStocktakePreview(
      [{ itemId: 'item-1', countedQty: 300 }],
      LEVELS,
    );
    expect(small.totalAbsVarianceVnd).toBe(25000);
    expect(small.adminRequired).toBe(false);

    const large = evaluateStocktakePreview(
      [{ itemId: 'item-1', countedQty: 2400 }],
      LEVELS,
    );
    expect(large.totalAbsVarianceVnd).toBe(500000);
    expect(large.adminRequired).toBe(true);
    expect(ADMIN_VARIANCE_THRESHOLD_VND).toBe(500000);
  });

  it('validates waste input with mandatory reason >= 3 chars', () => {
    expect(validateWasteInput({ itemId: 'item-1', qtyBase: 50, reason: '  ' }).valid).toBe(false);
    expect(validateWasteInput({ itemId: 'item-1', qtyBase: 50, reason: 'ab' }).valid).toBe(false);
    expect(validateWasteInput({ itemId: 'item-1', qtyBase: 0, reason: 'Đổ hỏng' }).valid).toBe(false);
    expect(
      validateWasteInput({ itemId: 'item-1', qtyBase: 50, reason: 'Đổ bể khi pha chế' }).valid,
    ).toBe(true);
  });

  it('validates PO receive line quantity and integer VND cost', () => {
    expect(validateReceiveLine({ poLineId: 'l1', qtyReceived: 0, unitCostVnd: 10000 }).valid).toBe(
      false,
    );
    expect(
      validateReceiveLine({ poLineId: 'l1', qtyReceived: 2, unitCostVnd: -100 }).valid,
    ).toBe(false);
    expect(
      validateReceiveLine({ poLineId: 'l1', qtyReceived: 2, unitCostVnd: 100.5 }).valid,
    ).toBe(false);
    expect(
      validateReceiveLine({ poLineId: 'l1', qtyReceived: 2, unitCostVnd: 200000 }).valid,
    ).toBe(true);
  });
});
