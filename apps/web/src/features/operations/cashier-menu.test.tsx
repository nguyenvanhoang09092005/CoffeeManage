import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/auth-context';
import type { AppRole, AuthClient } from '../../auth/types';
import CashierPage from '../../pages/CashierPage';
import MenuManagePage from '../../pages/MenuManagePage';
import { MockInvoiceProvider } from './invoice-provider';
import { OperationsProvider } from './operations-context';
import type {
  CashShiftRecord,
  InvoiceRecord,
  MenuCategory,
  MenuItem,
  OperationsClient,
  OrderRecord,
  PaymentRecord,
} from './types';

const BRANCH_1 = '11111111-1111-1111-1111-111111111111';

function createAuth(role: AppRole): AuthClient {
  return {
    getSession: vi.fn(async () => ({ userId: `u-${role}` })),
    onAuthStateChange: vi.fn(() => () => {}),
    signInWithPassword: vi.fn(async () => ({ userId: `u-${role}`, error: null })),
    signOut: vi.fn(async () => {}),
    loadProfile: vi.fn(async () => ({
      id: `u-${role}`,
      branchId: BRANCH_1,
      role,
      fullName: `User ${role}`,
      isActive: true,
    })),
    getMfaState: vi.fn(async () => ({
      currentLevel: role === 'staff' ? ('aal1' as const) : ('aal2' as const),
      verifiedTotpFactorId: role === 'staff' ? null : 'f-1',
    })),
    enrollTotp: vi.fn(async () => ({
      factorId: 'f-1',
      qrCode: 'data:image/svg+xml;utf-8,<svg></svg>',
      secret: 'S',
    })),
    verifyTotp: vi.fn(async () => ({ error: null })),
    updatePassword: vi.fn(async () => ({ error: null })),
  };
}

