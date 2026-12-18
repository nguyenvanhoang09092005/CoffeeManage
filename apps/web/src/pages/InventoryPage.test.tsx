import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/auth-context';
import type { AuthClient, AuthProfile } from '../auth/types';
import { InventoryProvider } from '../features/inventory/inventory-context';
import type { InventoryClient, InventorySnapshot } from '../features/inventory/types';
import InventoryPage from './InventoryPage';

function createAuthClient(profile: AuthProfile): AuthClient {
  return {
    getSession: vi.fn(async () => ({ userId: profile.id, email: `${profile.role}@cafe.local` })),
    onAuthStateChange: vi.fn(() => () => {}),
    signInWithPassword: vi.fn(async () => ({ userId: profile.id, error: null })),
    signOut: vi.fn(async () => {}),
    loadProfile: vi.fn(async () => profile),
    getMfaState: vi.fn(async () => ({
      currentLevel: 'aal2' as const,
      verifiedTotpFactorId: 'totp-1',
    })),
    enrollTotp: vi.fn(async () => ({ factorId: 'f', qrCode: '', secret: '' })),
    verifyTotp: vi.fn(async () => ({ error: null })),
    updatePassword: vi.fn(async () => ({ error: null })),
  };
}

const MANAGER_PROFILE: AuthProfile = {
  id: '00000000-0000-0000-0000-0000000000b1',
  branchId: '11111111-1111-1111-1111-111111111111',
  role: 'manager',
  fullName: 'Quản lý CN1',
  isActive: true,
};

const ADMIN_PROFILE: AuthProfile = {
  id: '00000000-0000-0000-0000-0000000000a1',
  branchId: '11111111-1111-1111-1111-111111111111',
  role: 'admin',
  fullName: 'Admin Hệ Thống',
  isActive: true,
};

const STAFF_PROFILE: AuthProfile = {
  id: '00000000-0000-0000-0000-0000000000c1',
  branchId: '11111111-1111-1111-1111-111111111111',
  role: 'staff',
  fullName: 'Nhân viên CN1',
  isActive: true,
};

