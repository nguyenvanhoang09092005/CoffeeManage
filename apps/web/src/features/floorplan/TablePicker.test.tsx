import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TablePicker } from './TablePicker';
import type { CafeTable, FloorplanSnapshot } from './types';

const table: CafeTable = {
  id: 'table-1', branchId: 'branch-1', zoneId: 'zone-1', name: 'Bàn 1', seats: 4,
  shape: 'square', width: 100, height: 90, posX: 40, posY: 40, rotation: 0,
  color: null, badgeLabel: null, isLocked: false, sortOrder: 1, version: 1,
};

const snapshot: FloorplanSnapshot = {
  branchId: 'branch-1', etag: 'fp-test',
  zones: [
    { id: 'zone-1', branchId: 'branch-1', name: 'Tầng 1', sortOrder: 0, canvasWidth: 800, canvasHeight: 500, gridSize: 20, version: 1 },
    { id: 'zone-2', branchId: 'branch-1', name: 'Sân vườn', sortOrder: 1, canvasWidth: 800, canvasHeight: 500, gridSize: 20, version: 1 },
  ],
  tables: [table, { ...table, id: 'table-2', zoneId: 'zone-2', name: 'Sân 1' }],
  decor: [],
};

describe('TablePicker', () => {
  it('selects a table from the read-only floor map and switches zones', () => {
    const onSelect = vi.fn();
    render(<TablePicker snapshot={snapshot} statusByTableId={new Map()} selectedTableId={null} onSelect={onSelect} />);

    fireEvent.click(screen.getByRole('button', { name: 'Bàn 1, Trống' }));
    expect(onSelect).toHaveBeenCalledWith(table);

    fireEvent.click(screen.getByRole('tab', { name: 'Sân vườn' }));
    expect(screen.getByRole('button', { name: 'Sân 1, Trống' })).toBeInTheDocument();
  });

  it('offers a list mode with the same table status and totals', () => {
    render(
      <TablePicker
        snapshot={snapshot}
        statusByTableId={new Map([['table-1', { status: 'awaiting_payment', orderId: 'order-1', totalVnd: 85_000, since: '2026-12-21T01:00:00Z' }]])}
        selectedTableId="table-1"
        onSelect={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Danh sách' }));
    expect(screen.getByRole('button', { name: 'Bàn 1, Chờ thanh toán' })).toBeInTheDocument();
    expect(screen.getByText(/85\.000/)).toBeInTheDocument();
  });
});