function createCashierMockState() {
  const categories: MenuCategory[] = [
    { id: 'cat-1', branchId: BRANCH_1, name: 'Cà phê', sortOrder: 1, isActive: true },
  ];
  const menuItems: MenuItem[] = [];
  const orders: OrderRecord[] = [
    {
      id: '44444444-4444-4444-4444-444444444401',
      clientKey: '77777777-7777-7777-7777-777777777701',
      branchId: BRANCH_1,
      tableLabel: 'Bàn 2',
      status: 'served',
      createdBy: 'u-staff',
      totalVnd: 58000,
      voidReason: null,
      voidedBy: null,
      voidedAt: null,
      createdAt: '2026-12-18T10:00:00.000Z',
      updatedAt: '2026-12-18T10:05:00.000Z',
      items: [
        {
          id: 'oi-1',
          orderId: '44444444-4444-4444-4444-444444444401',
          menuItemId: 'm-1',
          menuItemName: 'Cà phê sữa',
          qty: 2,
          unitPriceVnd: 29000,
          note: null,
        },
      ],
    },
    {
      id: '44444444-4444-4444-4444-444444444402',
      clientKey: '77777777-7777-7777-7777-777777777702',
      branchId: BRANCH_1,
      tableLabel: 'Mang đi',
      status: 'served',
      createdBy: 'u-staff',
      totalVnd: 35000,
      voidReason: null,
      voidedBy: null,
      voidedAt: null,
      createdAt: '2026-12-18T10:06:00.000Z',
      updatedAt: '2026-12-18T10:08:00.000Z',
      items: [
        {
          id: 'oi-2',
          orderId: '44444444-4444-4444-4444-444444444402',
          menuItemId: 'm-2',
          menuItemName: 'Trà đào',
          qty: 1,
          unitPriceVnd: 35000,
          note: null,
        },
      ],
    },
  ];
  const payments: PaymentRecord[] = [];
  const shifts: CashShiftRecord[] = [];
  const invoices: InvoiceRecord[] = [];

  const client: OperationsClient = {
    async listMenuCategories() {
      return [...categories];
    },
    async createMenuCategory(input) {
      const created: MenuCategory = {
        id: `cat-${categories.length + 1}`,
        branchId: input.branchId,
        name: input.name,
        sortOrder: input.sortOrder ?? 0,
        isActive: true,
      };
      categories.push(created);
      return created;
    },
    async updateMenuCategory(id, patch) {
      const cat = categories.find((c) => c.id === id)!;
      Object.assign(cat, patch);
      return { ...cat };
    },
    async listMenuItems() {
      return [...menuItems];
    },
    async createMenuItem(input) {
      const created: MenuItem = {
        id: `m-${menuItems.length + 1}`,
        branchId: input.branchId,
        categoryId: input.categoryId,
        category: input.category,
        name: input.name,
        priceVnd: input.priceVnd,
        imageUrl: input.imageUrl ?? null,
        isActive: true,
      };
      menuItems.push(created);
      return created;
    },
    async updateMenuItem(id, patch) {
      const item = menuItems.find((m) => m.id === id)!;
      Object.assign(item, patch);
      return { ...item };
    },
    async uploadMenuImage() {
      return 'https://res.cloudinary.com/demo-cafe/image/upload/v1700/cafe-erp/menu/b1/tra-dao.png';
    },
    async submitOrder() {
      throw new Error('unused');
    },
    async listOrders(_branchId, statuses) {
      return orders.filter((o) => !statuses || statuses.includes(o.status));
    },
    async advanceOrder(orderId, to) {
      const order = orders.find((o) => o.id === orderId)!;
      order.status = to;
      return { ...order };
    },
    subscribeBranchOrders() {
      return () => {};
    },
    async payAndCompleteOrder(input) {
      const order = orders.find((o) => o.id === input.orderId)!;
      if (input.method === 'cash' && !input.cashShiftId) {
        throw new Error('cash shift required for cash payment');
      }
      const payment: PaymentRecord = {
        id: `pay-${payments.length + 1}`,
        orderId: order.id,
        branchId: BRANCH_1,
        cashShiftId: input.method === 'cash' ? input.cashShiftId ?? null : null,
        method: input.method,
        amountVnd: order.totalVnd,
        cashTenderedVnd: input.method === 'cash' ? input.cashTenderedVnd ?? order.totalVnd : null,
        changeVnd:
          input.method === 'cash' ? (input.cashTenderedVnd ?? order.totalVnd) - order.totalVnd : 0,
        transferRef: input.transferRef ?? null,
        status: 'completed',
        paidBy: 'u-staff',
        paidAt: '2026-12-18T10:10:00.000Z',
        refundReason: null,
      };
      payments.push(payment);
      order.status = 'paid';
      return { order: { ...order }, payment, shortages: [] };
    },
    async listPayments() {
      return [...payments];
    },
    async getActiveCashShift() {
      return shifts.find((s) => s.status === 'open') ?? null;
    },
    async listCashShifts() {
      return [...shifts];
    },
    async openCashShift(openingFloatVnd) {
      const shift: CashShiftRecord = {
        id: `shift-${shifts.length + 1}`,
        branchId: BRANCH_1,
        openedBy: 'u-staff',
        openedAt: '2026-12-18T08:00:00.000Z',
        openingFloatVnd,
        closedBy: null,
        closedAt: null,
        expectedCashVnd: null,
        countedCashVnd: null,
        varianceVnd: null,
        closeNote: null,
        status: 'open',
        approvedBy: null,
        approvedAt: null,
        approvalNote: null,
      };
      shifts.unshift(shift);
      return shift;
    },
    async closeCashShift(shiftId, countedCashVnd, note) {
      const shift = shifts.find((s) => s.id === shiftId)!;
      const cashSales = payments
        .filter((p) => p.cashShiftId === shiftId && p.method === 'cash' && p.status === 'completed')
        .reduce((sum, p) => sum + p.amountVnd, 0);
      shift.expectedCashVnd = shift.openingFloatVnd + cashSales;
      shift.countedCashVnd = countedCashVnd;
      shift.varianceVnd = countedCashVnd - shift.expectedCashVnd;
      shift.closeNote = note ?? null;
      shift.status = shift.varianceVnd === 0 ? 'closed' : 'pending_approval';
      return { ...shift };
    },
    async approveCashShift(shiftId, note) {
      const shift = shifts.find((s) => s.id === shiftId)!;
      shift.status = 'approved';
      shift.approvedBy = 'u-manager';
      shift.approvalNote = note ?? null;
      return { ...shift };
    },
    async saveInvoiceResult(input) {
      const inv: InvoiceRecord = {
        id: `inv-${invoices.length + 1}`,
        orderId: input.orderId,
        branchId: BRANCH_1,
        provider: input.provider,
        invoiceNumber: input.invoiceNumber,
        lookupCode: input.lookupCode,
        status: input.status,
        totalVnd: orders.find((o) => o.id === input.orderId)?.totalVnd ?? 0,
        issuedAt: '2026-12-18T10:10:01.000Z',
        errorMessage: null,
      };
      invoices.push(inv);
      return inv;
    },
    async listInvoices() {
      return [...invoices];
    },
  };

  return { client, orders, payments, shifts, invoices, menuItems };
}

