import { describe, expect, it, vi } from 'vitest';
import {
  classifyReportError,
  clearInventoryAlertCache,
  computeComparisonRange,
  computeDashboardMetrics,
  computeStoreStatus,
  extractInventoryAlerts,
  fetchInventoryAlertsCached,
  formatCompactVnd,
  formatDeltaPct,
  formatPctVN,
  getTargetProgress,
  isValidUuid,
  REPORT_STATUS_THRESHOLDS,
  type StoreStatusInput,
} from './report-metrics';
import type { InventoryClient, InventorySnapshot } from '../inventory/types';
import { ReportApiError, type ReportDashboardData } from './types';

function makeBaseStatusInput(overrides: Partial<StoreStatusInput> = {}): StoreStatusInput {
  const revenueVnd = overrides.revenueVnd ?? 5_000_000;
  const targetProgress =
    overrides.targetProgress ??
    getTargetProgress({
      revenueVnd,
      dailyRevenueTargetVnd: 5_000_000,
      from: '2026-12-18',
      to: '2026-12-18',
      now: new Date('2026-12-19T02:30:00.000Z'),
    });
  return {
    revenueVnd,
    comparableRevenueVnd: overrides.comparableRevenueVnd ?? revenueVnd,
    compareRevenueVnd: 4_800_000,
    foodCostPct: 30,
    foodCostMaxPct: REPORT_STATUS_THRESHOLDS.defaultFoodCostMaxPct,
    laborCostPct: 20,
    laborCostMaxPct: REPORT_STATUS_THRESHOLDS.defaultLaborCostMaxPct,
    laborActionTo: '/admin/payroll',
    targetProgress,
    hasApprovedLabor: true,
    reconciliationStatus: 'exact',
    paymentDiffTotalVnd: 0,
    invoiceDiffTotalVnd: 0,
    missingPunchOutCount: 0,
    lateCount: 0,
    absVarianceVnd: 0,
    wasteCostVnd: 0,
    inventoryAlerts: { lowStock: [], expiringBatches: [] },
    inventoryFailed: false,
    compareFailed: false,
    canViewInventory: true,
    ...overrides,
  };
}

describe('computeStoreStatus', () => {
  it('returns critical when reconciliation has payment or invoice diff', () => {
    const res = computeStoreStatus(
      makeBaseStatusInput({
        reconciliationStatus: 'mismatch',
        paymentDiffTotalVnd: 50_000,
      }),
    );
    expect(res.level).toBe('critical');
    expect(res.label).toBe('Khẩn cấp');
    expect(res.reconciliationStatus).toBe('mismatch');
    expect(res.alerts[0]?.category).toBe('reconciliation');
  });

  it('returns critical when inventory item is below minQty and user can view inventory', () => {
    const res = computeStoreStatus(
      makeBaseStatusInput({
        inventoryAlerts: {
          lowStock: [
            {
              itemId: 'i1',
              itemName: 'Sữa tươi thanh trùng',
              qtyBase: 2,
              minQty: 10,
              baseUnit: 'lít',
            },
          ],
          expiringBatches: [],
        },
      }),
    );
    expect(res.level).toBe('critical');
    expect(res.reconciliationStatus).toBe('exact');
    expect(res.alerts[0]?.title).toContain('Sữa tươi thanh trùng');
  });

  it('hides inventory alerts when canViewInventory is false', () => {
    const res = computeStoreStatus(
      makeBaseStatusInput({
        canViewInventory: false,
        inventoryAlerts: {
          lowStock: [
            { itemId: 'i1', itemName: 'Cà phê hạt', qtyBase: 1, minQty: 5, baseUnit: 'kg' },
          ],
          expiringBatches: [],
        },
      }),
    );
    expect(res.level).toBe('ok');
    expect(res.alerts).toHaveLength(0);
  });

  it('returns warning for food cost > 35%, revenue < 70%, missing punch out, or expiring batch', () => {
    const res = computeStoreStatus(
      makeBaseStatusInput({
        foodCostPct: 38.4,
        revenueVnd: 3_000_000,
        compareRevenueVnd: 5_000_000,
        missingPunchOutCount: 2,
        inventoryAlerts: {
          lowStock: [],
          expiringBatches: [
            {
              batchId: 'b1',
              itemId: 'i2',
              itemName: 'Syrup đào',
              lotCode: 'LOT-1',
              expiryDate: '2026-12-21',
              daysLeft: 2,
              qtyRemaining: 3,
              baseUnit: 'chai',
            },
          ],
        },
      }),
    );
    expect(res.level).toBe('warning');
    expect(res.label).toBe('Cần chú ý');
    expect(res.alerts.map((a) => a.category)).toEqual(
      expect.arrayContaining(['cost', 'revenue', 'inventory', 'attendance']),
    );
  });

  it('returns insufficient (never ok) when target is missing or labor is not approved', () => {
    const unsetTarget = getTargetProgress({
      revenueVnd: 5_000_000,
      dailyRevenueTargetVnd: null,
      from: '2026-12-18',
      to: '2026-12-18',
    });
    const noTarget = computeStoreStatus(makeBaseStatusInput({ targetProgress: unsetTarget }));
    expect(noTarget.level).toBe('insufficient');
    expect(noTarget.label).toBe('Chưa đủ dữ liệu');

    const noLabor = computeStoreStatus(makeBaseStatusInput({ hasApprovedLabor: false }));
    expect(noLabor.level).toBe('insufficient');
    expect(noLabor.summary).toContain('chưa chốt lương kỳ này');
  });

  it('returns ok when no alerts and all required data is present', () => {
    const res = computeStoreStatus(makeBaseStatusInput());
    expect(res.level).toBe('ok');
    expect(res.label).toBe('Ổn');
    expect(res.reconciliationStatus).toBe('exact');
    expect(res.summary).toContain('100% mục tiêu');
  });

  it('sorts critical alerts before warning alerts', () => {
    const res = computeStoreStatus(
      makeBaseStatusInput({
        foodCostPct: 40,
        missingPunchOutCount: 1,
        inventoryAlerts: {
          lowStock: [{ itemId: 'i1', itemName: 'Đá viên', qtyBase: 0, minQty: 20, baseUnit: 'kg' }],
          expiringBatches: [],
        },
      }),
    );
    expect(res.alerts[0]?.severity).toBe('critical');
    expect(res.alerts[res.alerts.length - 1]?.severity).toBe('warning');
  });
});

