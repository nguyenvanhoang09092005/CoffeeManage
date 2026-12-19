import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/auth-context';
import type { AppRole, AuthClient } from '../../auth/types';
import KdsPage from '../../pages/KdsPage';
import OrderPage from '../../pages/OrderPage';
import { createMemoryOfflineStore } from './offline-store';
import { OperationsProvider } from './operations-context';
import type {
  CashShiftRecord,
  InvoiceRecord,
  MenuCategory,
  MenuItem,
  OperationsClient,
  OrderRealtimeEvent,
  OrderRecord,
  OrderStatus,
  PaymentRecord,
} from './types';

const BRANCH_1 = '11111111-1111-1111-1111-111111111111';
const BRANCH_2 = '22222222-2222-2222-2222-222222222222';
const CAT_COFFEE = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1';
const ITEM_LATTE = '33333333-3333-3333-3333-333333333331';

interface MockActor {
  id: string;
  branchId: string;
  role: AppRole;
  fullName: string;
}

class InMemoryRealtimeBackend {
  categories: MenuCategory[] = [
    { id: CAT_COFFEE, branchId: BRANCH_1, name: 'Cà phê', sortOrder: 1, isActive: true },
  ];
  // Authoritative server menu prices
  menuItems: MenuItem[] = [
    {
      id: ITEM_LATTE,
      branchId: BRANCH_1,
      categoryId: CAT_COFFEE,
      category: 'Cà phê',
      name: 'Cà phê sữa',
      priceVnd: 29000,
      imageUrl: null,
      isActive: true,
    },
  ];
  orders: OrderRecord[] = [];
  payments: PaymentRecord[] = [];
  shifts: CashShiftRecord[] = [];
  invoices: InvoiceRecord[] = [];
  private listeners = new Map<string, Set<(event: OrderRealtimeEvent) => void>>();
  private seq = 1;

  private emit(branchId: string, event: OrderRealtimeEvent) {
    const subs = this.listeners.get(branchId);
    if (!subs) return;
    for (const cb of subs) {
      cb(event);
    }
  }

