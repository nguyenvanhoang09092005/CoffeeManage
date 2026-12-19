import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AppShellRouter } from '../App';
import type { AuthClient, AuthProfile } from '../auth/types';
import type { ReportDashboardData, ReportsClient } from '../features/reports/types';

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

const SAMPLE_DATA: ReportDashboardData = {
  filters: { from: '2026-11-01', to: '2026-11-30', branchId: BRANCH_1 },
  lastRefreshedAt: '2026-11-10T10:00:00.000Z',
  revenueDaily: [
    {
      branch_id: BRANCH_1,
      report_date: '2026-11-10',
      method: 'cash',
      order_count: 1,
      payment_count: 1,
      revenue_vnd: 70000,
    },
    {
      branch_id: BRANCH_1,
      report_date: '2026-11-10',
      method: 'vietqr',
      order_count: 1,
      payment_count: 1,
      revenue_vnd: 45000,
    },
  ],
  revenueHourly: [
    { report_hour: 9, order_count: 1, revenue_vnd: 70000 },
    { report_hour: 10, order_count: 1, revenue_vnd: 45000 },
  ],
  revenueByCategory: [
    { category_name: 'Cà phê', items_sold: 2, revenue_vnd: 70000 },
    { category_name: 'Trà', items_sold: 1, revenue_vnd: 45000 },
  ],
  topItems: [
    {
      menu_item_id: '82000000-0000-0000-0000-000000000001',
      menu_item_name: 'Bạc xỉu',
      category_name: 'Cà phê',
      qty_sold: 2,
      revenue_vnd: 70000,
    },
  ],
  cogsMargin: [
    {
      branch_id: BRANCH_1,
      report_date: '2026-11-10',
      revenue_vnd: 115000,
      cogs_vnd: 30000,
      gross_profit_vnd: 85000,
      gross_margin_bps: 7391,
    },
  ],
  laborCost: [
    {
      branch_id: BRANCH_1,
      period_code: '2026-11',
      period_start: '2026-11-01',
      period_end: '2026-11-30',
      period_status: 'approved',
      employee_count: 1,
      labor_cost_vnd: 35000,
      revenue_vnd: 115000,
      labor_cost_bps: 3043,
    },
  ],
  inventoryVariance: [
    {
      branch_id: BRANCH_1,
      report_date: '2026-11-10',
      stocktake_count: 1,
      net_variance_vnd: -15000,
      abs_variance_vnd: 15000,
      waste_cost_vnd: 6000,
    },
  ],
  attendanceSummary: [
    {
      branch_id: BRANCH_1,
      work_date: '2026-11-10',
      staff_count: 1,
      total_worked_minutes: 480,
      total_ot_minutes: 60,
      total_night_minutes: 0,
      late_count: 1,
      total_late_minutes: 10,
      early_leave_count: 0,
      missing_punch_out_count: 0,
    },
  ],
  reconciliation: [
    {
      branch_id: BRANCH_1,
      report_date: '2026-11-10',
      report_revenue_vnd: 115000,
      payment_count: 2,
      payment_total_vnd: 115000,
      invoice_count: 2,
      invoice_total_vnd: 115000,
      payment_diff_vnd: 0,
      invoice_diff_vnd: 0,
    },
  ],
};

function makeReportsClient(): ReportsClient {
  return {
    listBranches: vi.fn(async () => [
      { id: BRANCH_1, name: 'CN1 - Quận 1' },
      { id: BRANCH_2, name: 'CN2 - Quận 3' },
    ]),
    getSummary: vi.fn(async () => SAMPLE_DATA),
    refreshReports: vi.fn(async () => ({
      refreshedAt: '2026-11-10T10:10:00.000Z',
      triggerSource: 'manual',
      durationMs: 12,
    })),
    exportReport: vi.fn(async () => {}),
  };
}

