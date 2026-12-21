import { describe, expect, it } from 'vitest';
import { computeTableStatuses, formatSeatedDuration } from './table-status';
import type { CafeTable } from './types';

const table: CafeTable = {
  id: 'table-id-1', branchId: 'branch-1', zoneId: 'zone-1', name: 'VIP 1', seats: 4,
  shape: 'round', width: 100, height: 100, posX: 20, posY: 20, rotation: 0,
  color: null, badgeLabel: null, isLocked: false, sortOrder: 0, version: 1,
};

describe('floorplan table status', () => {
  it('matches linked orders by table id after the table name changes', () => {
    const statuses = computeTableStatuses([table], [{
      id: 'order-1', clientKey: null, branchId: 'branch-1', tableId: table.id, tableLabel: 'Old name',
      status: 'served', version: 1, createdBy: 'staff-1', totalVnd: 85000, voidReason: null,
      voidedBy: null, voidedAt: null, createdAt: '2026-12-21T02:00:00.000Z',
      updatedAt: '2026-12-21T02:05:00.000Z', items: [],
    }]);

    expect(statuses.get(table.id)).toMatchObject({ status: 'awaiting_payment', totalVnd: 85000, orderId: 'order-1' });
  });

  it('applies a single table delta over the initial order snapshot', () => {
    const statuses = computeTableStatuses([table], [], {
      [table.id]: {
        order: {
          orderId: 'order-2', status: 'preparing', totalVnd: 120000,
          createdAt: '2026-12-21T02:00:00.000Z', updatedAt: '2026-12-21T02:03:00.000Z',
        },
      },
    });
    expect(statuses.get(table.id)).toMatchObject({ status: 'occupied', totalVnd: 120000, orderId: 'order-2' });
  });

  it('keeps a temporary lock ahead of occupied state and formats sitting time', () => {
    const statuses = computeTableStatuses([{ ...table, isLocked: true }], []);
    expect(statuses.get(table.id)?.status).toBe('locked');
    expect(formatSeatedDuration('2026-12-21T01:00:00.000Z', Date.parse('2026-12-21T02:27:00.000Z'))).toBe('1h27');
  });
});
