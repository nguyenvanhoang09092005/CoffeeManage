import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FORBIDDEN_REALTIME_TABLES,
  getQueryKeysForTable,
  resolveDomainTables,
} from './query-keys';
import { RealtimeManager } from './realtime-manager';
import type {
  ChannelSubscribeStatus,
  RealtimeChannelLike,
  RealtimeClientLike,
  RealtimeConnectionStatus,
} from './realtime-types';

interface MockChannelRecord {
  name: string;
  handlers: Array<{
    table: string;
    event: string;
    filter?: string;
    cb: (payload: { eventType: string; new?: Record<string, unknown>; old?: Record<string, unknown> }) => void;
  }>;
  subscribeCb?: (status: ChannelSubscribeStatus) => void;
  channel: RealtimeChannelLike;
}

function createMockRealtimeClient() {
  const created: MockChannelRecord[] = [];
  const removed: RealtimeChannelLike[] = [];

  const client: RealtimeClientLike = {
    channel(name: string) {
      const rec: MockChannelRecord = {
        name,
        handlers: [],
        channel: null as unknown as RealtimeChannelLike,
      };
      const ch: RealtimeChannelLike = {
        on(_type, filter, cb) {
          rec.handlers.push({
            table: filter.table,
            event: filter.event,
            filter: filter.filter,
            cb,
          });
          return ch;
        },
        subscribe(cb) {
          rec.subscribeCb = cb;
          return ch;
        },
      };
      rec.channel = ch;
      created.push(rec);
      return ch;
    },
    removeChannel(ch) {
      removed.push(ch);
      return Promise.resolve('ok');
    },
  };

  return { client, created, removed };
}