describe('computeComparisonRange (Asia/Ho_Chi_Minh)', () => {
  // 2026-12-19T09:30:00+07:00 is Saturday (T7) in Vietnam
  const satMorningVN = new Date('2026-12-19T02:30:00.000Z');

  it('compares today against same weekday last week up to last COMPLETED VN hour', () => {
    const cmp = computeComparisonRange('today', '2026-12-19', '2026-12-19', 'auto', satMorningVN);
    expect(cmp).not.toBeNull();
    expect(cmp?.from).toBe('2026-12-12');
    expect(cmp?.to).toBe('2026-12-12');
    expect(cmp?.cutoffHour).toBe(8);
    expect(cmp?.label).toBe('so với T7 tuần trước, đến hết 08h (độ mịn 1 giờ)');
  });

  it('compares 7d against immediately preceding 7 days', () => {
    const cmp = computeComparisonRange('7d', '2026-12-13', '2026-12-19', 'auto', satMorningVN);
    expect(cmp?.from).toBe('2026-12-06');
    expect(cmp?.to).toBe('2026-12-12');
    expect(cmp?.cutoffHour).toBeNull();
    expect(cmp?.label).toBe('so với 7 ngày trước');
  });

  it('compares month against same day of previous month and clamps month-end', () => {
    const march31VN = new Date('2026-03-31T04:00:00.000Z');
    const cmp = computeComparisonRange('month', '2026-03-01', '2026-03-31', 'auto', march31VN);
    expect(cmp?.from).toBe('2026-02-01');
    expect(cmp?.to).toBe('2026-02-28');
    expect(cmp?.label).toContain('tháng trước');
  });

  it('returns null when compareMode is none', () => {
    expect(computeComparisonRange('7d', '2026-12-13', '2026-12-19', 'none', satMorningVN)).toBeNull();
  });
});

describe('computeDashboardMetrics & helpers', () => {
  const sample: ReportDashboardData = {
    filters: { from: '2026-12-19', to: '2026-12-19', branchId: null },
    lastRefreshedAt: '2026-12-19T02:30:00.000Z',
    revenueDaily: [
      { branch_id: 'b1', report_date: '2026-12-19', method: 'cash', order_count: 10, payment_count: 10, revenue_vnd: 600_000 },
      { branch_id: 'b1', report_date: '2026-12-19', method: 'vietqr', order_count: 10, payment_count: 10, revenue_vnd: 400_000 },
    ],
    revenueHourly: [
      { report_hour: 8, order_count: 12, revenue_vnd: 600_000 },
      { report_hour: 9, order_count: 8, revenue_vnd: 400_000 },
    ],
    revenueByCategory: [{ category_name: 'Cà phê', items_sold: 20, revenue_vnd: 1_000_000 }],
    topItems: [
      { menu_item_id: 'm1', menu_item_name: 'Cà phê sữa đá', category_name: 'Cà phê', qty_sold: 15, revenue_vnd: 750_000 },
    ],
    cogsMargin: [
      { branch_id: 'b1', report_date: '2026-12-19', revenue_vnd: 1_000_000, cogs_vnd: 300_000, gross_profit_vnd: 700_000, gross_margin_bps: 7000 },
    ],
    laborCost: [],
    inventoryVariance: [],
    attendanceSummary: [],
    reconciliation: [
      {
        branch_id: 'b1',
        report_date: '2026-12-19',
        report_revenue_vnd: 1_000_000,
        payment_count: 20,
        payment_total_vnd: 1_000_000,
        invoice_count: 20,
        invoice_total_vnd: 1_000_000,
        payment_diff_vnd: 0,
        invoice_diff_vnd: 0,
      },
    ],
  };

  it('uses cutoffHour for same-time comparison on today preset and computes cash/vietqr split', () => {
    const compareSample: ReportDashboardData = {
      ...sample,
      revenueDaily: [
        { branch_id: 'b1', report_date: '2026-12-12', method: 'cash', order_count: 40, payment_count: 40, revenue_vnd: 2_000_000 },
      ],
      revenueHourly: [
        { report_hour: 8, order_count: 10, revenue_vnd: 500_000 },
        { report_hour: 9, order_count: 6, revenue_vnd: 300_000 },
        { report_hour: 15, order_count: 24, revenue_vnd: 1_200_000 }, // after 09:30 cutoff!
      ],
    };

    const metrics = computeDashboardMetrics(sample, compareSample, {
      from: '2026-12-12',
      to: '2026-12-12',
      label: 'so với T7 tuần trước, đến hết 08h (độ mịn 1 giờ)',
      cutoffHour: 8,
      cutoffTimeLabel: 'đến hết 08h',
    });

    expect(metrics.compareRevenueVnd).toBe(500_000); // only completed hour 8, excludes partial hour 9 and 15h
    expect(metrics.compareOrderCount).toBe(10);
    expect(metrics.comparableRevenueVnd).toBe(600_000); // current completed hour 8 only
    expect(metrics.comparableOrderCount).toBe(12);
    expect(metrics.cashPct).toBe(60);
    expect(metrics.vietqrPct).toBe(40);
    expect(metrics.otherPct).toBe(0);
    expect(metrics.hasApprovedLabor).toBe(false);
    expect(metrics.foodCostPct).toBeCloseTo(30, 1);
  });

  it('extracts low stock and expiring batches accurately', () => {
    const snapshot: InventorySnapshot = {
      items: [
        { id: 'i1', branchId: 'b1', sku: 'S1', name: 'Sữa tươi', baseUnit: 'lít', minQty: 10, expiryWarningDays: 3, isActive: true },
      ],
      conversions: [],
      suppliers: [],
      levels: [{ id: 'l1', branchId: 'b1', itemId: 'i1', qtyBase: 4, avgCostVnd: 30_000, updatedAt: '2026-12-19T00:00:00Z' }],
      batches: [
        {
          id: 'bt1',
          branchId: 'b1',
          itemId: 'i1',
          poId: null,
          lotCode: 'L01',
          expiryDate: '2026-12-21',
          qtyInitial: 10,
          qtyRemaining: 4,
          unitCostVnd: 30_000,
          receivedAt: '2026-12-15T00:00:00Z',
        },
      ],
      purchaseOrders: [],
      stocktakes: [],
      movements: [],
    };
    const alerts = extractInventoryAlerts(snapshot, new Date('2026-12-19T03:00:00Z'));
    expect(alerts.lowStock).toHaveLength(1);
    expect(alerts.expiringBatches).toHaveLength(1);
    expect(alerts.expiringBatches[0]?.daysLeft).toBe(2);
  });

  it('formats compact VND and delta pct cleanly', () => {
    expect(formatCompactVnd(2_450_000)).toBe('2,5tr');
    expect(formatCompactVnd(450_000)).toBe('450k');
    expect(formatDeltaPct(112, 100).text).toBe('↑ 12,0%');
    expect(formatDeltaPct(90, 100).text).toBe('↓ 10,0%');
  });
});