function createSnapshot(): InventorySnapshot {
  return {
    items: [
      {
        id: 'item-cf',
        branchId: '11111111-1111-1111-1111-111111111111',
        sku: 'CF-01',
        name: 'Cà phê hạt Arabica',
        baseUnit: 'g',
        minQty: 500,
        expiryWarningDays: 14,
        isActive: true,
      },
      {
        id: 'item-mk',
        branchId: '11111111-1111-1111-1111-111111111111',
        sku: 'MK-01',
        name: 'Sữa đặc',
        baseUnit: 'ml',
        minQty: 300,
        expiryWarningDays: 10,
        isActive: true,
      },
    ],
    conversions: [
      {
        id: 'conv-1',
        itemId: 'item-cf',
        branchId: '11111111-1111-1111-1111-111111111111',
        unitName: 'kg',
        factorToBase: 1000,
      },
    ],
    suppliers: [
      {
        id: 'sup-1',
        branchId: '11111111-1111-1111-1111-111111111111',
        name: 'NCC Đà Lạt',
        contactName: 'Anh Minh',
        phone: '0901000001',
        isActive: true,
      },
    ],
    levels: [
      {
        id: 'sl-cf',
        branchId: '11111111-1111-1111-1111-111111111111',
        itemId: 'item-cf',
        qtyBase: 300,
        avgCostVnd: 250,
        updatedAt: '2026-12-18T00:00:00Z',
      },
      {
        id: 'sl-mk',
        branchId: '11111111-1111-1111-1111-111111111111',
        itemId: 'item-mk',
        qtyBase: 1500,
        avgCostVnd: 70,
        updatedAt: '2026-12-18T00:00:00Z',
      },
    ],
    batches: [
      {
        id: 'bat-1',
        branchId: '11111111-1111-1111-1111-111111111111',
        itemId: 'item-cf',
        poId: 'po-1',
        lotCode: 'LOT-CF-SOON',
        expiryDate: '2026-12-22',
        qtyInitial: 1000,
        qtyRemaining: 300,
        unitCostVnd: 250,
        receivedAt: '2026-12-01T00:00:00Z',
      },
    ],
    purchaseOrders: [
      {
        id: 'po-1',
        branchId: '11111111-1111-1111-1111-111111111111',
        supplierId: 'sup-1',
        poNumber: 'PO-20261218-01',
        status: 'ordered',
        expectedAt: '2026-12-19',
        note: 'Nhập tuần mới',
        createdAt: '2026-12-18T01:00:00Z',
        lines: [
          {
            id: 'pol-1',
            poId: 'po-1',
            itemId: 'item-cf',
            unitName: 'kg',
            factorToBase: 1000,
            qtyOrdered: 2,
            qtyReceived: 0,
            unitCostVnd: 240000,
          },
        ],
      },
    ],
    stocktakes: [
      {
        id: 'st-small',
        branchId: '11111111-1111-1111-1111-111111111111',
        status: 'pending_approval',
        note: 'Kiểm kê cuối ca',
        varianceValueVnd: 25000,
        adminRequired: false,
        createdAt: '2026-12-18T02:00:00Z',
        lines: [
          {
            id: 'stl-1',
            stocktakeId: 'st-small',
            itemId: 'item-cf',
            expectedQty: 300,
            countedQty: 200,
            varianceQty: -100,
            unitCostVnd: 250,
            varianceValueVnd: -25000,
          },
        ],
      },
      {
        id: 'st-big',
        branchId: '11111111-1111-1111-1111-111111111111',
        status: 'pending_admin',
        note: 'Chênh lệch lớn',
        varianceValueVnd: 625000,
        adminRequired: true,
        createdAt: '2026-12-18T03:00:00Z',
        lines: [
          {
            id: 'stl-2',
            stocktakeId: 'st-big',
            itemId: 'item-cf',
            expectedQty: 300,
            countedQty: 2800,
            varianceQty: 2500,
            unitCostVnd: 250,
            varianceValueVnd: 625000,
          },
        ],
      },
    ],
    movements: [],
  };
}

function createMockClient(snapshot = createSnapshot()): InventoryClient {
  return {
    listSnapshot: vi.fn(async () => snapshot),
    createPurchaseOrder: vi.fn(async () => {}),
    receiveGoods: vi.fn(async () => {}),
    recordWaste: vi.fn(async () => ({ newQtyBase: 250, avgCostVnd: 250 })),
    transferStock: vi.fn(async () => {}),
    createStocktake: vi.fn(async () => {}),
    approveStocktake: vi.fn(async () => {}),
  };
}

function renderPage(profile: AuthProfile, client: InventoryClient) {
  return render(
    <AuthProvider client={createAuthClient(profile)}>
      <InventoryProvider client={client}>
        <InventoryPage todayIso="2026-12-18" />
      </InventoryProvider>
    </AuthProvider>,
  );
}