describe('ReportsDashboardPage (P8)', () => {
  it('renders branch dashboard for manager without admin branch switcher and supports export/refresh', async () => {
    const reportsClient = makeReportsClient();
    const manager: AuthProfile = {
      id: '00000000-0000-0000-0000-0000000000b1',
      branchId: BRANCH_1,
      role: 'manager',
      fullName: 'Quản lý CN1',
      isActive: true,
    };

    render(
      <MemoryRouter initialEntries={['/manager/reports']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(manager)}
          reportsClient={reportsClient}
        />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText('Báo cáo vận hành chi nhánh', undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Chi nhánh')).not.toBeInTheDocument();
    expect(await screen.findByText('Bạc xỉu', undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText('Đối chiếu: Khớp ✓')).toBeInTheDocument();
    expect(screen.getByText('Khung giờ cao điểm')).toBeInTheDocument();
    expect(screen.getByText(/Dữ liệu chưa khả dụng từ API hiện tại/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Xuất CSV' }));
    await waitFor(() => {
      expect(reportsClient.exportReport).toHaveBeenCalledWith(
        expect.objectContaining({ format: 'csv' }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Làm mới số liệu' }));
    await waitFor(() => {
      expect(reportsClient.refreshReports).toHaveBeenCalledTimes(1);
    });
  });

  it('shows compact labor placeholder and insufficient status when payroll is not approved and target is unset', async () => {
    window.localStorage.clear();
    const noLaborData: ReportDashboardData = {
      ...SAMPLE_DATA,
      laborCost: [],
      inventoryVariance: [],
      attendanceSummary: [],
    };
    const reportsClient: ReportsClient = {
      ...makeReportsClient(),
      getSummary: vi.fn(async () => noLaborData),
    };
    const admin: AuthProfile = {
      id: '00000000-0000-0000-0000-0000000000a1',
      branchId: BRANCH_1,
      role: 'admin',
      fullName: 'Chủ quán',
      isActive: true,
    };

    render(
      <MemoryRouter initialEntries={['/admin/reports']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(admin)}
          reportsClient={reportsClient}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Chưa chốt lương kỳ này')).toBeInTheDocument();
    expect(screen.getByText('Chưa đủ dữ liệu')).toBeInTheDocument();
    expect(screen.getByText('Đối chiếu: Khớp ✓')).toBeInTheDocument();
  });

  it('allows admin to filter across all branches or a specific branch and export XLSX', async () => {
    const reportsClient = makeReportsClient();
    const admin: AuthProfile = {
      id: '00000000-0000-0000-0000-0000000000a1',
      branchId: BRANCH_1,
      role: 'admin',
      fullName: 'Chủ quán',
      isActive: true,
    };

    render(
      <MemoryRouter initialEntries={['/admin/reports']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(admin)}
          reportsClient={reportsClient}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Báo cáo tổng hợp toàn hệ thống')).toBeInTheDocument();
    const branchSelect = await screen.findByLabelText('Chi nhánh');
    expect(branchSelect).toBeInTheDocument();
    await screen.findByRole('option', { name: 'CN2 - Quận 3' });

    fireEvent.change(branchSelect, { target: { value: BRANCH_2 } });
    await waitFor(() => {
      expect(reportsClient.getSummary).toHaveBeenLastCalledWith(
        expect.objectContaining({ branchId: BRANCH_2 }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Xuất XLSX' }));
    await waitFor(() => {
      expect(reportsClient.exportReport).toHaveBeenCalledWith(
        expect.objectContaining({ format: 'xlsx', branchId: BRANCH_2 }),
      );
    });
  });

  it('blocks staff from accessing /manager/reports and /admin/reports', async () => {
    const reportsClient = makeReportsClient();
    const staff: AuthProfile = {
      id: '00000000-0000-0000-0000-0000000000c1',
      branchId: BRANCH_1,
      role: 'staff',
      fullName: 'Nhân viên',
      isActive: true,
    };

    render(
      <MemoryRouter initialEntries={['/manager/reports']}>
        <AppShellRouter
          appEnv="development"
          authClient={makeAuthClient(staff)}
          reportsClient={reportsClient}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.queryByText('Báo cáo vận hành chi nhánh')).not.toBeInTheDocument();
    });
    expect(reportsClient.getSummary).not.toHaveBeenCalled();
  });
});