// =============================================================================
// Comprehensive edge-case tests: A (Time), B (Data), C (Storage), D (Consistency)
// =============================================================================
import {
  computeDatePresetRange,
  diffDaysInclusive,
  formatFullVnd,
  getVietnamNowParts,
  loadReportTargets,
  loadSavedReportFilters,
} from './report-metrics';

function makeEmptyReportData(from = '2026-12-19', to = '2026-12-19'): ReportDashboardData {
  return {
    filters: { from, to, branchId: null },
    lastRefreshedAt: '2026-12-19T02:30:00.000Z',
    revenueDaily: [],
    revenueHourly: [],
    revenueByCategory: [],
    topItems: [],
    cogsMargin: [],
    laborCost: [],
    inventoryVariance: [],
    attendanceSummary: [],
    reconciliation: [],
  };
}

describe('A. Time & timezone edge cases (Asia/Ho_Chi_Minh)', () => {
  it('A1: "Hôm nay" at 00:05 VN (still previous day in UTC & America/Los_Angeles) and 23:59 VN', () => {
    // 2026-12-19 00:05 +07:00 = 2026-12-18 17:05 UTC = 2026-12-18 09:05 PST
    const vn0005 = new Date('2026-12-18T17:05:00.000Z');
    const parts0005 = getVietnamNowParts(vn0005);
    expect(parts0005.dateStr).toBe('2026-12-19');
    expect(parts0005.hour).toBe(0);
    expect(parts0005.minute).toBe(5);
    expect(parts0005.timeLabel).toBe('00:05');

    const range0005 = computeDatePresetRange('today', vn0005);
    expect(range0005).toEqual({ from: '2026-12-19', to: '2026-12-19' });

    const cmp0005 = computeComparisonRange('today', range0005.from, range0005.to, 'auto', vn0005);
    expect(cmp0005).not.toBeNull();
    expect(cmp0005?.from).toBe('2026-12-12');
    expect(cmp0005?.to).toBe('2026-12-12');
    expect(cmp0005?.cutoffHour).toBe(-1);
    expect(cmp0005?.cutoffTimeLabel).toBe('chưa hết giờ 00h');
    expect(cmp0005?.label).toBe('so với T7 tuần trước (chưa hết giờ 00h)');

    // 2026-12-19 23:59 +07:00 = 2026-12-19 16:59 UTC
    const vn2359 = new Date('2026-12-19T16:59:00.000Z');
    const range2359 = computeDatePresetRange('today', vn2359);
    expect(range2359).toEqual({ from: '2026-12-19', to: '2026-12-19' });

    const cmp2359 = computeComparisonRange('today', range2359.from, range2359.to, 'auto', vn2359);
    expect(cmp2359?.from).toBe('2026-12-12');
    expect(cmp2359?.to).toBe('2026-12-12');
    expect(cmp2359?.cutoffHour).toBe(22);
    expect(cmp2359?.cutoffTimeLabel).toBe('đến hết 22h');
    expect(cmp2359?.label).toBe('so với T7 tuần trước, đến hết 22h (độ mịn 1 giờ)');
  });

  it('A2: "Tháng này" on day 31, day 30, leap-year 29/02, and day 1 compares to previous month without invalid dates', () => {
    // March 31, 2026 (non-leap) -> Feb 1..28, 2026
    const mar31 = new Date('2026-03-31T04:00:00.000Z');
    const cmpMar31 = computeComparisonRange('month', '2026-03-01', '2026-03-31', 'auto', mar31);
    expect(cmpMar31?.from).toBe('2026-02-01');
    expect(cmpMar31?.to).toBe('2026-02-28');
    expect(cmpMar31?.label).toContain('28');

    // March 30, 2026 (non-leap) -> Feb 1..28, 2026
    const mar30 = new Date('2026-03-30T04:00:00.000Z');
    const cmpMar30 = computeComparisonRange('month', '2026-03-01', '2026-03-30', 'auto', mar30);
    expect(cmpMar30?.from).toBe('2026-02-01');
    expect(cmpMar30?.to).toBe('2026-02-28');

    // May 31, 2026 -> April 1..30, 2026
    const may31 = new Date('2026-05-31T04:00:00.000Z');
    const cmpMay31 = computeComparisonRange('month', '2026-05-01', '2026-05-31', 'auto', may31);
    expect(cmpMay31?.from).toBe('2026-04-01');
    expect(cmpMay31?.to).toBe('2026-04-30');

    // Leap year: Feb 29, 2024 -> Jan 1..29, 2024
    const feb29Leap = new Date('2024-02-29T04:00:00.000Z');
    const cmpFeb29 = computeComparisonRange('month', '2024-02-01', '2024-02-29', 'auto', feb29Leap);
    expect(cmpFeb29?.from).toBe('2024-01-01');
    expect(cmpFeb29?.to).toBe('2024-01-29');

    // Leap year: March 31, 2024 -> Feb 1..29, 2024
    const mar31Leap = new Date('2024-03-31T04:00:00.000Z');
    const cmpMar31Leap = computeComparisonRange('month', '2024-03-01', '2024-03-31', 'auto', mar31Leap);
    expect(cmpMar31Leap?.from).toBe('2024-02-01');
    expect(cmpMar31Leap?.to).toBe('2024-02-29');

    // Day 1 of month (March 1, 2026): MUST compare to Feb 1, 2026 (same day prev month), NOT 7 days ago!
    const mar01 = new Date('2026-03-01T04:00:00.000Z');
    const rangeMar01 = computeDatePresetRange('month', mar01);
    expect(rangeMar01).toEqual({ from: '2026-03-01', to: '2026-03-01' });
    const cmpMar01 = computeComparisonRange('month', rangeMar01.from, rangeMar01.to, 'auto', mar01);
    expect(cmpMar01?.from).toBe('2026-02-01');
    expect(cmpMar01?.to).toBe('2026-02-01');
    expect(cmpMar01?.label).toContain('tháng trước');

    // Day 1 of year (Jan 1, 2026): MUST compare to Dec 1, 2025!
    const jan01 = new Date('2026-01-01T04:00:00.000Z');
    const cmpJan01 = computeComparisonRange('month', '2026-01-01', '2026-01-01', 'auto', jan01);
    expect(cmpJan01?.from).toBe('2025-12-01');
    expect(cmpJan01?.to).toBe('2025-12-01');
  });

  it('A3: "7 ngày" and "30 ngày" across month and year boundaries', () => {
    const jan03 = new Date('2026-01-03T04:00:00.000Z');
    const r7 = computeDatePresetRange('7d', jan03);
    expect(r7).toEqual({ from: '2025-12-28', to: '2026-01-03' });
    const cmp7 = computeComparisonRange('7d', r7.from, r7.to, 'auto', jan03);
    expect(cmp7?.from).toBe('2025-12-21');
    expect(cmp7?.to).toBe('2025-12-27');

    const r30 = computeDatePresetRange('30d', jan03);
    expect(r30).toEqual({ from: '2025-12-05', to: '2026-01-03' });
    const cmp30 = computeComparisonRange('30d', r30.from, r30.to, 'auto', jan03);
    expect(cmp30?.from).toBe('2025-11-05');
    expect(cmp30?.to).toBe('2025-12-04');

    // Leap year Feb -> Mar boundary
    const mar05Leap = new Date('2024-03-05T04:00:00.000Z');
    const r7Leap = computeDatePresetRange('7d', mar05Leap);
    expect(r7Leap).toEqual({ from: '2024-02-28', to: '2024-03-05' });
    expect(diffDaysInclusive(r7Leap.from, r7Leap.to)).toBe(7);
  });

  it('A4: custom range edge cases: from > to, very long range, 1-day range', () => {
    const now = new Date('2026-12-19T04:00:00.000Z');
    // 1-day custom in the past: 'auto' compares same weekday last week (-7d), 'prev' compares previous day (-1d)
    const cmp1dAuto = computeComparisonRange('custom', '2026-12-10', '2026-12-10', 'auto', now);
    expect(cmp1dAuto?.from).toBe('2026-12-03');
    expect(cmp1dAuto?.to).toBe('2026-12-03');
    expect(cmp1dAuto?.label).toContain('tuần trước');

    const cmp1dPrev = computeComparisonRange('custom', '2026-12-10', '2026-12-10', 'prev', now);
    expect(cmp1dPrev?.from).toBe('2026-12-09');
    expect(cmp1dPrev?.to).toBe('2026-12-09');

    // from > to: must not crash or produce inverted comparison range (prevFrom > prevTo)
    const cmpInverted = computeComparisonRange('custom', '2026-12-20', '2026-12-10', 'auto', now);
    if (cmpInverted) {
      expect(cmpInverted.from <= cmpInverted.to).toBe(true);
    }

    // Very long range (e.g. 500 days): must not crash and must return valid ISO dates
    const cmpLong = computeComparisonRange('custom', '2025-01-01', '2026-12-19', 'auto', now);
    expect(cmpLong).not.toBeNull();
    expect(cmpLong!.from <= cmpLong!.to).toBe(true);
    expect(cmpLong!.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(cmpLong!.to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('B. Data edge cases (metrics, formatting, status)', () => {
  it('B1: empty API response produces zeroed/null metrics without NaN, Infinity, or -0', () => {
    const empty = makeEmptyReportData();
    const metrics = computeDashboardMetrics(empty, makeEmptyReportData('2026-12-12', '2026-12-12'), {
      from: '2026-12-12',
      to: '2026-12-12',
      label: 'so với T7 tuần trước, đến 00:05',
      cutoffHour: 0,
      cutoffTimeLabel: '00:05',
    });

    expect(metrics.revenueVnd).toBe(0);
    expect(metrics.orderCount).toBe(0);
    expect(metrics.aovVnd).toBe(0);
    expect(metrics.cashPct).toBe(0);
    expect(metrics.vietqrPct).toBe(0);
    expect(metrics.grossMarginPct).toBeNull();
    expect(metrics.foodCostPct).toBeNull();
    expect(metrics.laborCostPct).toBeNull();
    expect(metrics.trendPoints).toHaveLength(0);
    expect(metrics.hourlyPoints).toHaveLength(0);
    expect(metrics.topItems).toHaveLength(0);
    expect(metrics.categories).toHaveLength(0);

    // No -0 anywhere
    expect(formatFullVnd(-0)).toBe('0 ₫');
    expect(formatFullVnd(-0.1)).toBe('0 ₫');
    expect(formatCompactVnd(-0)).toBe('0');
    expect(formatCompactVnd(Number.NaN)).toBe('0');
    expect(formatCompactVnd(Number.POSITIVE_INFINITY)).toBe('0');

    const status = computeStoreStatus(
      makeBaseStatusInput({
        revenueVnd: 0,
        comparableRevenueVnd: 0,
        compareRevenueVnd: 0,
        foodCostPct: null,
        laborCostPct: null,
        targetProgress: getTargetProgress({
          revenueVnd: 0,
          dailyRevenueTargetVnd: null,
          from: '2026-12-19',
          to: '2026-12-19',
        }),
        hasApprovedLabor: false,
        reconciliationStatus: 'missing',
      }),
    );
    expect(status.level).toBe('insufficient');
    expect(status.label).toBe('Chưa đủ dữ liệu');
  });

  it('B2: revenue = 0 with cogs > 0 does not produce Infinity% or NaN%', () => {
    const data: ReportDashboardData = {
      ...makeEmptyReportData(),
      cogsMargin: [
        {
          branch_id: 'b1',
          report_date: '2026-12-19',
          revenue_vnd: 0,
          cogs_vnd: 250_000,
          gross_profit_vnd: -250_000,
          gross_margin_bps: 0,
        },
      ],
    };
    const metrics = computeDashboardMetrics(data, null, null);
    expect(metrics.revenueVnd).toBe(0);
    expect(metrics.cogsVnd).toBe(250_000);
    expect(metrics.grossProfitVnd).toBe(-250_000);
    expect(metrics.foodCostPct).toBeNull();
    expect(metrics.grossMarginPct).toBeNull();
    expect(Number.isFinite(metrics.grossProfitVnd)).toBe(true);
  });

  it('B3: empty comparison period returns "Chưa có kỳ so sánh" instead of +∞% or 0%', () => {
    const dZero = formatDeltaPct(500_000, 0);
    expect(dZero.direction).toBe('none');
    expect(dZero.pct).toBeNull();
    expect(dZero.text).toBe('Chưa có kỳ so sánh');

    const dNull = formatDeltaPct(500_000, null);
    expect(dNull.direction).toBe('none');
    expect(dNull.text).toBe('Chưa có kỳ so sánh');

    const dNaN = formatDeltaPct(500_000, Number.NaN);
    expect(dNaN.direction).toBe('none');
    expect(dNaN.text).toBe('Chưa có kỳ so sánh');
  });

  it('B5: very large (billions) and very small values format compactly cleanly (k, tr, tỷ)', () => {
    expect(formatCompactVnd(1_500_000_000)).toBe('1,5tỷ');
    expect(formatCompactVnd(12_345_678_900)).toBe('12,3tỷ');
    expect(formatCompactVnd(999_999)).toBe('1tr');
    expect(formatCompactVnd(999_999_999)).toBe('1tỷ');
    expect(formatCompactVnd(500)).toBe('500');
    expect(formatCompactVnd(0)).toBe('0');
  });
});

describe('C. localStorage robustness', () => {
  it('C3: loadReportTargets handles corrupted JSON, negative, NaN, string, and out-of-range values safely', () => {
    const KEY = 'coffeemanage.reports.targets.v1';

    window.localStorage.setItem(KEY, '{broken json');
    expect(loadReportTargets()).toEqual({
      dailyRevenueTargetVnd: null,
      foodCostMaxPct: 35,
      laborCostMaxPct: 25,
    });

    window.localStorage.setItem(KEY, 'null');
    expect(loadReportTargets()).toEqual({
      dailyRevenueTargetVnd: null,
      foodCostMaxPct: 35,
      laborCostMaxPct: 25,
    });

    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        dailyRevenueTargetVnd: -500000,
        foodCostMaxPct: 'abc',
        laborCostMaxPct: 250,
      }),
    );
    expect(loadReportTargets()).toEqual({
      dailyRevenueTargetVnd: null,
      foodCostMaxPct: 35,
      laborCostMaxPct: 25,
    });

    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        dailyRevenueTargetVnd: '5000000',
        foodCostMaxPct: -10,
        laborCostMaxPct: 0,
      }),
    );
    expect(loadReportTargets()).toEqual({
      dailyRevenueTargetVnd: null,
      foodCostMaxPct: 35,
      laborCostMaxPct: 25,
    });
  });

  it('C3b: loadSavedReportFilters handles corrupted JSON safely', () => {
    const KEY = 'coffeemanage.reports.filters.v1';
    window.localStorage.setItem(KEY, '{corrupt');
    expect(loadSavedReportFilters()).toBeNull();
  });
});

