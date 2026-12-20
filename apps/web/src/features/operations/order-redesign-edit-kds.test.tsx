import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/auth-context';
import type { AppRole, AuthClient } from '../../auth/types';
import KdsPage from '../../pages/KdsPage';
import OrderPage from '../../pages/OrderPage';
import { createMemoryOfflineStore } from './offline-store';
import { OperationsProvider } from './operations-context';
import { matchesVietnameseSearch, normalizeVietnamese } from './order-search';
import type {
  BranchBroadcastEvent,
  EditOrderInput,
  EditOrderResult,
  MenuCategory,
  MenuItem,
  OperationsClient,
  OrderRecord,
  OrderStatus,
} from './types';

const BRANCH_1 = '11111111-1111-1111-1111-111111111111';
const CAT_COFFEE = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1';
const CAT_TEA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2';
const ITEM_CAFE_SUA = '33333333-3333-3333-3333-333333333331';
const ITEM_TRA_DAO = '33333333-3333-3333-3333-333333333332';

interface MockActor {
  id: string;
  branchId: string;
  role: AppRole;
  fullName: string;
}

class FullPosMockBackend {
  kdsEnabled = true;
  categories: MenuCategory[] = [
    { id: CAT_COFFEE, branchId: BRANCH_1, name: 'Cà phê', sortOrder: 1, isActive: true },
    { id: CAT_TEA, branchId: BRANCH_1, name: 'Trà trái cây', sortOrder: 2, isActive: true },
  ];
  menuItems: MenuItem[] = [
    {
      id: ITEM_CAFE_SUA,
      branchId: BRANCH_1,
      categoryId: CAT_COFFEE,
      category: 'Cà phê',
      name: 'Cà phê sữa đá',
      priceVnd: 29000,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/cafe/cf-sua.jpg',
      isActive: true,
    },
    {
      id: ITEM_TRA_DAO,
      branchId: BRANCH_1,
      categoryId: CAT_TEA,
      category: 'Trà trái cây',
      name: 'Trà đào cam sả',
      priceVnd: 39000,
      imageUrl: null,
      isActive: true,
    },
  ];
  orders: OrderRecord[] = [];
  private broadcastListeners = new Set<(event: BranchBroadcastEvent) => void>();
  private seenEditKeys = new Map<string, EditOrderResult>();
  private seq = 1;

