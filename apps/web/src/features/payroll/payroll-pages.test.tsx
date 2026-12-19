import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AdminPayrollPage from '../../pages/AdminPayrollPage';
import StaffPayslipsPage from '../../pages/StaffPayslipsPage';
import { PayrollProvider } from './payroll-context';
import { formatVnd } from './payroll-format';
import type { PayrollClient, PayrollPeriod, Payslip } from './types';

const PERIOD: PayrollPeriod = {
  id: 'p1',
  branch_id: 'b1',
  branch_name: 'CN1',
  wage_region: 1,
  period_code: '2026-10',
  period_start: '2026-10-01',
  period_end: '2026-10-31',
  status: 'reviewed',
};

const SLIP: Payslip = {
  id: 's1',
  period_id: 'p1',
  period_code: '2026-10',
  period_start: '2026-10-01',
  period_end: '2026-10-31',
  period_status: 'locked',
  branch_name: 'CN1',
  employee_name: 'Nguyễn Văn A',
  pay_type: 'hourly',
  worked_minutes: 6000,
  gross_vnd: 3090000,
  insurance_employee_vnd: 0,
  pit_vnd: 0,
  advances_vnd: 500000,
  deductions_vnd: 0,
  net_vnd: 2590000,
  warnings: [],
  lines: [
    { id: 'l1', kind: 'earning', code: 'BASE_PAY', label: 'Lương cơ bản theo giờ', amount_vnd: 3000000, source: 'contract', sort_order: 1 },
  ],
};

function createClient(overrides: Partial<PayrollClient> = {}): PayrollClient {
  return {
    listMyPayslips: vi.fn(async () => [SLIP]),
    downloadPayslipPdf: vi.fn(async () => {}),
    listPeriods: vi.fn(async () => [PERIOD]),
    createPeriod: vi.fn(async () => PERIOD),
    calculatePeriod: vi.fn(async () => [SLIP]),
    listPeriodPayslips: vi.fn(async () => [SLIP]),
    reauthenticate: vi.fn(async () => {}),
    approvePeriod: vi.fn(async () => ({ ...PERIOD, status: 'approved' as const })),
    lockPeriod: vi.fn(async () => ({ ...PERIOD, status: 'locked' as const })),
    ...overrides,
  };
}

describe('formatVnd', () => {
  it('formats integer VND with dot grouping', () => {
    expect(formatVnd(2590000)).toBe('2.590.000 ₫');
    expect(formatVnd(-500000)).toBe('-500.000 ₫');
  });
});

describe('StaffPayslipsPage', () => {
  it('lists own locked payslips and downloads PDF', async () => {
    const client = createClient();
    render(
      <PayrollProvider client={client}>
        <StaffPayslipsPage />
      </PayrollProvider>,
    );
    expect(await screen.findByText('Kỳ 2026-10')).toBeTruthy();
    expect(screen.getByText('2.590.000 ₫')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Tải PDF kỳ 2026-10/ }));
    await waitFor(() => expect(client.downloadPayslipPdf).toHaveBeenCalledWith('s1', '2026-10'));
  });

  it('shows empty state when no locked payslip', async () => {
    const client = createClient({ listMyPayslips: vi.fn(async () => []) });
    render(
      <PayrollProvider client={client}>
        <StaffPayslipsPage />
      </PayrollProvider>,
    );
    expect(await screen.findByText(/Chưa có phiếu lương/)).toBeTruthy();
  });
});

describe('AdminPayrollPage', () => {
  it('requires password + TOTP re-authentication before approving a reviewed period', async () => {
    const client = createClient();
    render(
      <PayrollProvider client={client}>
        <AdminPayrollPage />
      </PayrollProvider>,
    );
    expect(await screen.findByText(/2026-10 · CN1/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Duyệt kỳ 2026-10' }));
    expect(client.approvePeriod).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'Secret#Pass123' } });
    fireEvent.change(screen.getByLabelText('Mã TOTP'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));

    await waitFor(() => expect(client.reauthenticate).toHaveBeenCalledWith('Secret#Pass123', '123456'));
    await waitFor(() => expect(client.approvePeriod).toHaveBeenCalledWith('p1'));
  });

  it('AUD-003: renders unverified legal params warning banner when legal_params_unverified > 0', async () => {
    const client = createClient({
      listPeriods: vi.fn(async () => [{ ...PERIOD, legal_params_unverified: 3 }]),
    });
    render(
      <PayrollProvider client={client}>
        <AdminPayrollPage />
      </PayrollProvider>,
    );
    const banner = await screen.findByTestId('unverified-legal-params-banner');
    expect(banner.textContent).toContain(
      'Tham số pháp lý chưa được xác nhận, không dùng cho chi trả thật',
    );
  });

  it('AUD-003: hides unverified legal params warning banner when legal_params_unverified is 0', async () => {
    const client = createClient({
      listPeriods: vi.fn(async () => [{ ...PERIOD, legal_params_unverified: 0 }]),
    });
    render(
      <PayrollProvider client={client}>
        <AdminPayrollPage />
      </PayrollProvider>,
    );
    expect(await screen.findByText(/2026-10 · CN1/)).toBeTruthy();
    expect(screen.queryByTestId('unverified-legal-params-banner')).toBeNull();
  });
});