describe('D. Data consistency invariants', () => {
  it('D1: cash + vietqr = total revenue, sum(hourly bars) = period revenue even with multi-branch duplicate hours, top items sharePct is consistent', () => {
    const multiBranchData: ReportDashboardData = {
      filters: { from: '2026-12-19', to: '2026-12-19', branchId: null },
      lastRefreshedAt: '2026-12-19T09:00:00.000Z',
      revenueDaily: [
        { branch_id: 'b1', report_date: '2026-12-19', method: 'cash', order_count: 10, payment_count: 10, revenue_vnd: 600_000 },
        { branch_id: 'b1', report_date: '2026-12-19', method: 'vietqr', order_count: 5, payment_count: 5, revenue_vnd: 400_000 },
        { branch_id: 'b2', report_date: '2026-12-19', method: 'cash', order_count: 4, payment_count: 4, revenue_vnd: 300_000 },
        { branch_id: 'b2', report_date: '2026-12-19', method: 'vietqr', order_count: 6, payment_count: 6, revenue_vnd: 700_000 },
      ],
      // Duplicate report_hour=9 (e.g. from 2 branches) must be summed, NOT overwritten!
      revenueHourly: [
        { report_hour: 8, order_count: 10, revenue_vnd: 800_000 },
        { report_hour: 9, order_count: 7, revenue_vnd: 500_000 },
        { report_hour: 9, order_count: 8, revenue_vnd: 700_000 },
      ],
      revenueByCategory: [
        { category_name: 'Cà phê', items_sold: 20, revenue_vnd: 1_200_000 },
        { category_name: 'Trà', items_sold: 15, revenue_vnd: 800_000 },
      ],
      topItems: [
        { menu_item_id: 'm1', menu_item_name: 'Cà phê sữa', category_name: 'Cà phê', qty_sold: 15, revenue_vnd: 900_000 },
        { menu_item_id: 'm2', menu_item_name: 'Trà đào', category_name: 'Trà', qty_sold: 12, revenue_vnd: 600_000 },
        { menu_item_id: 'm3', menu_item_name: 'Bạc xỉu', category_name: 'Cà phê', qty_sold: 10, revenue_vnd: 500_000 },
      ],
      cogsMargin: [],
      laborCost: [],
      inventoryVariance: [],
      attendanceSummary: [],
      reconciliation: [],
    };

    const metrics = computeDashboardMetrics(multiBranchData, null, null);

    // 1. Cash + VietQR = Total revenue
    expect(metrics.cashVnd + metrics.vietqrVnd).toBe(metrics.revenueVnd);
    expect(metrics.cashPct + metrics.vietqrPct).toBe(100);

    // 2. Sum of hourly columns = Total revenue & order count
    const hourlyRevSum = metrics.hourlyPoints.reduce((s, p) => s + p.revenueVnd, 0);
    const hourlyOrderSum = metrics.hourlyPoints.reduce((s, p) => s + p.orderCount, 0);
    expect(hourlyRevSum).toBe(metrics.revenueVnd);
    expect(hourlyOrderSum).toBe(metrics.orderCount);
    const h9 = metrics.hourlyPoints.find((p) => p.hour === 9);
    expect(h9?.revenueVnd).toBe(1_200_000);
    expect(h9?.orderCount).toBe(15);

    // 3. Top items sharePct sums to 100% when all items are included
    const topShareSum = metrics.topItems.reduce((s, item) => s + item.sharePct, 0);
    expect(topShareSum).toBeCloseTo(100, 5);
  });
});