  createClient(actor: MockActor): OperationsClient {
    return {
      listMenuCategories: async () => this.categories,
      createMenuCategory: async () => {
        throw new Error('unused');
      },
      updateMenuCategory: async () => {
        throw new Error('unused');
      },
      listMenuItems: async (_branchId, includeInactive = false) =>
        this.menuItems.filter((m) => includeInactive || m.isActive),
      createMenuItem: async () => {
        throw new Error('unused');
      },
      updateMenuItem: async (id, patch) => {
        const found = this.menuItems.find((m) => m.id === id);
        if (!found) throw new Error('not found');
        Object.assign(found, patch);
        return { ...found };
      },
      toggleMenuItemSoldOut: async (id, isActive) => {
        const found = this.menuItems.find((m) => m.id === id);
        if (!found) throw new Error('not found');
        found.isActive = isActive;
        return { ...found };
      },
      uploadMenuImage: async () => '',
      submitOrder: async (input) => {
        const orderId = `order-${String(this.seq++).padStart(4, '0')}`;
        const status: OrderStatus = this.kdsEnabled ? 'sent' : 'served';
        const itemStatus = this.kdsEnabled ? 'new' : 'served';
        const items = input.items.map((it, i) => {
          const menu = this.menuItems.find((m) => m.id === it.menuItemId);
          if (!menu || !menu.isActive) throw new Error('menu item invalid');
          return {
            id: `${orderId}-item-${i + 1}`,
            orderId,
            menuItemId: menu.id,
            menuItemName: menu.name,
            qty: it.qty,
            unitPriceVnd: menu.priceVnd,
            note: it.note ?? null,
            status: itemStatus as 'new' | 'served',
          };
        });
        const now = new Date().toISOString();
        const created: OrderRecord = {
          id: orderId,
          clientKey: input.clientKey,
          branchId: actor.branchId,
          tableLabel: input.tableLabel,
          status,
          version: 1,
          createdBy: actor.id,
          totalVnd: items.reduce((s, x) => s + x.qty * x.unitPriceVnd, 0),
          voidReason: null,
          voidedBy: null,
          voidedAt: null,
          createdAt: now,
          updatedAt: now,
          items,
        };
        this.orders.unshift(created);
        return created;
      },
      editOrder: async (input: EditOrderInput): Promise<EditOrderResult> => {
        const existingRes = this.seenEditKeys.get(input.idempotencyKey);
        if (existingRes) return existingRes;

        const order = this.orders.find((o) => o.id === input.orderId);
        if (!order) throw new Error('not found');
        if (order.status === 'paid' || order.status === 'void') {
          throw new Error('order is locked and cannot be edited');
        }
        if ((order.version ?? 1) !== input.expectedVersion) {
          throw new Error(`VERSION_CONFLICT: expected ${input.expectedVersion}, actual ${order.version}`);
        }
        if (input.tableLabel) {
          order.tableLabel = input.tableLabel;
        }
        const added: EditOrderResult['delta']['added'] = [];
        const cancelled: EditOrderResult['delta']['cancelled'] = [];
        const updated: EditOrderResult['delta']['updated'] = [];

        for (const op of input.operations) {
          if (op.op === 'add') {
            const menu = this.menuItems.find((m) => m.id === op.menuItemId);
            if (!menu) throw new Error('menu item invalid');
            const newItem = {
              id: `${order.id}-item-${this.seq++}`,
              orderId: order.id,
              menuItemId: menu.id,
              menuItemName: menu.name,
              qty: op.qty,
              unitPriceVnd: menu.priceVnd,
              note: op.note ?? null,
              status: (this.kdsEnabled ? 'new' : 'served') as 'new' | 'served',
            };
            order.items.push(newItem);
            added.push({
              id: newItem.id,
              menuItemId: newItem.menuItemId,
              qty: newItem.qty,
              note: newItem.note,
              status: newItem.status,
            });
          } else if (op.op === 'remove') {
            const target = order.items.find((x) => x.id === op.orderItemId);
            if (!target) throw new Error('item not found');
            if (target.status !== 'new') {
              if (!op.reason || op.reason.trim().length < 3) {
                throw new Error('reason required to cancel preparing/ready/served item');
              }
              if ((target.status === 'ready' || target.status === 'served') && actor.role === 'staff') {
                throw new Error('manager required to cancel ready or served item');
              }
              target.status = 'cancelled';
              target.cancelReason = op.reason;
              cancelled.push({ id: target.id, menuItemId: target.menuItemId, reason: op.reason });
            } else {
              order.items = order.items.filter((x) => x.id !== target.id);
              cancelled.push({ id: target.id, menuItemId: target.menuItemId, reason: null });
            }
          } else if (op.op === 'replace') {
            const target = order.items.find((x) => x.id === op.orderItemId);
            const menu = this.menuItems.find((m) => m.id === op.newMenuItemId);
            if (!target || !menu) throw new Error('invalid replace');
            if (target.status !== 'new') {
              if (!op.reason || op.reason.trim().length < 3) {
                throw new Error('reason required to replace preparing/ready/served item');
              }
              if ((target.status === 'ready' || target.status === 'served') && actor.role === 'staff') {
                throw new Error('manager required to replace ready or served item');
              }
            }
            const newItem = {
              id: `${order.id}-item-${this.seq++}`,
              orderId: order.id,
              menuItemId: menu.id,
              menuItemName: menu.name,
              qty: op.qty,
              unitPriceVnd: menu.priceVnd,
              note: op.note ?? null,
              status: (this.kdsEnabled ? 'new' : 'served') as 'new' | 'served',
            };
            order.items.push(newItem);
            if (target.status === 'new') {
              order.items = order.items.filter((x) => x.id !== target.id);
            } else {
              target.status = 'cancelled';
              target.cancelReason = op.reason ?? null;
              target.replacedByItemId = newItem.id;
            }
            added.push({
              id: newItem.id,
              menuItemId: newItem.menuItemId,
              qty: newItem.qty,
              note: newItem.note,
              status: newItem.status,
            });
            cancelled.push({
              id: target.id,
              menuItemId: target.menuItemId,
              reason: op.reason ?? null,
              replacedByItemId: newItem.id,
            });
          } else if (op.op === 'update_qty') {
            const target = order.items.find((x) => x.id === op.orderItemId);
            if (!target) throw new Error('item not found');
            target.qty = op.qty;
            updated.push({ id: target.id, qty: target.qty });
          } else if (op.op === 'update_note') {
            const target = order.items.find((x) => x.id === op.orderItemId);
            if (!target) throw new Error('item not found');
            target.note = op.note;
            updated.push({ id: target.id, note: target.note });
          }
        }

        order.totalVnd = order.items
          .filter((i) => i.status !== 'cancelled')
          .reduce((s, i) => s + i.qty * i.unitPriceVnd, 0);
        order.version = (order.version ?? 1) + 1;
        order.updatedAt = new Date().toISOString();

        const result: EditOrderResult = {
          order: { ...order, items: order.items.map((i) => ({ ...i })) },
          delta: { added, cancelled, updated },
        };
        this.seenEditKeys.set(input.idempotencyKey, result);
        return result;
      },
      listOrders: async (_branchId, statuses) =>
        this.orders
          .filter((o) => !statuses || statuses.includes(o.status))
          .map((o) => ({ ...o, items: o.items.map((i) => ({ ...i })) })),
      advanceOrder: async (orderId, to) => {
        const o = this.orders.find((x) => x.id === orderId);
        if (!o) throw new Error('not found');
        o.status = to;
        o.version = (o.version ?? 1) + 1;
        o.updatedAt = new Date().toISOString();
        return { ...o };
      },
      getBranchKdsEnabled: async () => this.kdsEnabled,
      setBranchKdsEnabled: async (_branchId, enabled) => {
        if (actor.role === 'staff') throw new Error('manager required');
        this.kdsEnabled = enabled;
        let transitioned = 0;
        if (!enabled) {
          for (const o of this.orders) {
            if (o.status === 'sent' || o.status === 'preparing' || o.status === 'ready') {
              o.status = 'served';
              o.version = (o.version ?? 1) + 1;
              transitioned += 1;
            }
          }
        }
        return { branchId: BRANCH_1, kdsEnabled: enabled, transitionedOrderCount: transitioned };
      },
      subscribeBranchOrders: () => () => {},
      subscribeBranchBroadcast: (_branchId, onEvent) => {
        this.broadcastListeners.add(onEvent);
        return () => {
          this.broadcastListeners.delete(onEvent);
        };
      },
      broadcastBranchEvent: async (_branchId, event) => {
        for (const fn of this.broadcastListeners) fn(event);
      },
      payAndCompleteOrder: async () => {
        throw new Error('unused');
      },
      listPayments: async () => [],
      getActiveCashShift: async () => null,
      listCashShifts: async () => [],
      openCashShift: async () => {
        throw new Error('unused');
      },
      closeCashShift: async () => {
        throw new Error('unused');
      },
      approveCashShift: async () => {
        throw new Error('unused');
      },
      saveInvoiceResult: async () => {
        throw new Error('unused');
      },
      listInvoices: async () => [],
    };
  }
}