function renderWithProviders(ui: React.ReactNode, role: AppRole, client: OperationsClient) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AuthProvider client={createAuth(role)}>
          <OperationsProvider client={client} invoiceProvider={new MockInvoiceProvider()}>
            {ui}
          </OperationsProvider>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('P3 Cashier (cash + VietQR + cash shifts + 58/80mm receipt + mock invoice) & Menu CRUD', () => {
  it('processes cash payment with change, issues mock invoice, toggles 58/80mm receipt, and handles shift variance approval', async () => {
    const state = createCashierMockState();
    const { unmount } = renderWithProviders(<CashierPage />, 'staff', state.client);

    // 1. Open cash shift with 500,000 VND
    const openBtn = await screen.findByRole('button', { name: /mở ca két/i });
    fireEvent.click(openBtn);
    expect(await screen.findByText(/ca két đang mở/i)).toBeInTheDocument();

    // 2. Pay order 1 (58,000 VND) with 100,000 VND cash -> change 42,000 VND
    const tenderedInput = screen.getByLabelText(/tiền khách đưa/i);
    fireEvent.change(tenderedInput, { target: { value: '100000' } });
    expect(screen.getByTestId('cash-change-vnd')).toHaveTextContent('42.000');

    fireEvent.click(screen.getByRole('button', { name: /xác nhận thu tiền mặt/i }));

    // 3. Receipt print view appears with mock invoice number, lookup code & 58/80mm switch
    const receipt = await screen.findByTestId('receipt-print-sheet');
    expect(receipt).toHaveClass('receipt-80mm');
    expect(receipt).toHaveTextContent(/MOCK-/);
    expect(receipt).toHaveTextContent(/TC-/);
    expect(state.invoices).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: /khổ 58mm/i }));
    expect(screen.getByTestId('receipt-print-sheet')).toHaveClass('receipt-58mm');

    // 4. Close cash shift with discrepancy (expected 558,000, counted 550,000 -> variance -8,000 -> pending_approval)
    fireEvent.change(screen.getByLabelText(/tiền mặt đếm thực tế/i), {
      target: { value: '550000' },
    });
    fireEvent.click(screen.getByRole('button', { name: /đóng ca két/i }));
    expect((await screen.findAllByText(/chờ quản lý duyệt/i)).length).toBeGreaterThan(0);
    // Staff does NOT see manager approval button
    expect(screen.queryByRole('button', { name: /duyệt chênh lệch/i })).not.toBeInTheDocument();
    unmount();

    // 5. Manager opens CashierPage and approves cash shift discrepancy
    renderWithProviders(<CashierPage />, 'manager', state.client);
    const approveBtn = await screen.findByRole('button', { name: /duyệt chênh lệch/i });
    fireEvent.click(approveBtn);
    expect(await screen.findByText(/quản lý đã duyệt/i)).toBeInTheDocument();
  });

  it('supports VietQR manual payment confirmation with local QR code', async () => {
    const state = createCashierMockState();
    renderWithProviders(<CashierPage />, 'staff', state.client);

    fireEvent.click(await screen.findByRole('button', { name: /chuyển khoản vietqr/i }));
    expect(screen.getByRole('img', { name: /mã vietqr đơn/i })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/mã tham chiếu giao dịch/i), {
      target: { value: 'FT2612188888' },
    });
    fireEvent.click(screen.getByRole('button', { name: /xác nhận đã nhận tiền vietqr/i }));

    await waitFor(() => {
      expect(state.payments).toHaveLength(1);
      expect(state.payments[0]?.method).toBe('vietqr');
      expect(state.payments[0]?.transferRef).toBe('FT2612188888');
      expect(state.invoices).toHaveLength(1);
    });
  });

  it('AUD-002: shows "Chưa mở ca két" alert and disables cash submit when no cash shift is open, while allowing VietQR', async () => {
    const state = createCashierMockState();
    renderWithProviders(<CashierPage />, 'staff', state.client);

    const alert = await screen.findByTestId('cash-shift-required-alert');
    expect(alert.textContent).toMatch(/chưa mở ca két/i);

    fireEvent.change(screen.getByLabelText(/tiền khách đưa/i), {
      target: { value: '100000' },
    });
    const cashSubmit = screen.getByRole('button', { name: /xác nhận thu tiền mặt/i });
    expect(cashSubmit).toBeDisabled();

    // Switching to VietQR allows payment without an open cash shift
    fireEvent.click(screen.getByRole('button', { name: /chuyển khoản vietqr/i }));
    const qrSubmit = screen.getByRole('button', { name: /xác nhận đã nhận tiền vietqr/i });
    expect(qrSubmit).not.toBeDisabled();
  });

  it('allows manager to create categories, upload Cloudinary image (f_auto,q_auto), and add menu items', async () => {
    const state = createCashierMockState();
    renderWithProviders(<MenuManagePage />, 'manager', state.client);

    // Add category "Trà"
    fireEvent.change(await screen.findByPlaceholderText(/tên nhóm/i), {
      target: { value: 'Trà' },
    });
    fireEvent.click(screen.getByRole('button', { name: /thêm nhóm/i }));
    expect((await screen.findAllByText('Trà')).length).toBeGreaterThan(0);

    // Upload image -> Cloudinary f_auto,q_auto preview
    const fileInput = screen.getByLabelText(/ảnh món/i);
    const pngFile = new File([new Uint8Array(100)], 'tra-dao.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });
    expect(await screen.findByText(/đã tải ảnh lên cloudinary/i)).toBeInTheDocument();

    // Create item
    fireEvent.change(screen.getByLabelText(/tên món/i), { target: { value: 'Trà đào cam sả' } });
    fireEvent.change(screen.getByLabelText(/giá bán/i), { target: { value: '39000' } });
    fireEvent.click(screen.getByRole('button', { name: /^thêm món$/i }));

    const itemImg = await screen.findByAltText('Trà đào cam sả');
    expect(itemImg.getAttribute('src')).toContain('w_600,h_450,c_fill,f_auto,q_auto');
    expect(itemImg.getAttribute('loading')).toBe('lazy');
    expect(itemImg.getAttribute('width')).toBe('600');
    expect(itemImg.getAttribute('height')).toBe('450');
  });

  it('supports menu search, category chips, list/grid view toggle, and right-side edit drawer', async () => {
    const state = createCashierMockState();
    state.menuItems.push(
      {
        id: 'm-1',
        branchId: BRANCH_1,
        categoryId: 'cat-1',
        category: 'Cà phê',
        name: 'Cà phê sữa đá',
        priceVnd: 29000,
        imageUrl: null,
        isActive: true,
      },
      {
        id: 'm-2',
        branchId: BRANCH_1,
        categoryId: null,
        category: null,
        name: 'Bánh sừng bò',
        priceVnd: 45000,
        imageUrl: null,
        isActive: false,
      },
    );

    renderWithProviders(<MenuManagePage />, 'manager', state.client);

    // Wait for items to render
    expect(await screen.findByText('Cà phê sữa đá')).toBeInTheDocument();
    expect(screen.getByText('Bánh sừng bò')).toBeInTheDocument();

    // Filter by category chip "Cà phê"
    fireEvent.click(screen.getByRole('tab', { name: /cà phê/i }));
    expect(screen.getByText('Cà phê sữa đá')).toBeInTheDocument();
    expect(screen.queryByText('Bánh sừng bò')).not.toBeInTheDocument();

    // Reset back to All and switch to list view
    fireEvent.click(screen.getByRole('tab', { name: /tất cả/i }));
    fireEvent.click(screen.getByRole('button', { name: /xem dạng danh sách/i }));
    expect(screen.getByRole('table')).toBeInTheDocument();

    // Open edit drawer and update price
    fireEvent.click(screen.getByRole('button', { name: /sửa món cà phê sữa đá/i }));
    const drawer = await screen.findByRole('dialog', { name: /chỉnh sửa món cà phê sữa đá/i });
    expect(drawer).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/giá bán \(vnd\)/i, { selector: '#drawer-item-price' }), {
      target: { value: '32000' },
    });
    fireEvent.click(screen.getByRole('button', { name: /lưu thay đổi/i }));

    await waitFor(() => {
      expect(state.menuItems[0]?.priceVnd).toBe(32000);
    });
  });
});