describe('RealtimeManager', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('prevents duplicate subscriptions via reference counting and cleans up after grace period', () => {
    const { client, created, removed } = createMockRealtimeClient();
    const queryClient = new QueryClient();

    const manager = new RealtimeManager({
      client,
      queryClient,
      context: { userId: 'u-1', role: 'staff', branchId: 'b-1' },
      gracePeriodMs: 2_000,
      enableMultiTab: false,
    });

    const release1 = manager.acquire('ops', 'consumer-kds');
    const release2 = manager.acquire('ops', 'consumer-cashier');
    const release3 = manager.acquire('ops', 'consumer-kds'); // duplicate consumer id

    expect(created).toHaveLength(1);
    expect(created[0]?.name).toBe('rt:ops:b-1');
    expect(manager.getActiveChannelCount()).toBe(1);

    // Releasing one consumer must NOT close the shared channel
    release1();
    vi.advanceTimersByTime(5_000);
    expect(removed).toHaveLength(0);
    expect(manager.getActiveChannelCount()).toBe(1);

    // Releasing last consumer waits for grace period before teardown
    release2();
    release3();
    expect(removed).toHaveLength(0);

    vi.advanceTimersByTime(2_000);
    expect(removed).toHaveLength(1);
    expect(manager.getActiveChannelCount()).toBe(0);

    manager.disconnectAll();
  });

  it('batches rapid events with debounce and only invalidates targeted query keys', () => {
    const { client, created } = createMockRealtimeClient();
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const manager = new RealtimeManager({
      client,
      queryClient,
      context: { userId: 'u-1', role: 'staff', branchId: 'b-1' },
      enableMultiTab: false,
    });

    const listener = vi.fn();
    manager.acquire('ops', 'kds', listener);
    created[0]?.subscribeCb?.('SUBSCRIBED');

    const orderHandler = created[0]?.handlers.find((h) => h.table === 'orders');
    expect(orderHandler).toBeDefined();

    // Burst of 4 rapid order updates within 150ms debounce window
    orderHandler?.cb({ eventType: 'INSERT', new: { id: 'o-1' } });
    orderHandler?.cb({ eventType: 'UPDATE', new: { id: 'o-1' } });
    orderHandler?.cb({ eventType: 'UPDATE', new: { id: 'o-2' } });
    orderHandler?.cb({ eventType: 'UPDATE', new: { id: 'o-3' } });

    expect(invalidateSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(160);

    // Only kds-orders and cashier-orders invalidated once (not cash-shifts or order-menu)
    expect(listener).toHaveBeenCalledTimes(1);
    const calledKeys = invalidateSpy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
    expect(calledKeys).toEqual([
      JSON.stringify(['kds-orders', 'b-1']),
      JSON.stringify(['cashier-orders', 'b-1']),
    ]);

    manager.disconnectAll();
  });

  it('suppresses redundant self-mutation invalidation within 300ms', () => {
    const { client, created } = createMockRealtimeClient();
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const manager = new RealtimeManager({
      client,
      queryClient,
      context: { userId: 'u-1', role: 'staff', branchId: 'b-1' },
      enableMultiTab: false,
    });

    manager.acquire('ops', 'cashier');
    created[0]?.subscribeCb?.('SUBSCRIBED');

    manager.markLocalMutation(['cash-shifts', 'b-1']);
    const shiftHandler = created[0]?.handlers.find((h) => h.table === 'cash_shifts');
    shiftHandler?.cb({ eventType: 'UPDATE', new: { id: 'cs-1' } });

    vi.advanceTimersByTime(200);
    expect(invalidateSpy).not.toHaveBeenCalled();

    manager.disconnectAll();
  });

  it('handles reconnect with backoff, runs catch-up reconciliation, and caps retries (no infinite loop)', () => {
    const { client, created } = createMockRealtimeClient();
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const statuses: RealtimeConnectionStatus[] = [];

    const manager = new RealtimeManager({
      client,
      queryClient,
      context: { userId: 'u-1', role: 'staff', branchId: 'b-1' },
      maxReconnectAttempts: 2,
      enableMultiTab: false,
    });

    manager.onStatusChange((s) => statuses.push(s));
    manager.acquire('ops', 'kds');
    expect(manager.getStatus()).toBe('connecting');

    created[0]?.subscribeCb?.('SUBSCRIBED');
    expect(manager.getStatus()).toBe('connected');

    // Drop channel -> reconnecting
    created[0]?.subscribeCb?.('CHANNEL_ERROR');
    expect(manager.getStatus()).toBe('reconnecting');

    // Advance timer for retry 1 -> SUBSCRIBED triggers catch-up reconciliation
    vi.advanceTimersByTime(5_000);
    expect(created).toHaveLength(2);
    created[1]?.subscribeCb?.('SUBSCRIBED');
    expect(manager.getStatus()).toBe('connected');
    expect(invalidateSpy).toHaveBeenCalled();

    // Simulate persistent failure exceeding maxReconnectAttempts = 2
    created[1]?.subscribeCb?.('TIMED_OUT');
    vi.advanceTimersByTime(5_000);
    created[2]?.subscribeCb?.('TIMED_OUT');
    vi.advanceTimersByTime(10_000);
    created[3]?.subscribeCb?.('TIMED_OUT');

    expect(manager.getStatus()).toBe('disconnected');
    const countAfterCap = created.length;
    vi.advanceTimersByTime(60_000);
    // No infinite reconnect loop
    expect(created.length).toBe(countAfterCap);

    manager.disconnectAll();
  });

  it('enforces role permissions and never subscribes to forbidden sensitive tables', () => {
    const { client, created } = createMockRealtimeClient();
    const queryClient = new QueryClient();

    // Staff requesting 'admin' domain -> 0 channels created
    const staffManager = new RealtimeManager({
      client,
      queryClient,
      context: { userId: 'u-staff', role: 'staff', branchId: 'b-1' },
      enableMultiTab: false,
    });
    staffManager.acquire('admin', 'sneaky-consumer');
    expect(created).toHaveLength(0);
    staffManager.disconnectAll();

    // Verify across all roles & domains that forbidden tables are never subscribed
    const roles = ['staff', 'manager', 'admin'] as const;
    const domains = ['self', 'ops', 'workforce', 'admin'] as const;
    for (const role of roles) {
      for (const domain of domains) {
        const specs = resolveDomainTables(domain, {
          userId: 'u-1',
          role,
          branchId: 'b-1',
        });
        for (const spec of specs) {
          expect(FORBIDDEN_REALTIME_TABLES.has(spec.table)).toBe(false);
        }
        if (role === 'staff' && domain === 'admin') {
          expect(specs).toHaveLength(0);
        }
        if (role === 'manager' && domain === 'admin') {
          // Manager must always have branch_id filter on branch-scoped tables
          const payrollSpec = specs.find((s) => s.table === 'payroll_periods');
          expect(payrollSpec?.filter).toBe('branch_id=eq.b-1');
        }
      }
    }

    expect(getQueryKeysForTable('payslips', 'b-1')).toEqual([]);
  });

  it('cleans up all channels and resets status on disconnectAll', () => {
    const { client, created, removed } = createMockRealtimeClient();
    const queryClient = new QueryClient();

    const manager = new RealtimeManager({
      client,
      queryClient,
      context: { userId: 'u-1', role: 'admin', branchId: 'b-1' },
      enableMultiTab: false,
    });

    manager.acquire('self', 'p1');
    manager.acquire('ops', 'p2');
    manager.acquire('admin', 'p3');
    expect(created).toHaveLength(3);

    manager.disconnectAll();
    expect(removed).toHaveLength(3);
    expect(manager.getActiveChannelCount()).toBe(0);
    expect(manager.getStatus()).toBe('disconnected');
  });
});