// =============================================================================
// E. Review-driven regression & single-source-of-truth tests
// =============================================================================
describe('E. Review-driven fixes & single source of truth', () => {
  const nowVN = new Date('2026-12-19T02:30:00.000Z'); // 2026-12-19 09:30 VN (Saturday)

  it('E1: laborCostPct > laborCostMaxPct produces warning in computeStoreStatus with role-appropriate link', () => {
    const adminRes = computeStoreStatus(
      makeBaseStatusInput({
        laborCostPct: 38.5,
        laborCostMaxPct: 25,
        laborActionTo: '/admin/payroll',
      }),
    );
    expect(adminRes.level).toBe('warning');
    expect(adminRes.laborCostOver).toBe(true);
    const laborAlert = adminRes.alerts.find((a) => a.id === 'labor-cost-high');
    expect(laborAlert).toBeDefined();
    expect(laborAlert?.actionTo).toBe('/admin/payroll');
    expect(laborAlert?.detail).toContain('38,5%');

    const mgrRes = computeStoreStatus(
      makeBaseStatusInput({
        laborCostPct: 31,
        laborCostMaxPct: 25,
        laborActionTo: '/manager/schedule',
      }),
    );
    expect(mgrRes.level).toBe('warning');
    expect(mgrRes.alerts.find((a) => a.id === 'labor-cost-high')?.actionTo).toBe('/manager/schedule');
  });

  it('E2: inventoryFailed, compareFailed, or missing reconciliation NEVER returns ok', () => {
    const invFail = computeStoreStatus(makeBaseStatusInput({ inventoryFailed: true }));
    expect(invFail.level).toBe('insufficient');
    expect(invFail.summary).toContain('tồn kho');

    const cmpFail = computeStoreStatus(makeBaseStatusInput({ compareFailed: true }));
    expect(cmpFail.level).toBe('insufficient');
    expect(cmpFail.summary).toContain('kỳ so sánh');

    const missingRecon = computeStoreStatus(
      makeBaseStatusInput({ reconciliationStatus: 'missing' }),
    );
    expect(missingRecon.level).toBe('insufficient');
    expect(missingRecon.reconciliationStatus).toBe('missing');
    expect(missingRecon.summary).toContain('đối chiếu');
  });

  it('E3: getTargetProgress & computeStoreStatus agree: ended period 20% warns, ongoing today 20% does NOT warn, >150% is not clamped', () => {
    // Ended period at 20% of target -> warns in BOTH getTargetProgress and computeStoreStatus
    const endedLow = getTargetProgress({
      revenueVnd: 1_000_000,
      dailyRevenueTargetVnd: 5_000_000,
      from: '2026-12-18',
      to: '2026-12-18',
      now: nowVN,
    });
    expect(endedLow.actualPct).toBe(20);
    expect(endedLow.shouldWarn).toBe(true);
    const endedStatus = computeStoreStatus(
      makeBaseStatusInput({
        revenueVnd: 1_000_000,
        comparableRevenueVnd: 1_000_000,
        compareRevenueVnd: null,
        targetProgress: endedLow,
      }),
    );
    expect(endedStatus.level).toBe('warning');
    expect(endedStatus.alerts.some((a) => a.id === 'target-behind')).toBe(true);

    // Ongoing "Hôm nay" at 20% of target -> MUST NOT warn on target
    const todayLow = getTargetProgress({
      revenueVnd: 1_000_000,
      dailyRevenueTargetVnd: 5_000_000,
      from: '2026-12-19',
      to: '2026-12-19',
      now: nowVN,
    });
    expect(todayLow.actualPct).toBe(20);
    expect(todayLow.shouldWarn).toBe(false);
    const todayStatus = computeStoreStatus(
      makeBaseStatusInput({
        revenueVnd: 1_000_000,
        comparableRevenueVnd: 1_000_000,
        compareRevenueVnd: 1_000_000,
        targetProgress: todayLow,
      }),
    );
    expect(todayStatus.level).toBe('ok');
    expect(todayStatus.alerts.some((a) => a.id === 'target-behind')).toBe(false);

    // Over 150% (e.g. 200%) -> actualPct is 200 (not clamped), barWidthPct is 100
    const over200 = getTargetProgress({
      revenueVnd: 10_000_000,
      dailyRevenueTargetVnd: 5_000_000,
      from: '2026-12-18',
      to: '2026-12-18',
      now: nowVN,
    });
    expect(over200.actualPct).toBe(200);
    expect(over200.barWidthPct).toBe(100);
    const ok200 = computeStoreStatus(
      makeBaseStatusInput({
        revenueVnd: 10_000_000,
        comparableRevenueVnd: 10_000_000,
        targetProgress: over200,
      }),
    );
    expect(ok200.summary).toContain('200% mục tiêu');
  });

  it('E4: today + compareMode="prev" compares against yesterday up to last completed hour', () => {
    const cmp = computeComparisonRange('today', '2026-12-19', '2026-12-19', 'prev', nowVN);
    expect(cmp).not.toBeNull();
    expect(cmp?.from).toBe('2026-12-18');
    expect(cmp?.to).toBe('2026-12-18');
    expect(cmp?.cutoffHour).toBe(8);
    expect(cmp?.label).toBe('so với hôm qua (T6), đến hết 08h (độ mịn 1 giờ)');
  });

  it('E5: trendPoints aligns comparison period by calendar day offset when comparison has missing days', () => {
    const current: ReportDashboardData = {
      ...makeEmptyReportData('2026-12-13', '2026-12-15'),
      revenueDaily: [
        { branch_id: 'b1', report_date: '2026-12-13', method: 'cash', order_count: 10, payment_count: 10, revenue_vnd: 1_000_000 },
        { branch_id: 'b1', report_date: '2026-12-14', method: 'cash', order_count: 10, payment_count: 10, revenue_vnd: 1_200_000 },
        { branch_id: 'b1', report_date: '2026-12-15', method: 'cash', order_count: 10, payment_count: 10, revenue_vnd: 1_500_000 },
      ],
    };
    // Comparison period 2026-12-06..2026-12-08 is missing 2026-12-07 (closed day)
    const compare: ReportDashboardData = {
      ...makeEmptyReportData('2026-12-06', '2026-12-08'),
      revenueDaily: [
        { branch_id: 'b1', report_date: '2026-12-06', method: 'cash', order_count: 8, payment_count: 8, revenue_vnd: 800_000 },
        { branch_id: 'b1', report_date: '2026-12-08', method: 'cash', order_count: 9, payment_count: 9, revenue_vnd: 900_000 },
      ],
    };
    const metrics = computeDashboardMetrics(current, compare, {
      from: '2026-12-06',
      to: '2026-12-08',
      label: 'so với 3 ngày trước',
      cutoffHour: null,
      cutoffTimeLabel: null,
    });
    expect(metrics.trendPoints.map((p) => [p.date, p.compareRevenueVnd])).toEqual([
      ['2026-12-13', 800_000],
      ['2026-12-14', 0], // missing day in comparison = 0, NOT shifted to 900_000!
      ['2026-12-15', 900_000],
    ]);
  });

  it('E6: laborCostPct fallback uses revenue-weighted average when labor_cost_vnd is null', () => {
    const data: ReportDashboardData = {
      ...makeEmptyReportData('2026-12-01', '2026-12-31'),
      laborCost: [
        {
          branch_id: 'b1',
          period_code: '2026-12',
          period_start: '2026-12-01',
          period_end: '2026-12-31',
          period_status: 'approved',
          employee_count: 5,
          labor_cost_vnd: null,
          revenue_vnd: 9_000_000,
          labor_cost_bps: 2000, // 20%
        },
        {
          branch_id: 'b2',
          period_code: '2026-12',
          period_start: '2026-12-01',
          period_end: '2026-12-31',
          period_status: 'approved',
          employee_count: 1,
          labor_cost_vnd: null,
          revenue_vnd: 1_000_000,
          labor_cost_bps: 5000, // 50%
        },
      ],
    };
    const metrics = computeDashboardMetrics(data, null, null);
    // Weighted: (20%*9M + 50%*1M) / 10M = 23%, NOT unweighted average 35%!
    expect(metrics.laborCostPct).toBeCloseTo(23, 5);
  });

  it('E7: payment split tracks "other" method separately instead of attributing to VietQR', () => {
    const data: ReportDashboardData = {
      ...makeEmptyReportData('2026-12-19', '2026-12-19'),
      revenueDaily: [
        { branch_id: 'b1', report_date: '2026-12-19', method: 'cash', order_count: 5, payment_count: 5, revenue_vnd: 500_000 },
        { branch_id: 'b1', report_date: '2026-12-19', method: 'vietqr', order_count: 3, payment_count: 3, revenue_vnd: 300_000 },
        { branch_id: 'b1', report_date: '2026-12-19', method: 'momo' as 'cash', order_count: 2, payment_count: 2, revenue_vnd: 200_000 },
      ],
    };
    const metrics = computeDashboardMetrics(data, null, null);
    expect(metrics.cashPct).toBe(50);
    expect(metrics.vietqrPct).toBe(30);
    expect(metrics.otherVnd).toBe(200_000);
    expect(metrics.otherPct).toBe(20);
  });

  it('E8: formatPctVN uses Vietnamese comma and isValidUuid validates UUIDs strictly', () => {
    expect(formatPctVN(38.45, 1)).toBe('38,5%');
    expect(formatPctVN(12, 0)).toBe('12%');
    expect(isValidUuid('11111111-1111-1111-1111-111111111111')).toBe(true);
    expect(isValidUuid('not-a-uuid')).toBe(false);
    expect(isValidUuid('../../etc')).toBe(false);
  });

  it('E9: fetchInventoryAlertsCached caches for 60s and isolates by userId and branchId', async () => {
    clearInventoryAlertCache();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-19T03:00:00Z'));

    const emptySnap: InventorySnapshot = {
      items: [],
      conversions: [],
      suppliers: [],
      levels: [],
      batches: [],
      purchaseOrders: [],
      stocktakes: [],
      movements: [],
    };
    const listSnapshot = vi.fn(async () => emptySnap);
    const client = { listSnapshot } as unknown as InventoryClient;

    // 1st call for user A, branch 1 -> fetches
    await fetchInventoryAlertsCached(client, 'b1', 'user-a');
    expect(listSnapshot).toHaveBeenCalledTimes(1);

    // 2nd call within 60s for same user A, branch 1 -> cache hit
    vi.advanceTimersByTime(30_000);
    await fetchInventoryAlertsCached(client, 'b1', 'user-a');
    expect(listSnapshot).toHaveBeenCalledTimes(1);

    // Different branch for user A -> cache miss
    await fetchInventoryAlertsCached(client, 'b2', 'user-a');
    expect(listSnapshot).toHaveBeenCalledTimes(2);

    // Different user B for same branch 1 -> MUST cache miss (no cross-user leak)
    await fetchInventoryAlertsCached(client, 'b1', 'user-b');
    expect(listSnapshot).toHaveBeenCalledTimes(3);

    // After 60s TTL expires -> cache miss
    vi.advanceTimersByTime(31_000);
    await fetchInventoryAlertsCached(client, 'b1', 'user-a');
    expect(listSnapshot).toHaveBeenCalledTimes(4);

    vi.useRealTimers();
  });

  it('E10: loadSavedReportFilters rejects non-object JSON and non-string fields', () => {
    const KEY = 'coffeemanage.reports.filters.v1';
    window.localStorage.setItem(KEY, 'null');
    expect(loadSavedReportFilters()).toBeNull();
    window.localStorage.setItem(KEY, '123');
    expect(loadSavedReportFilters()).toBeNull();
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ preset: 99, from: { bad: true }, to: 123, branchId: ['x'], compareMode: null }),
    );
    expect(loadSavedReportFilters()).toEqual({});
  });

  it('E11: classifyReportError maps network, 401, 403, 5xx, invalid_data to distinct friendly Vietnamese messages and never leaks Failed to fetch', () => {
    const net1 = classifyReportError(new TypeError('Failed to fetch'));
    expect(net1.kind).toBe('network');
    expect(net1.requiresLogin).toBe(false);
    expect(net1.message).toBe('Không kết nối được máy chủ. Kiểm tra mạng rồi bấm Thử lại.');
    expect(net1.message).not.toMatch(/failed to fetch/i);

    const net2 = classifyReportError(new ReportApiError('network', 'Failed to fetch'));
    expect(net2.kind).toBe('network');
    expect(net2.message).toBe(net1.message);

    const unauth = classifyReportError(new ReportApiError('unauthorized', 'Invalid or expired token', { status: 401 }));
    expect(unauth.kind).toBe('unauthorized');
    expect(unauth.requiresLogin).toBe(true);
    expect(unauth.message).toContain('Phiên đăng nhập đã hết hạn');

    const forbidden = classifyReportError(new ReportApiError('forbidden', 'Forbidden', { status: 403 }));
    expect(forbidden.kind).toBe('forbidden');
    expect(forbidden.requiresLogin).toBe(false);
    expect(forbidden.message).toContain('không có quyền');

    const server = classifyReportError(new ReportApiError('server', 'Internal server error', { status: 503 }));
    expect(server.kind).toBe('server');
    expect(server.requiresLogin).toBe(false);
    expect(server.message).toContain('Máy chủ báo cáo đang gặp sự cố');

    const invalid = classifyReportError(new SyntaxError('Unexpected token < in JSON'));
    expect(invalid.kind).toBe('invalid_data');
    expect(invalid.requiresLogin).toBe(false);
    expect(invalid.message).toContain('không hợp lệ');

    // Every error kind has a distinct message
    const uniqueMessages = new Set([net1.message, unauth.message, forbidden.message, server.message, invalid.message]);
    expect(uniqueMessages.size).toBe(5);
  });

  it('E12: computeStoreStatus leads summary with critical & warning counts before details (safe for 375px line-clamp-2)', () => {
    const mixed = computeStoreStatus(
      makeBaseStatusInput({
        reconciliationStatus: 'mismatch',
        paymentDiffTotalVnd: 50_000,
        foodCostPct: 45,
        laborCostPct: 35,
        missingPunchOutCount: 2,
        lateCount: 4,
        absVarianceVnd: 100_000,
        inventoryAlerts: {
          lowStock: [
            { itemId: 'i1', itemName: 'Cà phê hạt', qtyBase: 100, minQty: 500, baseUnit: 'g' },
            { itemId: 'i2', itemName: 'Sữa tươi', qtyBase: 1, minQty: 5, baseUnit: 'lít' },
          ],
          expiringBatches: [],
        },
      }),
    );
    expect(mixed.level).toBe('critical');
    // 3 critical (1 mismatch + 2 lowStock) + 5 warnings (foodCost, laborCost, missingPunchOut, variance, late)
    expect(mixed.summary.startsWith('3 khẩn cấp, 5 cần chú ý — ')).toBe(true);

    const warnOnly = computeStoreStatus(
      makeBaseStatusInput({
        foodCostPct: 45,
        laborCostPct: 35,
        missingPunchOutCount: 2,
        lateCount: 4,
      }),
    );
    expect(warnOnly.level).toBe('warning');
    expect(warnOnly.summary.startsWith('4 cần chú ý — ')).toBe(true);
  });

  it('0014-2d: computeStoreStatus emits warning & ActionRequiredList alert for open stock_shortages (known cost & cost_unknown)', () => {
    const known = computeStoreStatus(
      makeBaseStatusInput({
        inventoryAlerts: {
          lowStock: [],
          expiringBatches: [],
          openShortages: { count: 2, estimatedCostVnd: 45_000, hasUnknownCost: false },
        },
      }),
    );
    expect(known.level).toBe('warning');
    expect(known.openShortagesCount).toBe(2);
    const alertKnown = known.alerts.find((a) => a.id === 'stock-shortages-open');
    expect(alertKnown).toBeDefined();
    expect(alertKnown?.severity).toBe('warning');
    expect(alertKnown?.title).toContain('2 mục thiếu hụt tồn kho chưa đối chiếu');
    expect(alertKnown?.title).toContain('ước tính giá vốn thiếu ≈');
    expect(alertKnown?.actionTo).toBe('/manager/inventory');

    const unknown = computeStoreStatus(
      makeBaseStatusInput({
        inventoryAlerts: {
          lowStock: [],
          expiringBatches: [],
          openShortages: { count: 1, estimatedCostVnd: 0, hasUnknownCost: true },
        },
      }),
    );
    expect(unknown.level).toBe('warning');
    expect(unknown.openShortagesHasUnknownCost).toBe(true);
    const alertUnknown = unknown.alerts.find((a) => a.id === 'stock-shortages-open');
    expect(alertUnknown?.title).toContain('1 mục thiếu hụt tồn kho chưa đối chiếu, chưa rõ giá vốn');
  });
});
