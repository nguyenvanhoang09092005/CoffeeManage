import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShellRouter } from '../App';
import { AuthProvider } from '../auth/auth-context';
import type { AuthClient, AuthProfile } from '../auth/types';
import PeakHoursChart from '../components/reports/PeakHoursChart';
import RevenueTrendChart from '../components/reports/RevenueTrendChart';
import { StatusBanner } from '../components/reports/StatusBanner';
import { TargetsDialog } from '../components/reports/TargetsDialog';
import TopItemsRankingChart from '../components/reports/TopItemsRankingChart';
import { WidgetErrorBoundary } from '../components/reports/WidgetErrorBoundary';
import { InventoryProvider } from '../features/inventory/inventory-context';
import type { InventoryClient, InventorySnapshot } from '../features/inventory/types';
import {
  clearInventoryAlertCache,
  computeDashboardMetrics,
  computeStoreStatus,
  DEFAULT_REPORT_TARGETS,
  formatCompactVnd,
  formatFullVnd,
  formatPctVN,
  getTargetProgress,
} from '../features/reports/report-metrics';
import { ReportsProvider } from '../features/reports/reports-context';
import { ReportApiError, type ReportDashboardData, type ReportsClient } from '../features/reports/types';
import ReportsDashboardPage from './ReportsDashboardPage';

const BRANCH_1 = '11111111-1111-1111-1111-111111111111';
const BRANCH_2 = '22222222-2222-2222-2222-222222222222';

function makeAuthClient(profile: AuthProfile): AuthClient {
  return {
    getSession: async () => ({ userId: profile.id }),
    onAuthStateChange: () => () => {},
    signInWithPassword: async () => ({ userId: profile.id, error: null }),
    signOut: async () => {},
    loadProfile: async () => profile,
    getMfaState: async () => ({ currentLevel: 'aal2', verifiedTotpFactorId: 'f1' }),
    enrollTotp: async () => ({ factorId: 'f1', qrCode: '', secret: 'SEC' }),
    verifyTotp: async () => ({ error: null }),
    updatePassword: async () => ({ error: null }),
  };
}

const ADMIN_PROFILE: AuthProfile = {
  id: '00000000-0000-0000-0000-0000000000a1',
  branchId: BRANCH_1,
  role: 'admin',
  fullName: 'Chủ quán',
  isActive: true,
};

const STAFF_PROFILE: AuthProfile = {
  id: '00000000-0000-0000-0000-0000000000c1',
  branchId: BRANCH_1,
  role: 'staff',
  fullName: 'Nhân viên',
  isActive: true,
};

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

function makeInventoryClient(
  impl: () => Promise<InventorySnapshot> = async () => EMPTY_SNAPSHOT,
): InventoryClient {
  return {
    listSnapshot: vi.fn(impl),
    createItem: vi.fn(),
    upsertConversion: vi.fn(),
    createSupplier: vi.fn(),
    createPurchaseOrder: vi.fn(),
    receivePurchaseOrder: vi.fn(),
    recordWaste: vi.fn(),
    createStocktake: vi.fn(),
    approveStocktake: vi.fn(),
  } as unknown as InventoryClient;
}

