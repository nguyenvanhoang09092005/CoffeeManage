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
  systemHandlers: Array<(payload: { status?: string; extension?: string; message?: string }) => void>;
  subscribeCb?: (status: ChannelSubscribeStatus) => void;
  channel: RealtimeChannelLike;
}

function createMockRealtimeClient(opts?: { syncCloseOnRemove?: boolean }) {
  const created: MockChannelRecord[] = [];
  const removed: RealtimeChannelLike[] = [];

  const client: RealtimeClientLike = {
    channel(name: string) {
      const rec: MockChannelRecord = {
        name,
        handlers: [],
        systemHandlers: [],
        channel: null as unknown as RealtimeChannelLike,
      };
      const ch: RealtimeChannelLike = {
        on(type: string, filter: unknown, cb: unknown) {
          if (type === 'system') {
            rec.systemHandlers.push(
              cb as (payload: { status?: string; extension?: string; message?: string }) => void,
            );
          } else {
            const pgFilter = filter as { table: string; event: string; filter?: string };
            rec.handlers.push({
              table: pgFilter.table,
              event: pgFilter.event,
              filter: pgFilter.filter,
              cb: cb as (payload: { eventType: string; new?: Record<string, unknown>; old?: Record<string, unknown> }) => void,
            });
          }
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
      if (opts?.syncCloseOnRemove) {
        const rec = created.find((r) => r.channel === ch);
        rec?.subscribeCb?.('CLOSED');
      }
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

    // Burst coalesced within the 400ms debounce window
    orderHandler?.cb({ eventType: 'INSERT', new: { id: 'o-1' } });
    orderHandler?.cb({ eventType: 'UPDATE', new: { id: 'o-1' } });
    orderHandler?.cb({ eventType: 'UPDATE', new: { id: 'o-2', status: 'paid' } });
    orderHandler?.cb({ eventType: 'UPDATE', new: { id: 'o-3' } });
    created[0]?.handlers.find(h => h.table === 'stock_shortages')?.cb({ eventType: 'INSERT', new: { id: 'ss-1' } });

    expect(invalidateSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(410);

    // Orders also invalidate related payments and invoices, once per key.
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0]?.[0]).toHaveLength(2);
    expect(listener.mock.calls[0]?.[0]?.[0]?.affectsReports).toBe(true);
    const calledKeys = invalidateSpy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
    expect(calledKeys).toEqual([
      JSON.stringify(['kds-orders', 'b-1']),
      JSON.stringify(['cashier-orders', 'b-1']),
      JSON.stringify(['cashier-payments', 'b-1']),
      JSON.stringify(['cashier-invoices', 'b-1']),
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
          expect(specs.map(s => s.table)).toEqual(['report_refresh_log']);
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
    expect(created).toHaveLength(2);

    manager.disconnectAll();
    expect(removed).toHaveLength(2);
    expect(manager.getActiveChannelCount()).toBe(0);
    expect(manager.getStatus()).toBe('disconnected');
  });

  it('Bug 1: isolates failing table on system error without breaking valid tables and never lies about connected status', () => {
    const { client, created, removed } = createMockRealtimeClient({ syncCloseOnRemove: true });
    const queryClient = new QueryClient();

    const manager = new RealtimeManager({
      client,
      queryClient,
      context: { userId: 'u-1', role: 'staff', branchId: 'b-1' },
      enableMultiTab: false,
    });

    manager.acquire('ops', 'kds');
    expect(created).toHaveLength(1);
    expect(created[0]?.handlers.some((h) => h.table === 'stock_shortages')).toBe(true);
    expect(created[0]?.handlers.some((h) => h.table === 'orders')).toBe(true);

    // Server sends SUBSCRIBED then system error for stock_shortages
    created[0]?.subscribeCb?.('SUBSCRIBED');
    expect(manager.getStatus()).toBe('connected');

    created[0]?.systemHandlers.forEach((fn) =>
      fn({
        status: 'error',
        extension: 'postgres_changes',
        message: 'Unable to subscribe to changes: [event: *, schema: public, table: stock_shortages]',
      }),
    );

    // Broken channel removed, new channel opened WITHOUT stock_shortages but WITH orders
    expect(removed).toHaveLength(1);
    expect(created).toHaveLength(2);
    expect(created[1]?.handlers.some((h) => h.table === 'stock_shortages')).toBe(false);
    expect(created[1]?.handlers.some((h) => h.table === 'orders')).toBe(true);
    expect(manager.getStatus()).not.toBe('connected');

    created[1]?.subscribeCb?.('SUBSCRIBED');
    expect(manager.getStatus()).toBe('connected');

    // Generic system error without table name must NOT stay connected
    created[1]?.systemHandlers.forEach((fn) =>
      fn({ status: 'error', extension: 'postgres_changes', message: 'internal error' }),
    );
    expect(manager.getStatus()).toBe('reconnecting');

    manager.disconnectAll();
  });

  it('Bug 2: closes channels on offline, recreates on online, and runs targeted catch-up resync without duplicate reconnects', () => {
    const { client, created, removed } = createMockRealtimeClient({ syncCloseOnRemove: true });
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
    expect(manager.getStatus()).toBe('connected');
    expect(manager.getActiveChannelCount()).toBe(1);

    // Simulate network drop -> must close channel & transition to disconnected
    window.dispatchEvent(new Event('offline'));
    expect(manager.getStatus()).toBe('disconnected');
    expect(manager.getActiveChannelCount()).toBe(0);
    expect(removed).toHaveLength(1);

    // Duplicate offline event is a no-op
    window.dispatchEvent(new Event('offline'));
    expect(removed).toHaveLength(1);

    // Simulate network recovery -> recreates channel
    window.dispatchEvent(new Event('online'));
    expect(created).toHaveLength(2);
    expect(manager.getStatus()).toBe('reconnecting');

    // Duplicate online event must NOT create a duplicate channel
    window.dispatchEvent(new Event('online'));
    expect(created).toHaveLength(2);

    // When re-subscribed, runs targeted catch-up invalidation (never full cache) + notifies listener
    invalidateSpy.mockClear();
    created[1]?.subscribeCb?.('SUBSCRIBED');
    expect(manager.getStatus()).toBe('connected');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(invalidateSpy).toHaveBeenCalled();
    // Ensure every invalidation has a specific queryKey (no full-cache invalidateQueries())
    for (const call of invalidateSpy.mock.calls) {
      expect(call[0]?.queryKey).toBeDefined();
      expect(call[0]?.refetchType).toBe('active');
    }

    manager.disconnectAll();
  });

  it('Bug 3: synchronous CLOSED inside removeChannel does not cause Maximum call stack size exceeded', () => {
    const { client, created, removed } = createMockRealtimeClient({ syncCloseOnRemove: true });
    const queryClient = new QueryClient();

    const manager = new RealtimeManager({
      client,
      queryClient,
      context: { userId: 'u-1', role: 'staff', branchId: 'b-1' },
      gracePeriodMs: 0,
      enableMultiTab: false,
    });

    // Rapid acquire/release cycles simulating 21 SPA navigations
    for (let i = 0; i < 25; i += 1) {
      const release = manager.acquire('ops', `nav-${i}`);
      created[created.length - 1]?.subscribeCb?.('SUBSCRIBED');
      release();
    }

    expect(removed.length).toBe(25);
    expect(manager.getActiveChannelCount()).toBe(0);

    // Also verify CHANNEL_ERROR with sync CLOSED inside removeChannel does not recurse
    manager.acquire('ops', 'err-test');
    const last = created[created.length - 1];
    expect(() => last?.subscribeCb?.('CHANNEL_ERROR')).not.toThrow();

    manager.disconnectAll();
  });
});