describe('InventoryPage', () => {
  it('shows stock levels, low-stock warning, and FEFO expiring batch warning', async () => {
    const client = createMockClient();
    renderPage(MANAGER_PROFILE, client);

    expect(await screen.findByText(/tồn kho hiện tại/i)).toBeInTheDocument();
    expect(screen.getAllByText(/cà phê hạt arabica/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/dưới mức tối thiểu/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/sắp hết hạn/i)).toBeInTheDocument();
    expect(screen.getAllByText(/LOT-CF-SOON/i).length).toBeGreaterThanOrEqual(1);
  });

  it('lets manager receive goods against an open PO', async () => {
    const client = createMockClient();
    renderPage(MANAGER_PROFILE, client);

    await screen.findByText(/tồn kho hiện tại/i);
    fireEvent.click(screen.getByRole('tab', { name: /nhập hàng \(po\)/i }));

    expect(await screen.findByText(/PO-20261218-01/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/số lượng nhận/i), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/đơn giá nhập/i), { target: { value: '240000' } });
    fireEvent.change(screen.getByLabelText(/hạn sử dụng/i), { target: { value: '2027-02-01' } });
    fireEvent.click(screen.getByRole('button', { name: /xác nhận nhập kho/i }));

    await waitFor(() => {
      expect(client.receiveGoods).toHaveBeenCalledWith(
        expect.objectContaining({
          poId: 'po-1',
          lines: [
            expect.objectContaining({
              poLineId: 'pol-1',
              qtyReceived: 1,
              unitCostVnd: 240000,
              expiryDate: '2027-02-01',
            }),
          ],
        }),
      );
    });
  });

  it('requires a reason >= 3 chars when recording waste', async () => {
    const client = createMockClient();
    renderPage(STAFF_PROFILE, client);

    await screen.findByText(/tồn kho hiện tại/i);
    fireEvent.click(screen.getByRole('tab', { name: /hao hụt/i }));

    fireEvent.change(screen.getByLabelText(/số lượng hao hụt/i), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText(/lý do hao hụt/i), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: /ghi nhận hao hụt/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/lý do/i);
    expect(client.recordWaste).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/lý do hao hụt/i), {
      target: { value: 'Đổ bể trong ca sáng' },
    });
    fireEvent.click(screen.getByRole('button', { name: /ghi nhận hao hụt/i }));

    await waitFor(() => {
      expect(client.recordWaste).toHaveBeenCalledWith(
        expect.objectContaining({
          itemId: 'item-cf',
          qtyBase: 50,
          reason: 'Đổ bể trong ca sáng',
        }),
      );
    });
  });

  it('allows manager to approve small stocktake but restricts >=500,000 VND stocktake to admin', async () => {
    const client = createMockClient();
    renderPage(MANAGER_PROFILE, client);

    await screen.findByText(/tồn kho hiện tại/i);
    fireEvent.click(screen.getByRole('tab', { name: /kiểm kê/i }));

    // Manager can approve small variance (<500k)
    const approveSmallBtn = await screen.findByRole('button', { name: /duyệt phiếu st-small/i });
    expect(approveSmallBtn).not.toBeDisabled();
    fireEvent.click(approveSmallBtn);

    await waitFor(() => {
      expect(client.approveStocktake).toHaveBeenCalledWith(
        expect.objectContaining({ stocktakeId: 'st-small', approve: true }),
      );
    });

    // Manager CANNOT approve big variance (>=500k)
    expect(screen.getByText(/cần admin duyệt/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /duyệt phiếu st-big/i })).not.toBeInTheDocument();
  });

  it('allows admin to approve high-variance stocktake >= 500,000 VND', async () => {
    const client = createMockClient();
    renderPage(ADMIN_PROFILE, client);

    await screen.findByText(/tồn kho hiện tại/i);
    fireEvent.click(screen.getByRole('tab', { name: /kiểm kê/i }));

    const approveBigBtn = await screen.findByRole('button', { name: /duyệt phiếu st-big/i });
    fireEvent.click(approveBigBtn);

    await waitFor(() => {
      expect(client.approveStocktake).toHaveBeenCalledWith(
        expect.objectContaining({ stocktakeId: 'st-big', approve: true }),
      );
    });
  });

  it('prevents staff from seeing PO receiving tab or stocktake approval actions', async () => {
    const client = createMockClient();
    renderPage(STAFF_PROFILE, client);

    await screen.findByText(/tồn kho hiện tại/i);
    expect(screen.queryByRole('tab', { name: /nhập hàng \(po\)/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /kiểm kê/i }));
    expect(screen.queryByRole('button', { name: /duyệt phiếu/i })).not.toBeInTheDocument();
  });
});