  createClientFor(actor: MockActor, overrides?: Partial<OperationsClient>): OperationsClient {
    const base: OperationsClient = {
      listMenuCategories: async (branchId) => {
        if (actor.role !== 'admin' && branchId !== actor.branchId) return [];
        return this.categories.filter((c) => c.branchId === branchId);
      },
      createMenuCategory: async (input) => {
        if (actor.role === 'staff') throw new Error('forbidden');
        const created: MenuCategory = {
          id: `cat-${this.seq++}`,
          branchId: input.branchId,
          name: input.name,
          sortOrder: input.sortOrder ?? 0,
          isActive: true,
        };
        this.categories.push(created);
        return created;
      },
      updateMenuCategory: async (id, patch) => {
        const found = this.categories.find((c) => c.id === id);
        if (!found) throw new Error('not found');
        Object.assign(found, patch);
        return found;
      },
      listMenuItems: async (branchId, includeInactive = false) => {
        if (actor.role !== 'admin' && branchId !== actor.branchId) return [];
        return this.menuItems.filter(
          (m) => m.branchId === branchId && (includeInactive || m.isActive),
        );
      },
      createMenuItem: async (input) => {
        if (actor.role === 'staff') throw new Error('forbidden');
        const created: MenuItem = {
          id: `item-${this.seq++}`,
          branchId: input.branchId,
          categoryId: input.categoryId,
          category: input.category,
          name: input.name,
          priceVnd: Math.trunc(input.priceVnd),
          imageUrl: input.imageUrl ?? null,
          isActive: input.isActive ?? true,
        };
        this.menuItems.push(created);
        return created;
      },
      updateMenuItem: async (id, patch) => {
        const found = this.menuItems.find((m) => m.id === id);
        if (!found) throw new Error('not found');
        Object.assign(found, patch);
        return found;
      },
      uploadMenuImage: async () =>
        'https://res.cloudinary.com/demo-cafe/image/upload/v1/cafe-erp/menu/b1/item.webp',
      submitOrder: async (input) => {
        if (input.branchId !== actor.branchId) {
          throw new Error('not allowed');
        }
        const existing = this.orders.find((o) => o.clientKey === input.clientKey);
        if (existing) {
          if (existing.branchId !== actor.branchId) throw new Error('not allowed');
          return existing;
        }

        const orderId = `order-${String(this.seq++).padStart(4, '0')}`;
        const items = input.items.map((item, idx) => {
          const serverMenu = this.menuItems.find(
            (m) => m.id === item.menuItemId && m.branchId === actor.branchId && m.isActive,
          );
          if (!serverMenu) throw new Error('menu item invalid for this order');
          return {
            id: `${orderId}-item-${idx + 1}`,
            orderId,
            menuItemId: serverMenu.id,
            menuItemName: serverMenu.name,
            qty: item.qty,
            // Server-authoritative price (ignores any client price)
            unitPriceVnd: serverMenu.priceVnd,
            note: item.note ?? null,
          };
        });
        const totalVnd = items.reduce((s, i) => s + i.qty * i.unitPriceVnd, 0);
        const now = new Date().toISOString();
        const created: OrderRecord = {
          id: orderId,
          clientKey: input.clientKey,
          branchId: actor.branchId,
          tableLabel: input.tableLabel,
          status: 'sent',
          createdBy: actor.id,
          totalVnd,
          voidReason: null,
          voidedBy: null,
          voidedAt: null,
          createdAt: now,
          updatedAt: now,
          items,
        };
        this.orders.unshift(created);
        this.emit(actor.branchId, { eventType: 'INSERT', order: created });
        return created;
      },
      listOrders: async (branchId, statuses) => {
        if (actor.role !== 'admin' && branchId !== actor.branchId) return [];
        return this.orders.filter(
          (o) =>
            o.branchId === branchId && (!statuses || statuses.includes(o.status)),
        );
      },
      advanceOrder: async (orderId, to: OrderStatus, reason?: string) => {
        const order = this.orders.find((o) => o.id === orderId);
        if (!order || order.branchId !== actor.branchId) {
          throw new Error('not allowed');
        }
        if (to === 'void') {
          if (actor.role === 'staff') throw new Error('manager required');
          if (!reason || reason.trim().length < 3) throw new Error('void reason required');
        }
        order.status = to;
        order.updatedAt = new Date().toISOString();
        if (to === 'void') {
          order.voidReason = reason?.trim() ?? null;
          order.voidedBy = actor.id;
          order.voidedAt = order.updatedAt;
        }
        this.emit(order.branchId, { eventType: 'UPDATE', order: { ...order } });
        return { ...order };
      },
      subscribeBranchOrders: (branchId, onChange) => {
        if (actor.role !== 'admin' && branchId !== actor.branchId) {
          return () => {};
        }
        let set = this.listeners.get(branchId);
        if (!set) {
          set = new Set();
          this.listeners.set(branchId, set);
        }
        set.add(onChange);
        return () => {
          set?.delete(onChange);
        };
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
    return { ...base, ...overrides };
  }
}

function createAuthClientFor(actor: MockActor): AuthClient {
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
    enrollTotp: vi.fn(async () => ({
      factorId: 'f-1',
      qrCode: 'data:image/svg+xml;utf-8,<svg></svg>',
      secret: 'SECRET',
    })),
    verifyTotp: vi.fn(async () => ({ error: null })),
    updatePassword: vi.fn(async () => ({ error: null })),
  };
}

function renderClientView(
  ui: React.ReactNode,
  actor: MockActor,
  operationsClient: OperationsClient,
  offlineStore = createMemoryOfflineStore(),
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider client={createAuthClientFor(actor)}>
          <OperationsProvider client={operationsClient} offlineStore={offlineStore}>
            {ui}
          </OperationsProvider>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('P3 2-client Order -> KDS realtime, idempotency, offline queue, price integrity & branch isolation', () => {
  const originalOnline = Object.getOwnPropertyDescriptor(window.navigator, 'onLine');

  afterEach(() => {
    if (originalOnline) {
      Object.defineProperty(window.navigator, 'onLine', originalOnline);
    } else {
      Object.defineProperty(window.navigator, 'onLine', {
        configurable: true,
        get: () => true,
      });
    }
  });

  function setNavigatorOnline(value: boolean) {
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      get: () => value,
    });
  }

  it('delivers order from Order client to KDS client in < 1 second and advances statuses via advance_order', async () => {
    const backend = new InMemoryRealtimeBackend();
    const orderStaff: MockActor = {
      id: 'staff-order-1',
      branchId: BRANCH_1,
      role: 'staff',
      fullName: 'Nhân viên Order',
    };
    const kdsBarista: MockActor = {
      id: 'staff-kds-1',
      branchId: BRANCH_1,
      role: 'staff',
      fullName: 'Nhân viên Pha chế',
    };

    const orderClient = backend.createClientFor(orderStaff);
    const kdsClient = backend.createClientFor(kdsBarista);

    // Mount two independent clients (Client 1 = Order, Client 2 = KDS)
    renderClientView(<OrderPage />, orderStaff, orderClient);
    renderClientView(<KdsPage />, kdsBarista, kdsClient);

    // Wait for menu on Client 1 and empty KDS on Client 2
    const coffeeBtn = await screen.findByRole('button', { name: /cà phê sữa/i });
    expect(await screen.findByText(/chưa có đơn cần pha chế/i)).toBeInTheDocument();

    // Staff picks item, then ≤2 taps: select "Bàn 3" (1 tap) -> "Gửi đơn" (2nd tap)
    fireEvent.click(coffeeBtn);
    fireEvent.click(screen.getByRole('button', { name: 'Bàn 3' }));

    const startedAt = performance.now();
    fireEvent.click(screen.getByRole('button', { name: /gửi đơn \(bàn 3\)/i }));

    // Client 2 (KDS) receives the new order in < 1000ms with chime badge
    await waitFor(() => {
      expect(screen.getByText(/bàn 3 · #order/i)).toBeInTheDocument();
      expect(screen.getByTestId('kds-chime-indicator')).toHaveTextContent(/đơn mới \(1\)/i);
    });
    const elapsedMs = performance.now() - startedAt;
    expect(elapsedMs).toBeLessThan(1000);

    // KDS advances sent -> preparing -> ready -> served via advance_order
    fireEvent.click(screen.getByRole('button', { name: /bắt đầu pha/i }));
    expect(await screen.findByRole('button', { name: /sẵn sàng/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /sẵn sàng/i }));
    expect(await screen.findByRole('button', { name: /đã phục vụ/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /đã phục vụ/i }));
    await waitFor(() => {
      expect(screen.getByText(/chưa có đơn cần pha chế/i)).toBeInTheDocument();
    });
    expect(backend.orders[0]?.status).toBe('served');
  });

  it('prevents duplicate orders when submitting the same client_key twice', async () => {
    const backend = new InMemoryRealtimeBackend();
    const staff: MockActor = {
      id: 'staff-1',
      branchId: BRANCH_1,
      role: 'staff',
      fullName: 'Staff 1',
    };
    const client = backend.createClientFor(staff);
    const sameKey = '77777777-7777-7777-7777-777777777711';

    const first = await client.submitOrder({
      clientKey: sameKey,
      branchId: BRANCH_1,
      tableLabel: 'Bàn 1',
      items: [{ menuItemId: ITEM_LATTE, qty: 2 }],
    });
    const second = await client.submitOrder({
      clientKey: sameKey,
      branchId: BRANCH_1,
      tableLabel: 'Bàn 1',
      items: [{ menuItemId: ITEM_LATTE, qty: 2 }],
    });

    expect(second.id).toBe(first.id);
    expect(backend.orders).toHaveLength(1);
  });

  it('queues order in offline store ("Chưa gửi") when network drops and syncs automatically on reconnect', async () => {
    const backend = new InMemoryRealtimeBackend();
    const staff: MockActor = {
      id: 'staff-offline',
      branchId: BRANCH_1,
      role: 'staff',
      fullName: 'Staff Offline',
    };
    const offlineStore = createMemoryOfflineStore();
    const client = backend.createClientFor(staff);

    setNavigatorOnline(true);
    renderClientView(<OrderPage />, staff, client, offlineStore);
    const coffeeBtn = await screen.findByRole('button', { name: /cà phê sữa/i });

    // Disconnect network
    setNavigatorOnline(false);
    fireEvent(window, new Event('offline'));

    fireEvent.click(coffeeBtn);
    fireEvent.click(screen.getByRole('button', { name: 'Bàn 5' }));
    fireEvent.click(screen.getByRole('button', { name: /gửi đơn \(bàn 5\)/i }));

    // Order is queued locally with "Chưa gửi" status and not yet sent to backend
    expect(await screen.findByText(/đơn chờ đồng bộ \(1\)/i)).toBeInTheDocument();
    expect(screen.getAllByText('Chưa gửi').length).toBeGreaterThan(0);
    expect(backend.orders).toHaveLength(0);

    // Reconnect network -> auto-sync flushes queue to backend
    setNavigatorOnline(true);
    fireEvent(window, new Event('online'));

    await waitFor(() => {
      expect(backend.orders).toHaveLength(1);
      expect(backend.orders[0]?.tableLabel).toBe('Bàn 5');
      expect(screen.queryByText(/đơn chờ đồng bộ/i)).not.toBeInTheDocument();
    });
  });

  it('ignores client-side price tampering and computes server-authoritative total', async () => {
    const backend = new InMemoryRealtimeBackend();
    const staff: MockActor = {
      id: 'staff-tamper',
      branchId: BRANCH_1,
      role: 'staff',
      fullName: 'Staff Tamper',
    };

    // Simulate DevTools / client state returning tampered price = 1 VND
    const tamperedClient = backend.createClientFor(staff, {
      async listMenuItems() {
        return [
          {
            id: ITEM_LATTE,
            branchId: BRANCH_1,
            categoryId: CAT_COFFEE,
            category: 'Cà phê',
            name: 'Cà phê sữa',
            priceVnd: 1, // tampered on client!
            imageUrl: null,
            isActive: true,
          },
        ];
      },
    });

    renderClientView(<OrderPage />, staff, tamperedClient);
    const coffeeBtn = await screen.findByRole('button', { name: /cà phê sữa/i });
    fireEvent.click(coffeeBtn);
    fireEvent.click(coffeeBtn); // qty = 2
    fireEvent.click(screen.getByRole('button', { name: /gửi đơn/i }));

    await waitFor(() => {
      expect(backend.orders).toHaveLength(1);
    });
    // Server computed 2 * 29,000 = 58,000 VND (NOT 2 * 1 = 2 VND)
    expect(backend.orders[0]?.totalVnd).toBe(58000);
    expect(backend.orders[0]?.items[0]?.unitPriceVnd).toBe(29000);
  });

  it('blocks cross-branch staff from seeing or advancing another branch orders', async () => {
    const backend = new InMemoryRealtimeBackend();
    const staffCn1: MockActor = {
      id: 'staff-cn1',
      branchId: BRANCH_1,
      role: 'staff',
      fullName: 'Staff CN1',
    };
    const staffCn2: MockActor = {
      id: 'staff-cn2',
      branchId: BRANCH_2,
      role: 'staff',
      fullName: 'Staff CN2',
    };

    const cn1Client = backend.createClientFor(staffCn1);
    const cn2Client = backend.createClientFor(staffCn2);

    const cn1Order = await cn1Client.submitOrder({
      clientKey: '77777777-7777-7777-7777-777777777722',
      branchId: BRANCH_1,
      tableLabel: 'Bàn 8',
      items: [{ menuItemId: ITEM_LATTE, qty: 1 }],
    });

    renderClientView(<KdsPage />, staffCn2, cn2Client);
    expect(await screen.findByText(/chưa có đơn cần pha chế/i)).toBeInTheDocument();
    expect(screen.queryByText(/bàn 8/i)).not.toBeInTheDocument();

    await expect(cn2Client.advanceOrder(cn1Order.id, 'preparing')).rejects.toThrow(/not allowed/i);
  });
});
