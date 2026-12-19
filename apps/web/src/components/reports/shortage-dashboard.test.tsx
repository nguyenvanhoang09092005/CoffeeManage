import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import ActionRequiredList from './ActionRequiredList';
import { KpiCardsGrid } from './KpiCardsGrid';
import {
  computeStoreStatus,
  DEFAULT_REPORT_TARGETS,
  type DashboardComputedMetrics,
} from '../../features/reports/report-metrics';

const BASE_METRICS: DashboardComputedMetrics = {
  revenueVnd: 10_000_000,
  comparableRevenueVnd: 10_000_000,
  compareRevenueVnd: null,
  cashVnd: 6_000_000,
  vietqrVnd: 4_000_000,
  otherVnd: 0,
  cashPct: 60,
  vietqrPct: 40,
  otherPct: 0,
  orderCount: 100,
  comparableOrderCount: 100,
  compareOrderCount: null,
  aovVnd: 100_000,
  compareAovVnd: null,
  cogsVnd: 2_800_000,
  grossProfitVnd: 7_200_000,
  grossMarginPct: 72,
  compareGrossMarginPct: null,
  foodCostPct: 28,
  compareFoodCostPct: null,
  laborCostVnd: 2_000_000,
  laborCostPct: 20,
  hasApprovedLabor: true,
  laborPeriodLabel: 'Tháng 12/2026',
  absVarianceVnd: 0,
  wasteCostVnd: 0,
  lateCount: 0,
  missingOutCount: 0,
  reconciliationStatus: 'exact',
  paymentDiffTotalVnd: 0,
  invoiceDiffTotalVnd: 0,
  revenueSparkline: [1, 2],
  orderSparkline: [1, 2],
  trendPoints: [],
  trendConclusion: '',
  hourlyPoints: [],
  hourlyAvgRevenueVnd: 0,
  hourlyConclusion: '',
  topItems: [],
  topItemsConclusion: '',
  categories: [],
  categoriesConclusion: '',
};

describe('0014-2d: stock shortages on KpiCardsGrid & ActionRequiredList', () => {
  it('renders Food cost shortage caveat note and ActionRequiredList item linking to /manager/inventory', () => {
    const storeStatus = computeStoreStatus({
      revenueVnd: 10_000_000,
      comparableRevenueVnd: 10_000_000,
      compareRevenueVnd: null,
      foodCostPct: 28,
      foodCostMaxPct: 35,
      laborCostPct: 20,
      laborCostMaxPct: 25,
      laborActionTo: '/manager/schedule',
      targetProgress: {
        hasTarget: false,
        periodTargetVnd: null,
        expectedTargetVnd: null,
        actualPct: null,
        expectedPct: null,
        status: 'unset',
        shouldWarn: false,
        barWidthPct: 0,
        isOngoingToday: false,
        isOngoingMultiDay: false,
      },
      hasApprovedLabor: true,
      reconciliationStatus: 'exact',
      paymentDiffTotalVnd: 0,
      invoiceDiffTotalVnd: 0,
      missingPunchOutCount: 0,
      lateCount: 0,
      absVarianceVnd: 0,
      wasteCostVnd: 0,
      inventoryAlerts: {
        lowStock: [],
        expiringBatches: [],
        openShortages: { count: 3, estimatedCostVnd: 120_000, hasUnknownCost: false },
      },
      inventoryFailed: false,
      compareFailed: false,
      canViewInventory: true,
    });

    render(
      <MemoryRouter>
        <KpiCardsGrid
          metrics={BASE_METRICS}
          storeStatus={storeStatus}
          compareLabel={null}
          targets={DEFAULT_REPORT_TARGETS}
          isAdmin={false}
          onOpenTargets={vi.fn()}
        />
        <ActionRequiredList alerts={storeStatus.alerts} inventoryError={null} />
      </MemoryRouter>,
    );

    const note = screen.getByTestId('food-cost-shortage-note');
    expect(note.textContent).toContain('3 mục thiếu hụt tồn kho mở');
    expect(note.textContent).toContain('giá vốn có thể thấp hơn thực tế');

    expect(screen.getByText(/3 mục thiếu hụt tồn kho chưa đối chiếu/i)).toBeInTheDocument();
    const invLink = screen.getByRole('link', { name: /xem kho/i });
    expect(invLink).toHaveAttribute('href', '/manager/inventory');
  });
});