const EMPTY_DATA: ReportDashboardData = {
  filters: { from: '2026-12-19', to: '2026-12-19', branchId: null },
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

const RICH_DATA: ReportDashboardData = {
  filters: { from: '2026-12-13', to: '2026-12-19', branchId: BRANCH_1 },
  lastRefreshedAt: '2026-12-19T02:30:00.000Z', // 09:30 VN
  revenueDaily: [
    { branch_id: BRANCH_1, report_date: '2026-12-17', method: 'cash', order_count: 10, payment_count: 10, revenue_vnd: 600_000 },
    { branch_id: BRANCH_1, report_date: '2026-12-17', method: 'vietqr', order_count: 5, payment_count: 5, revenue_vnd: 400_000 },
    { branch_id: BRANCH_1, report_date: '2026-12-18', method: 'cash', order_count: 12, payment_count: 12, revenue_vnd: 800_000 },
    { branch_id: BRANCH_1, report_date: '2026-12-18', method: 'vietqr', order_count: 8, payment_count: 8, revenue_vnd: 700_000 },
    { branch_id: BRANCH_1, report_date: '2026-12-19', method: 'cash', order_count: 15, payment_count: 15, revenue_vnd: 1_200_000 },
    { branch_id: BRANCH_1, report_date: '2026-12-19', method: 'vietqr', order_count: 10, payment_count: 10, revenue_vnd: 800_000 },
  ],
  revenueHourly: [
    { report_hour: 8, order_count: 25, revenue_vnd: 2_000_000 },
    { report_hour: 9, order_count: 20, revenue_vnd: 1_500_000 },
    { report_hour: 14, order_count: 15, revenue_vnd: 1_000_000 },
  ],
  revenueByCategory: [
    { category_name: 'Cà phê', items_sold: 40, revenue_vnd: 2_700_000 },
    { category_name: 'Trà', items_sold: 20, revenue_vnd: 1_800_000 },
  ],
  topItems: [
    { menu_item_id: 'm1', menu_item_name: 'Cà phê sữa đá', category_name: 'Cà phê', qty_sold: 30, revenue_vnd: 2_100_000 },
    { menu_item_id: 'm2', menu_item_name: 'Trà đào cam sả', category_name: 'Trà', qty_sold: 20, revenue_vnd: 1_800_000 },
    { menu_item_id: 'm3', menu_item_name: 'Bạc xỉu', category_name: 'Cà phê', qty_sold: 10, revenue_vnd: 600_000 },
  ],
  cogsMargin: [
    { branch_id: BRANCH_1, report_date: '2026-12-19', revenue_vnd: 4_500_000, cogs_vnd: 1_350_000, gross_profit_vnd: 3_150_000, gross_margin_bps: 7000 },
  ],
  laborCost: [
    {
      branch_id: BRANCH_1,
      period_code: '2026-12',
      period_start: '2026-12-01',
      period_end: '2026-12-31',
      period_status: 'approved',
      employee_count: 3,
      labor_cost_vnd: 900_000,
      revenue_vnd: 4_500_000,
      labor_cost_bps: 2000,
    },
  ],
  inventoryVariance: [],
  attendanceSummary: [],
  reconciliation: [
    {
      branch_id: BRANCH_1,
      report_date: '2026-12-19',
      report_revenue_vnd: 4_500_000,
      payment_count: 60,
      payment_total_vnd: 4_500_000,
      invoice_count: 60,
      invoice_total_vnd: 4_500_000,
      payment_diff_vnd: 0,
      invoice_diff_vnd: 0,
    },
  ],
};

function makeReportsClient(overrides: Partial<ReportsClient> = {}): ReportsClient {
  return {
    listBranches: vi.fn(async () => [
      { id: BRANCH_1, name: 'CN1 - Quận 1' },
      { id: BRANCH_2, name: 'CN2 - Quận 3' },
    ]),
    getSummary: vi.fn(async () => RICH_DATA),
    refreshReports: vi.fn(async () => ({
      refreshedAt: '2026-12-19T02:35:00.000Z',
      triggerSource: 'manual',
      durationMs: 15,
    })),
    exportReport: vi.fn(async () => {}),
    ...overrides,
  };
}

describe('ReportsDashboardPage edge cases (B, C, D)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearInventoryAlertCache();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('B1: empty API response renders empty states across all widgets, insufficient banner, no NaN/Infinity/-0', async () => {
    const reportsClient = makeReportsClient({
      getSummary: vi.fn(async () => EMPTY_DATA),
    });
    const inventoryClient = makeInventoryClient();

    const { container } = render(
      <MemoryRouter initialEntries={['/admin/reports']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={inventoryClient}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Chưa đủ dữ liệu')).toBeInTheDocument();
    expect(await screen.findByText('Chưa có dữ liệu doanh thu trong khoảng thời gian này.')).toBeInTheDocument();
    expect(await screen.findByText('Chưa có dữ liệu đơn hàng theo giờ trong khoảng thời gian này.')).toBeInTheDocument();
    expect(await screen.findByText('Chưa có dữ liệu bán hàng trong khoảng thời gian này.')).toBeInTheDocument();
    expect(screen.getByText('Chưa chốt lương kỳ này')).toBeInTheDocument();

    const text = container.textContent ?? '';
    expect(text).not.toMatch(/NaN|Infinity|-0\s*₫/);
  });

  it('B2: revenue = 0 with cogs > 0 renders reasonable state without Infinity%', async () => {
    const cogsOnlyData: ReportDashboardData = {
      ...EMPTY_DATA,
      cogsMargin: [
        {
          branch_id: BRANCH_1,
          report_date: '2026-12-19',
          revenue_vnd: 0,
          cogs_vnd: 350_000,
          gross_profit_vnd: -350_000,
          gross_margin_bps: 0,
        },
      ],
    };
    const reportsClient = makeReportsClient({
      getSummary: vi.fn(async () => cogsOnlyData),
    });

    const { container } = render(
      <MemoryRouter initialEntries={['/admin/reports']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Food cost:/)).toBeInTheDocument();
    const text = container.textContent ?? '';
    expect(text).not.toContain('Infinity');
    expect(text).not.toContain('NaN');
  });

  it('B3: empty comparison period shows "Chưa có kỳ so sánh" badge, never +∞% or 0%', async () => {
    let callCount = 0;
    const reportsClient = makeReportsClient({
      getSummary: vi.fn(async () => {
        callCount += 1;
        // 1st call = current period (rich), 2nd call = comparison period (empty)
        return callCount === 1 ? RICH_DATA : EMPTY_DATA;
      }),
    });

    const { container } = render(
      <MemoryRouter initialEntries={['/admin/reports']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    const badges = await screen.findAllByText(/Chưa có kỳ so sánh/i);
    expect(badges.length).toBeGreaterThanOrEqual(2);
    expect(container.textContent).not.toMatch(/∞|Infinity/);
  });

  it('B4: 1-2 trend points automatically switch RevenueTrendChart to table mode', () => {
    const twoPoints = [
      { date: '2026-12-18', label: '18/12', weekday: 'T6', revenueVnd: 1_500_000, compareRevenueVnd: null, orderCount: 20 },
      { date: '2026-12-19', label: '19/12', weekday: 'T7', revenueVnd: 2_000_000, compareRevenueVnd: null, orderCount: 25 },
    ];
    render(
      <MemoryRouter>
        <RevenueTrendChart
          points={twoPoints}
          conclusion="Đỉnh doanh thu vào T7 19/12 đạt 2tr"
          subtitle="18/12 – 19/12"
          dailyTargetVnd={null}
          compareLabel={null}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xem dạng bảng/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Dưới 3 điểm nên hiển thị dạng bảng/i)).toBeInTheDocument();
  });

  it('B6a: inventory API failure only shows error + retry in ActionRequiredList while other widgets work', async () => {
    const reportsClient = makeReportsClient();
    const listSnapshot = vi
      .fn<() => Promise<InventorySnapshot>>()
      .mockRejectedValueOnce(new Error('Kho tạm mất kết nối'))
      .mockResolvedValueOnce(EMPTY_SNAPSHOT);
    const inventoryClient = makeInventoryClient(listSnapshot);

    render(
      <MemoryRouter initialEntries={['/admin/reports']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={inventoryClient}
        />
      </MemoryRouter>,
    );

    // Other widgets still render normally
    expect(await screen.findByText('Cà phê sữa đá')).toBeInTheDocument();
    expect(screen.getByText('Khung giờ cao điểm')).toBeInTheDocument();

    // Only inventory alert area shows error + retry
    expect(await screen.findByText(/Không tải được cảnh báo tồn kho: Kho tạm mất kết nối/)).toBeInTheDocument();
    const retryBtn = screen.getByRole('button', { name: 'Thử lại' });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(listSnapshot).toHaveBeenCalledTimes(2);
      expect(screen.queryByText(/Không tải được cảnh báo tồn kho/)).not.toBeInTheDocument();
    });
  });

  it('B6b: comparison period API failure shows comparison error + retry without breaking main widgets', async () => {
    let compareFails = true;
    let callIdx = 0;
    const reportsClient = makeReportsClient({
      getSummary: vi.fn(async () => {
        callIdx += 1;
        // Odd calls = current, even calls = comparison
        if (callIdx % 2 === 0 && compareFails) {
          throw new Error('Lỗi tải kỳ so sánh');
        }
        return RICH_DATA;
      }),
    });

    render(
      <MemoryRouter initialEntries={['/admin/reports']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    // Main widgets still render
    expect(await screen.findByText('Cà phê sữa đá')).toBeInTheDocument();
    expect(screen.getByText('Khung giờ cao điểm')).toBeInTheDocument();

    // Comparison error notice + retry button must appear (and StatusBanner also lists missing comparison data)
    const compareAlert = await screen.findByText(/Không tải được dữ liệu kỳ so sánh: Lỗi tải kỳ so sánh/i);
    expect(compareAlert).toBeInTheDocument();

    compareFails = false;
    const retryBtn = within(compareAlert.closest('div')!).getByRole('button', { name: /Thử lại/i });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.queryByText(/Không tải được dữ liệu kỳ so sánh: Lỗi tải kỳ so sánh/i)).not.toBeInTheDocument();
    });
  });

  it('B7: network loss during "Hôm nay" polling shows "Dữ liệu cũ từ HH:mm" and keeps displayed data', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let shouldFail = false;
    const reportsClient = makeReportsClient({
      getSummary: vi.fn(async () => {
        if (shouldFail) throw new Error('Mất kết nối mạng');
        return RICH_DATA;
      }),
    });

    render(
      <MemoryRouter initialEntries={['/admin/reports?preset=today&compare=none']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    // Initial load succeeds (lastRefreshedAt = 02:30Z = 09:30 VN)
    expect(await screen.findByText('Cập nhật 09:30')).toBeInTheDocument();
    expect(await screen.findByText('Cà phê sữa đá')).toBeInTheDocument();

    // Network fails on next 60s poll
    shouldFail = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_500);
    });

    // Must show "Dữ liệu cũ từ 09:30" and KEEP existing data visible
    expect(await screen.findByText('Dữ liệu cũ từ 09:30')).toBeInTheDocument();
    expect(screen.getByText('Cà phê sữa đá')).toBeInTheDocument();
  });

  it('B8: TopItemsRankingChart handles very long name, 1 item, and 30 items cleanly', () => {
    const longName =
      'Cà phê sữa đá đặc biệt nguyên chất rang mộc pha phin truyền thống thêm kem cheese béo ngậy size XXL';
    const oneItemMetrics = computeDashboardMetrics(
      {
        ...EMPTY_DATA,
        revenueDaily: [
          { branch_id: BRANCH_1, report_date: '2026-12-19', method: 'cash', order_count: 1, payment_count: 1, revenue_vnd: 65_000 },
        ],
        topItems: [
          { menu_item_id: 'm1', menu_item_name: longName, category_name: 'Cà phê đặc sản', qty_sold: 1, revenue_vnd: 65_000 },
        ],
      },
      null,
      null,
    );

    const { rerender } = render(
      <MemoryRouter>
        <TopItemsRankingChart
          topItems={oneItemMetrics.topItems}
          topItemsConclusion={oneItemMetrics.topItemsConclusion}
          categories={oneItemMetrics.categories}
          categoriesConclusion={oneItemMetrics.categoriesConclusion}
          subtitle="19/12"
        />
      </MemoryRouter>,
    );

    expect(screen.getByText(longName)).toBeInTheDocument();
    const listItems1 = screen.getAllByRole('listitem');
    expect(listItems1).toHaveLength(1);

    // 30 items -> capped at top 7, sorted descending
    const thirtyItems = Array.from({ length: 30 }, (_, idx) => ({
      menu_item_id: `m-${idx + 1}`,
      menu_item_name: `Món số ${idx + 1}`,
      category_name: 'Cà phê',
      qty_sold: idx + 1,
      revenue_vnd: (idx + 1) * 50_000,
    }));
    const thirtyMetrics = computeDashboardMetrics(
      { ...EMPTY_DATA, topItems: thirtyItems },
      null,
      null,
    );
    expect(thirtyMetrics.topItems).toHaveLength(7);
    expect(thirtyMetrics.topItems[0]?.name).toBe('Món số 30');

    rerender(
      <MemoryRouter>
        <TopItemsRankingChart
          topItems={thirtyMetrics.topItems}
          topItemsConclusion={thirtyMetrics.topItemsConclusion}
          categories={thirtyMetrics.categories}
          categoriesConclusion={thirtyMetrics.categoriesConclusion}
          subtitle="19/12"
        />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(7);
  });

  it('C1: role without inventory permission does NOT call inventory API and hides branch switcher', async () => {
    const reportsClient = makeReportsClient();
    const inventoryClient = makeInventoryClient();

    render(
      <MemoryRouter initialEntries={['/reports']}>
        <AuthProvider client={makeAuthClient(STAFF_PROFILE)}>
          <ReportsProvider client={reportsClient}>
            <InventoryProvider client={inventoryClient}>
              <ReportsDashboardPage />
            </InventoryProvider>
          </ReportsProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Báo cáo vận hành chi nhánh')).toBeInTheDocument();
    expect(screen.queryByLabelText('Chi nhánh')).not.toBeInTheDocument();
    expect(reportsClient.listBranches).not.toHaveBeenCalled();
    expect(inventoryClient.listSnapshot).not.toHaveBeenCalled();
  });

  it('C2a: valid URL query restores preset, from, to, branch, compare filters', async () => {
    const reportsClient = makeReportsClient();

    render(
      <MemoryRouter
        initialEntries={[
          `/admin/reports?preset=custom&from=2026-11-01&to=2026-11-15&branch=${BRANCH_2}&compare=prev`,
        ]}
      >
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(reportsClient.getSummary).toHaveBeenCalledWith({
        from: '2026-11-01',
        to: '2026-11-15',
        branchId: BRANCH_2,
      });
    });
    expect(screen.getByLabelText('Từ ngày')).toHaveValue('2026-11-01');
    expect(screen.getByLabelText('Đến ngày')).toHaveValue('2026-11-15');
    expect(screen.getByLabelText('Mốc so sánh')).toHaveValue('prev');
  });

  it('C2b: invalid URL query (preset=abc, non-existent branch, from > to, bad dates) falls back safely without crashing', async () => {
    const reportsClient = makeReportsClient();

    render(
      <MemoryRouter
        initialEntries={[
          '/admin/reports?preset=abc&from=2026-12-25&to=2026-12-10&branch=non-existent-id&compare=bogus',
        ]}
      >
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Báo cáo tổng hợp toàn hệ thống')).toBeInTheDocument();

    // Branch must fall back to '' (all branches) once branches load
    const branchSelect = (await screen.findByLabelText('Chi nhánh')) as HTMLSelectElement;
    await waitFor(() => {
      expect(branchSelect.value).toBe('');
    });

    // getSummary must NEVER be called with from > to
    const calls = vi.mocked(reportsClient.getSummary).mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    for (const [args] of calls) {
      expect(args.from <= args.to).toBe(true);
    }

    // Compare mode must fall back to 'auto'
    expect(screen.getByLabelText('Mốc so sánh')).toHaveValue('auto');
  });

  it('C2c: invalid custom date strings in URL (from=not-a-date) do not crash', async () => {
    const reportsClient = makeReportsClient();

    render(
      <MemoryRouter initialEntries={['/admin/reports?preset=custom&from=not-a-date&to=2026-99-99']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Báo cáo tổng hợp toàn hệ thống')).toBeInTheDocument();
    const calls = vi.mocked(reportsClient.getSummary).mock.calls;
    for (const [args] of calls) {
      expect(args.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(args.to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(args.from <= args.to).toBe(true);
    }
  });

  it('C3: corrupted localStorage targets do not crash and fall back to "unset target" prompt', async () => {
    window.localStorage.setItem('coffeemanage.reports.targets.v1', '{broken-json');
    const reportsClient = makeReportsClient();

    render(
      <MemoryRouter initialEntries={['/admin/reports']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Đặt mục tiêu doanh thu để theo dõi tiến độ')).toBeInTheDocument();
  });

  it('D2: tooltip, direct label, and "Xem dạng bảng" values match identically across all 3 charts', () => {
    const metrics = computeDashboardMetrics(RICH_DATA, null, null);

    // 1. RevenueTrendChart
    const { unmount: unmountTrend } = render(
      <MemoryRouter>
        <RevenueTrendChart
          points={metrics.trendPoints}
          conclusion={metrics.trendConclusion}
          subtitle="17/12 – 19/12"
          dailyTargetVnd={null}
          compareLabel={null}
        />
      </MemoryRouter>,
    );
    const peakTrend = metrics.trendPoints[2]!; // 2026-12-19: 2_000_000, 25 đơn
    // Direct SVG label shows compact value
    expect(screen.getAllByText(formatCompactVnd(peakTrend.revenueVnd)).length).toBeGreaterThanOrEqual(1);
    // Hover/focus on hit target shows tooltip with exact full value + order count
    const hitTarget = screen.getByLabelText(
      `${peakTrend.weekday} ${peakTrend.label}: ${formatFullVnd(peakTrend.revenueVnd)}, ${peakTrend.orderCount} đơn`,
    );
    fireEvent.focus(hitTarget);
    const trendTooltip = screen.getByRole('status');
    expect(trendTooltip).toHaveTextContent(formatFullVnd(peakTrend.revenueVnd));
    expect(trendTooltip).toHaveTextContent(`${peakTrend.orderCount} đơn`);
    // Switch to table -> exact same full value + order count
    fireEvent.click(screen.getByRole('button', { name: /Xem dạng bảng/i }));
    const trendTable = screen.getByRole('table');
    expect(trendTable).toHaveTextContent(formatFullVnd(peakTrend.revenueVnd));
    expect(trendTable).toHaveTextContent(String(peakTrend.orderCount));
    unmountTrend();

    // 2. PeakHoursChart
    const { unmount: unmountPeak } = render(
      <MemoryRouter>
        <PeakHoursChart
          points={metrics.hourlyPoints}
          avgRevenueVnd={metrics.hourlyAvgRevenueVnd}
          conclusion={metrics.hourlyConclusion}
          subtitle="17/12 – 19/12"
        />
      </MemoryRouter>,
    );
    const peakHour = metrics.hourlyPoints.find((p) => p.hour === 8)!; // 2_000_000, 25 đơn
    expect(screen.getAllByText(formatCompactVnd(peakHour.revenueVnd)).length).toBeGreaterThanOrEqual(1);
    const bar8 = screen.getByLabelText(
      `${peakHour.label}: ${formatFullVnd(peakHour.revenueVnd)}, ${peakHour.orderCount} đơn`,
    );
    fireEvent.focus(bar8);
    const peakTooltip = screen.getByRole('status');
    expect(peakTooltip).toHaveTextContent(formatFullVnd(peakHour.revenueVnd));
    expect(peakTooltip).toHaveTextContent(`${peakHour.orderCount} đơn`);
    fireEvent.click(screen.getByRole('button', { name: /Xem dạng bảng/i }));
    const peakTable = screen.getByRole('table');
    expect(peakTable).toHaveTextContent(formatFullVnd(peakHour.revenueVnd));
    expect(peakTable).toHaveTextContent(String(peakHour.orderCount));
    unmountPeak();

    // 3. TopItemsRankingChart
    render(
      <MemoryRouter>
        <TopItemsRankingChart
          topItems={metrics.topItems}
          topItemsConclusion={metrics.topItemsConclusion}
          categories={metrics.categories}
          categoriesConclusion={metrics.categoriesConclusion}
          subtitle="17/12 – 19/12"
        />
      </MemoryRouter>,
    );
    const topItem = metrics.topItems[0]!; // Cà phê sữa đá: 2_100_000, 30 ly
    expect(screen.getByText(formatCompactVnd(topItem.revenueVnd))).toBeInTheDocument();
    const topBar = screen.getByLabelText(
      `${topItem.name}: ${formatFullVnd(topItem.revenueVnd)}, ${topItem.qty} ly, ${formatPctVN(topItem.sharePct, 1)}`,
    );
    expect(topBar).toBeInTheDocument();
    expect(topBar).not.toHaveAttribute('title');
    fireEvent.click(screen.getByRole('button', { name: /Xem dạng bảng/i }));
    const topTable = screen.getByRole('table');
    expect(topTable).toHaveTextContent(formatFullVnd(topItem.revenueVnd));
    expect(topTable).toHaveTextContent(formatPctVN(topItem.sharePct, 1));
  });

  it('E1: KPI, StatusBanner, and ActionRequiredList agree when labor cost exceeds threshold', async () => {
    window.localStorage.setItem(
      'coffeemanage.reports.targets.v1',
      JSON.stringify({ dailyRevenueTargetVnd: 1_000_000, foodCostMaxPct: 35, laborCostMaxPct: 25 }),
    );
    const highLaborData: ReportDashboardData = {
      ...RICH_DATA,
      laborCost: [
        {
          branch_id: BRANCH_1,
          period_code: '2026-12',
          period_start: '2026-12-01',
          period_end: '2026-12-31',
          period_status: 'approved',
          employee_count: 3,
          labor_cost_vnd: 1_800_000,
          revenue_vnd: 4_500_000,
          labor_cost_bps: 4000, // 40% > 25%
        },
      ],
    };
    const reportsClient = makeReportsClient({
      getSummary: vi.fn(async () => highLaborData),
    });

    render(
      <MemoryRouter initialEntries={['/admin/reports?preset=7d&compare=none']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    // StatusBanner must show "Cần chú ý" (NOT "Ổn"), KPI 4 shows "Vượt ngưỡng", ActionRequiredList shows alert
    const banner = await screen.findByLabelText('Trạng thái tổng quan của quán');
    expect(banner).toHaveTextContent('Cần chú ý');
    expect(banner).not.toHaveTextContent('Quán đang ổn');
    expect(screen.getByText('Vượt ngưỡng')).toBeInTheDocument();
    expect(await screen.findByText('Chi phí nhân công vượt ngưỡng')).toBeInTheDocument();
  });

  it('E2: today polling updates comparison cutoff from 08:45 to 14:15 and rolls over past 00:00 VN', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // Start at 2026-12-19 08:45 VN (01:45 UTC) -> completed hour cutoff = 07h
    vi.setSystemTime(new Date('2026-12-19T01:45:00.000Z'));

    const reportsClient = makeReportsClient();
    render(
      <MemoryRouter initialEntries={['/admin/reports?preset=today&compare=auto']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    expect((await screen.findAllByText(/đến hết 07h/i)).length).toBeGreaterThan(0);

    // Advance wall clock to 14:15 VN (07:15 UTC) and trigger a 60s poll
    vi.setSystemTime(new Date('2026-12-19T07:14:00.000Z'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_500);
    });
    expect((await screen.findAllByText(/đến hết 13h/i)).length).toBeGreaterThan(0);

    // Advance wall clock past midnight VN to 2026-12-20 00:05 VN (2026-12-19T17:05Z)
    vi.setSystemTime(new Date('2026-12-19T17:04:00.000Z'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_500);
    });
    await waitFor(() => {
      expect(reportsClient.getSummary).toHaveBeenCalledWith(
        expect.objectContaining({ from: '2026-12-20', to: '2026-12-20' }),
      );
    });
  });

  it('E3: polling stops when tab is hidden, resumes when visible, and does not reset interval on fetch', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const setIntervalSpy = vi.spyOn(window, 'setInterval');
    const reportsClient = makeReportsClient();

    let hidden = false;
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hidden,
    });

    render(
      <MemoryRouter initialEntries={['/admin/reports?preset=today&compare=none']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Cà phê sữa đá')).toBeInTheDocument();
    const initialCalls = vi.mocked(reportsClient.getSummary).mock.calls.length;
    const intervalsAfterMount = setIntervalSpy.mock.calls.filter((c) => c[1] === 60_000).length;
    expect(intervalsAfterMount).toBe(1);

    // Advance 60s -> polls once without recreating interval
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_500);
    });
    expect(vi.mocked(reportsClient.getSummary).mock.calls.length).toBe(initialCalls + 1);
    expect(setIntervalSpy.mock.calls.filter((c) => c[1] === 60_000).length).toBe(1);

    // Hide tab -> polling stops (no calls after 180s)
    hidden = true;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(180_000);
    });
    const callsWhileHidden = vi.mocked(reportsClient.getSummary).mock.calls.length;
    expect(callsWhileHidden).toBe(initialCalls + 1);

    // Show tab -> immediately fetches and restarts polling
    hidden = false;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(vi.mocked(reportsClient.getSummary).mock.calls.length).toBeGreaterThan(callsWhileHidden);
    });

    // Restore document.hidden descriptor
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });

  it('E4: rapid filter switch discards stale slow response (race condition guard)', async () => {
    let resolveSlow: ((d: ReportDashboardData) => void) | null = null;
    const slowData: ReportDashboardData = {
      ...RICH_DATA,
      topItems: [
        { menu_item_id: 'slow', menu_item_name: 'Món cũ bị trễ', category_name: 'Cà phê', qty_sold: 1, revenue_vnd: 50_000 },
      ],
    };
    const fastData: ReportDashboardData = {
      ...RICH_DATA,
      topItems: [
        { menu_item_id: 'fast', menu_item_name: 'Món mới chính xác', category_name: 'Trà', qty_sold: 5, revenue_vnd: 250_000 },
      ],
    };

    let callNum = 0;
    const reportsClient = makeReportsClient({
      getSummary: vi.fn(async () => {
        callNum += 1;
        if (callNum === 1) return RICH_DATA;
        if (callNum === 2) {
          return new Promise<ReportDashboardData>((resolve) => {
            resolveSlow = resolve;
          });
        }
        return fastData;
      }),
    });

    render(
      <MemoryRouter initialEntries={['/admin/reports?preset=7d&compare=none']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Cà phê sữa đá')).toBeInTheDocument();

    // Switch to 30d (slow request #2), then immediately switch to Hôm nay (fast request #3)
    fireEvent.click(screen.getByRole('button', { name: '30 ngày' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hôm nay' }));

    expect(await screen.findByText('Món mới chính xác')).toBeInTheDocument();

    // Now the stale slow response resolves -> MUST be ignored!
    await act(async () => {
      resolveSlow?.(slowData);
    });
    expect(screen.getByText('Món mới chính xác')).toBeInTheDocument();
    expect(screen.queryByText('Món cũ bị trễ')).not.toBeInTheDocument();
  });

  it('E5: invalid date input keeps old data without calling API, and invalid URL branch is rejected before fetch', async () => {
    const reportsClient = makeReportsClient();

    render(
      <MemoryRouter initialEntries={['/admin/reports?preset=7d&branch=not-a-uuid&compare=none']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Cà phê sữa đá')).toBeInTheDocument();
    // Invalid branch UUID must NEVER have been sent to getSummary
    for (const [args] of vi.mocked(reportsClient.getSummary).mock.calls) {
      expect(args.branchId).toBeNull();
    }

    // Switch to custom without changing dates -> NO redundant getSummary call
    const callsBeforeCustom = vi.mocked(reportsClient.getSummary).mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Tùy chọn' }));
    expect(vi.mocked(reportsClient.getSummary).mock.calls.length).toBe(callsBeforeCustom);

    // Enter invalid date range (from > to) -> shows warning, keeps old data, no API call
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-12-30' } });
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-12-01' } });
    expect(await screen.findByText(/Ngày bắt đầu không được lớn hơn ngày kết thúc/i)).toBeInTheDocument();
    expect(screen.getByText('Cà phê sữa đá')).toBeInTheDocument();
    expect(vi.mocked(reportsClient.getSummary).mock.calls.length).toBe(callsBeforeCustom);
  });

  it('E6: TargetsDialog rejects negative/invalid input with error message instead of stripping minus sign', () => {
    const onSave = vi.fn();
    const onClose = vi.fn();

    render(
      <TargetsDialog
        targets={DEFAULT_REPORT_TARGETS}
        onSave={onSave}
        onClose={onClose}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Mục tiêu doanh thu/i), { target: { value: '-5000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu mục tiêu' }));

    expect(screen.getByRole('alert')).toHaveTextContent(/số nguyên dương/i);
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    // Now enter valid value -> saves cleanly
    fireEvent.change(screen.getByLabelText(/Mục tiêu doanh thu/i), { target: { value: '5000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu mục tiêu' }));
    expect(onSave).toHaveBeenCalledWith({
      dailyRevenueTargetVnd: 5_000_000,
      foodCostMaxPct: 35,
      laborCostMaxPct: 25,
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('E7: WidgetErrorBoundary isolates a crashed widget and recovers on retry', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let shouldCrash = true;
    function FlakyWidget() {
      if (shouldCrash) throw new Error('Widget boom');
      return <div>Widget đã phục hồi</div>;
    }

    render(
      <div>
        <WidgetErrorBoundary title="biểu đồ test">
          <FlakyWidget />
        </WidgetErrorBoundary>
        <div>Widget lân cận vẫn hoạt động</div>
      </div>,
    );

    expect(screen.getByText(/Không thể hiển thị biểu đồ test/i)).toBeInTheDocument();
    expect(screen.getByText('Widget lân cận vẫn hoạt động')).toBeInTheDocument();

    shouldCrash = false;
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(screen.getByText('Widget đã phục hồi')).toBeInTheDocument();
    consoleSpy.mockRestore();
  });

  it('F1: network failure (Failed to fetch) renders friendly Vietnamese in StatusBanner, hides unavailable-data footer, keeps filters/export usable, and recovers on retry', async () => {
    let shouldFail = true;
    const reportsClient = makeReportsClient({
      getSummary: vi.fn(async () => {
        if (shouldFail) throw new TypeError('Failed to fetch');
        return RICH_DATA;
      }),
    });

    render(
      <MemoryRouter initialEntries={['/admin/overview?preset=today&compare=none']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    const banner = await screen.findByLabelText('Trạng thái tổng quan của quán');
    expect(banner).toHaveTextContent('Chưa tải được dữ liệu');
    expect(banner).not.toHaveTextContent(/\bỔn\b/);
    expect(banner).toHaveTextContent('Không kết nối được máy chủ. Kiểm tra mạng rồi bấm Thử lại.');
    expect(document.body.textContent).not.toMatch(/Failed to fetch/i);

    // Footer unavailable-data note must be hidden on full-page error
    expect(screen.queryByText(/Dữ liệu chưa khả dụng từ API hiện tại/i)).not.toBeInTheDocument();

    // Filters and export buttons remain usable
    expect(screen.getByRole('button', { name: 'Xuất CSV' })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: 'Xuất XLSX' })).not.toBeDisabled();
    expect(screen.getByLabelText('Mốc so sánh')).not.toBeDisabled();

    // Retry recovers full dashboard and brings back footer
    shouldFail = false;
    fireEvent.click(within(banner).getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Cà phê sữa đá')).toBeInTheDocument();
    expect(screen.getByText(/Dữ liệu chưa khả dụng từ API hiện tại/i)).toBeInTheDocument();
  });

  it('F2: 401 unauthorized shows login link (/login) + Retry in StatusBanner; 403/5xx/invalid_data each show distinct Vietnamese message + Retry', async () => {
    const cases: Array<{ err: Error; expectedText: RegExp; expectsLoginLink: boolean }> = [
      {
        err: new ReportApiError('unauthorized', 'Invalid or expired token', { status: 401 }),
        expectedText: /Phiên đăng nhập đã hết hạn/i,
        expectsLoginLink: true,
      },
      {
        err: new ReportApiError('forbidden', 'Forbidden', { status: 403 }),
        expectedText: /Bạn không có quyền truy cập báo cáo này/i,
        expectsLoginLink: false,
      },
      {
        err: new ReportApiError('server', 'Internal server error', { status: 503 }),
        expectedText: /Máy chủ báo cáo đang gặp sự cố/i,
        expectsLoginLink: false,
      },
      {
        err: new ReportApiError('invalid_data', 'Unexpected token', { status: 400 }),
        expectedText: /Dữ liệu báo cáo trả về không hợp lệ/i,
        expectsLoginLink: false,
      },
    ];

    for (const c of cases) {
      const { unmount } = render(
        <MemoryRouter initialEntries={['/admin/overview?preset=7d&compare=none']}>
          <AppShellRouter
            appEnv="development"
            authClient={makeAuthClient(ADMIN_PROFILE)}
            reportsClient={makeReportsClient({
              getSummary: vi.fn(async () => {
                throw c.err;
              }),
            })}
            inventoryClient={makeInventoryClient()}
          />
        </MemoryRouter>,
      );

      const banner = await screen.findByLabelText('Trạng thái tổng quan của quán');
      expect(banner).toHaveTextContent('Chưa tải được dữ liệu');
      expect(banner).toHaveTextContent(c.expectedText);
      expect(within(banner).getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
      if (c.expectsLoginLink) {
        const loginLink = within(banner).getByRole('link', { name: 'Đăng nhập lại' });
        expect(loginLink).toHaveAttribute('href', '/login');
      } else {
        expect(within(banner).queryByRole('link', { name: 'Đăng nhập lại' })).not.toBeInTheDocument();
      }
      expect(screen.queryByText(/Dữ liệu chưa khả dụng từ API hiện tại/i)).not.toBeInTheDocument();
      unmount();
    }
  });

  it('F3: subsequent summary failure keeps prior data dimmed with "Dữ liệu cũ từ HH:mm" instead of wiping blank', async () => {
    let shouldFail = false;
    const reportsClient = makeReportsClient({
      getSummary: vi.fn(async () => {
        if (shouldFail) throw new TypeError('Failed to fetch');
        return RICH_DATA;
      }),
    });

    const { container } = render(
      <MemoryRouter initialEntries={['/admin/overview?preset=7d&compare=none']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(ADMIN_PROFILE)}
          reportsClient={reportsClient}
          inventoryClient={makeInventoryClient()}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Cập nhật 09:30')).toBeInTheDocument();
    expect(screen.getByText('Cà phê sữa đá')).toBeInTheDocument();

    // Switch preset to "30 ngày" while network is down
    shouldFail = true;
    fireEvent.click(screen.getByRole('button', { name: '30 ngày' }));

    const banner = await screen.findByLabelText('Trạng thái tổng quan của quán');
    await waitFor(() => {
      expect(banner).toHaveTextContent('Chưa tải được dữ liệu');
    });
    expect(banner).toHaveTextContent('Dữ liệu cũ từ 09:30');
    expect(within(banner).getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();

    // Old data remains displayed and dimmed (opacity-60 + data-stale="true")
    expect(screen.getByText('Cà phê sữa đá')).toBeInTheDocument();
    const staleSections = container.querySelectorAll('[data-stale="true"]');
    expect(staleSections.length).toBeGreaterThanOrEqual(2);
    for (const el of staleSections) {
      expect(el.className).toContain('opacity-60');
    }
  });

  it('F4: StatusBanner keeps line-clamp-2 on mobile and leads with counts before details so ellipsis never splits counts', () => {
    const status = computeStoreStatus({
      revenueVnd: 5_000_000,
      comparableRevenueVnd: 5_000_000,
      compareRevenueVnd: 5_000_000,
      foodCostPct: 45,
      foodCostMaxPct: 35,
      laborCostPct: 35,
      laborCostMaxPct: 25,
      laborActionTo: '/admin/payroll',
      targetProgress: getTargetProgress({
        revenueVnd: 5_000_000,
        dailyRevenueTargetVnd: 5_000_000,
        from: '2026-12-18',
        to: '2026-12-18',
        now: new Date('2026-12-19T02:30:00Z'),
      }),
      hasApprovedLabor: true,
      reconciliationStatus: 'mismatch',
      paymentDiffTotalVnd: 50_000,
      invoiceDiffTotalVnd: 0,
      missingPunchOutCount: 2,
      lateCount: 4,
      absVarianceVnd: 100_000,
      wasteCostVnd: 0,
      inventoryAlerts: {
        lowStock: [
          { itemId: 'i1', itemName: 'Cà phê hạt', qtyBase: 100, minQty: 500, baseUnit: 'g' },
          { itemId: 'i2', itemName: 'Sữa tươi', qtyBase: 1, minQty: 5, baseUnit: 'lít' },
        ],
        expiringBatches: [],
      },
      inventoryFailed: false,
      compareFailed: false,
      canViewInventory: true,
    });

    const { container } = render(
      <MemoryRouter>
        <StatusBanner
          status={status}
          updatedTimeLabel="09:30"
          staleError={false}
          busy={false}
          onRefresh={vi.fn()}
        />
      </MemoryRouter>,
    );

    const p = container.querySelector('p');
    expect(p).not.toBeNull();
    expect(p?.className).toContain('line-clamp-2');
    expect(p?.textContent).toMatch(/^Khẩn cấp\s*3 khẩn cấp, 5 cần chú ý — /);
  });
});