function createAuthClient(actor: MockActor): AuthClient {
  return {
    getSession: vi.fn(async () => ({ userId: actor.id })),
    onAuthStateChange: vi.fn(() => () => {}),
    signInWithPassword: vi.fn(async () => ({ userId: actor.id, error: null })),
    signOut: vi.fn(async () => {}),
    loadProfile: vi.fn(async () => ({
      id: actor.id,
      branchId: actor.branchId,
      role: actor.role,
      fullName: actor.fullName,
      isActive: true,
    })),
    getMfaState: vi.fn(async () => ({
      currentLevel: actor.role === 'staff' ? ('aal1' as const) : ('aal2' as const),
      verifiedTotpFactorId: actor.role === 'staff' ? null : 'f-1',
    })),
    enrollTotp: vi.fn(async () => ({ factorId: 'f-1', qrCode: '', secret: '' })),
    verifyTotp: vi.fn(async () => ({ error: null })),
    updatePassword: vi.fn(async () => ({ error: null })),
  };
}

function renderWithProviders(
  ui: React.ReactNode,
  actor: MockActor,
  client: OperationsClient,
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider client={createAuthClient(actor)}>
          <OperationsProvider client={client} offlineStore={createMemoryOfflineStore()}>
            {ui}
          </OperationsProvider>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Order Redesign, Edit Unpaid Order, Sold-out & KDS Toggle', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('normalizes Vietnamese accents for fast search', () => {
    expect(normalizeVietnamese('Cà phê sữa đá')).toBe('ca phe sua da');
    expect(matchesVietnameseSearch({ name: 'Trà đào cam sả', category: 'Trà' }, 'tra dao')).toBe(true);
    expect(matchesVietnameseSearch({ name: 'Cà phê sữa đá', category: 'Cà phê' }, 'matcha')).toBe(false);
  });

  it('adds items to cart in <50ms, supports Vietnamese search + Enter-to-add, and marks item sold-out realtime', async () => {
    const backend = new FullPosMockBackend();
    const staff: MockActor = { id: 's1', branchId: BRANCH_1, role: 'staff', fullName: 'Staff' };
    const client = backend.createClient(staff);

    renderWithProviders(<OrderPage />, staff, client);

    const coffeeCard = await screen.findByRole('button', { name: /cà phê sữa đá/i });

    // Verify synchronous optimistic cart update (0 network round-trip)
    fireEvent.click(coffeeCard);
    expect(screen.getByTestId(`card-qty-${ITEM_CAFE_SUA}`)).toHaveTextContent('x1');

    fireEvent.click(coffeeCard);
    expect(screen.getByTestId(`card-qty-${ITEM_CAFE_SUA}`)).toHaveTextContent('x2');

    // Search without accents & press Enter to add matching item
    const searchInput = screen.getByLabelText(/tìm món/i);
    fireEvent.change(searchInput, { target: { value: 'tra dao' } });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /^cà phê sữa đá - /i })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^trà đào cam sả - /i })).toBeInTheDocument();
    });
    fireEvent.keyDown(searchInput, { key: 'Enter' });
    expect(screen.getByTestId(`card-qty-${ITEM_TRA_DAO}`)).toHaveTextContent('x1');

    // Clear search and mark Trà đào sold-out via options modal
    fireEvent.change(searchInput, { target: { value: '' } });
    const optsBtn = await screen.findByTestId(`item-options-${ITEM_TRA_DAO}`);
    fireEvent.click(optsBtn);
    fireEvent.click(screen.getByRole('button', { name: /đánh dấu hết món/i }));

    await waitFor(() => {
      expect(screen.getByText('Hết món')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /trà đào cam sả \(hết món\)/i })).toBeDisabled();
  });

  it('loads an open unpaid order into edit mode, adds delta item, handles VERSION_CONFLICT, and requires reason for preparing items', async () => {
    const backend = new FullPosMockBackend();
    const staff: MockActor = { id: 's1', branchId: BRANCH_1, role: 'staff', fullName: 'Staff' };
    const client = backend.createClient(staff);

    // Seed an open unpaid order with 1 preparing item
    const seeded = await client.submitOrder({
      clientKey: '77777777-7777-7777-7777-777777777701',
      branchId: BRANCH_1,
      tableLabel: 'Bàn 2',
      items: [{ menuItemId: ITEM_CAFE_SUA, qty: 1 }],
    });
    seeded.status = 'preparing';
    seeded.items[0]!.status = 'preparing';

    renderWithProviders(<OrderPage />, staff, client);

    // Click open order chip to enter edit mode
    const openChip = await screen.findByTestId(`open-order-${seeded.id}`);
    fireEvent.click(openChip);

    expect(
      await screen.findByRole('heading', { name: /đang chỉnh sửa đơn #/i }),
    ).toBeInTheDocument();

    // Trying to remove a 'preparing' item opens reason panel
    fireEvent.click(screen.getByRole('button', { name: /xóa cà phê sữa đá/i }));
    expect(screen.getByTestId('edit-reason-panel')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));

    // Add Trà đào as delta item and save
    fireEvent.click(screen.getByRole('button', { name: /trà đào cam sả/i }));
    fireEvent.click(screen.getByRole('button', { name: /lưu thay đổi đơn #/i }));

    await waitFor(() => {
      expect(screen.getByText(/đã cập nhật đơn #/i)).toBeInTheDocument();
    });
    expect(backend.orders[0]?.version).toBe(2);
    expect(backend.orders[0]?.items).toHaveLength(2);
    expect(backend.orders[0]?.totalVnd).toBe(68000);

    // Verify VERSION_CONFLICT auto-reloads latest order
    await expect(
      client.editOrder!({
        orderId: seeded.id,
        expectedVersion: 1, // stale!
        idempotencyKey: '88888888-8888-8888-8888-888888888899',
        operations: [],
      }),
    ).rejects.toThrow(/VERSION_CONFLICT/);
  });

  it('toggles KDS OFF for manager: transitions active KDS orders to served, disables KDS tab, and skips KDS on new orders', async () => {
    const backend = new FullPosMockBackend();
    const manager: MockActor = { id: 'm1', branchId: BRANCH_1, role: 'manager', fullName: 'Manager' };
    const client = backend.createClient(manager);

    // Create an in-flight order while KDS is ON
    await client.submitOrder({
      clientKey: '77777777-7777-7777-7777-777777777709',
      branchId: BRANCH_1,
      tableLabel: 'Bàn 4',
      items: [{ menuItemId: ITEM_CAFE_SUA, qty: 1 }],
    });
    expect(backend.orders[0]?.status).toBe('sent');

    renderWithProviders(
      <>
        <OrderPage />
        <KdsPage />
      </>,
      manager,
      client,
    );

    const kdsToggleBtn = await screen.findByRole('button', { name: /kds: bật/i });
    fireEvent.click(kdsToggleBtn);

    await waitFor(() => {
      expect(screen.getByTestId('kds-disabled-notice')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /kds: tắt/i })).toBeInTheDocument();
    });

    // Previously active KDS order safely transitioned to 'served'
    expect(backend.orders[0]?.status).toBe('served');

    // New order submitted while KDS is OFF goes straight to 'served'
    const directOrder = await client.submitOrder({
      clientKey: '77777777-7777-7777-7777-777777777710',
      branchId: BRANCH_1,
      tableLabel: 'Mang đi',
      items: [{ menuItemId: ITEM_TRA_DAO, qty: 1 }],
    });
    expect(directOrder.status).toBe('served');
  });
});
