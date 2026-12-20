import { describe, expect, it } from 'vitest';
import { mergeOrdersByUpdatedAt } from './order-merge';
import type { OrderRecord } from './types';

const order = (status: OrderRecord['status'], updatedAt: string): OrderRecord => ({
  id: 'o-1',
  clientKey: 'c-1',
  branchId: 'b-1',
  tableLabel: 'Bàn 1',
  status,
  createdBy: 'u-1',
  totalVnd: 35_000,
  voidReason: null,
  voidedBy: null,
  voidedAt: null,
  createdAt: '2026-12-20T10:00:00Z',
  updatedAt,
  items: [],
});

describe('order refetch merge', () => {
  it('keeps the newest row when responses arrive in reverse order', () => {
    const newest = order('ready', '2026-12-20T10:00:05Z');
    const stale = order('preparing', '2026-12-20T10:00:02Z');
    expect(mergeOrdersByUpdatedAt([newest], [stale])[0]?.status).toBe('ready');
    expect(mergeOrdersByUpdatedAt([], [stale, newest])[0]?.status).toBe('ready');
  });
});
