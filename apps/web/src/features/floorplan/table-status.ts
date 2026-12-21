import type { OrderRecord, OrderStatus } from '../operations/types';
import type { CafeTable, FloorplanSnapshot, TableStatus, TableStatusInfo } from './types';

export const TAKEAWAY_LABEL = 'Mang đi';

export function tableKey(label: string | null | undefined): string {
  return (label ?? '').trim().toLowerCase();
}

/** Unified status palette shared by Order, Cashier and the admin live view. */
export const TABLE_STATUS_META: Record<
  TableStatus,
  { label: string; className: string; dotClassName: string }
> = {
  free: {
    label: 'Trống',
    className: 'border-emerald-500/60 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100',
    dotClassName: 'bg-emerald-500',
  },
  occupied: {
    label: 'Có khách',
    className: 'border-amber-500 bg-amber-100 text-amber-950 dark:bg-amber-900/50 dark:text-amber-50',
    dotClassName: 'bg-amber-500',
  },
  awaiting_payment: {
    label: 'Chờ thanh toán',
    className: 'border-sky-600 bg-sky-100 text-sky-950 dark:bg-sky-900/50 dark:text-sky-50',
    dotClassName: 'bg-sky-600',
  },
  locked: {
    label: 'Tạm khóa',
    className: 'border-dashed border-stone-400 bg-stone-200 text-stone-500 dark:bg-stone-800 dark:text-stone-400',
    dotClassName: 'bg-stone-400',
  },
};

const OCCUPIED: ReadonlySet<OrderStatus> = new Set(['open', 'sent', 'preparing', 'ready']);

export function orderStatusToTableStatus(status: OrderStatus): TableStatus {
  if (status === 'served') return 'awaiting_payment';
  if (OCCUPIED.has(status)) return 'occupied';
  return 'free';
}

export interface TableStatusDelta {
  orderId: string;
  status: OrderStatus;
  totalVnd: number;
  createdAt: string;
  updatedAt: string;
}

const FREE: TableStatusInfo = { status: 'free', orderId: null, totalVnd: 0, since: null };
const LOCKED: TableStatusInfo = { status: 'locked', orderId: null, totalVnd: 0, since: null };

/**
 * Derive per-table status from unpaid orders plus realtime deltas (newer `updatedAt` wins).
 * Several unpaid orders on one table are summed; the oldest start time is shown.
 */
export function computeTableStatuses(
  tables: CafeTable[],
  orders: OrderRecord[],
  deltas: Record<string, Record<string, TableStatusDelta>> = {},
): Map<string, TableStatusInfo> {
  const byKey = new Map<string, Map<string, TableStatusDelta>>();
  for (const o of orders) {
    const key = o.tableId || tableKey(o.tableLabel);
    if (!key) continue;
    let m = byKey.get(key);
    if (!m) byKey.set(key, (m = new Map()));
    m.set(o.id, {
      orderId: o.id,
      status: o.status,
      totalVnd: o.totalVnd,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
    });
  }
  for (const [key, perOrder] of Object.entries(deltas)) {
    let m = byKey.get(key);
    if (!m) byKey.set(key, (m = new Map()));
    for (const d of Object.values(perOrder)) {
      const prev = m.get(d.orderId);
      if (!prev || d.updatedAt >= prev.updatedAt) m.set(d.orderId, d);
    }
  }

  const result = new Map<string, TableStatusInfo>();
  for (const t of tables) {
    const entries = byKey.get(t.id) ?? byKey.get(tableKey(t.name));
    let info = FREE;
    if (entries) {
      let total = 0;
      let since: string | null = null;
      let status: TableStatus = 'free';
      let orderId: string | null = null;
      for (const e of entries.values()) {
        const s = orderStatusToTableStatus(e.status);
        if (s === 'free') continue;
        total += e.totalVnd;
        if (!since || e.createdAt < since) {
          since = e.createdAt;
          orderId = e.orderId;
        }
        // "occupied" (still being prepared) dominates "awaiting payment"
        if (status !== 'occupied') status = s;
      }
      if (status !== 'free') info = { status, orderId, totalVnd: total, since };
    }
    result.set(t.id, info.status === 'free' && t.isLocked ? LOCKED : info);
  }
  return result;
}

export function formatSeatedDuration(since: string | null, nowMs: number): string {
  if (!since) return '';
  const mins = Math.max(0, Math.floor((nowMs - Date.parse(since)) / 60_000));
  if (mins < 60) return `${mins}′`;
  return `${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, '0')}`;
}

/** Synthetic layout used when the floorplan API is unavailable (tests/offline first run). */
export function buildDefaultFloorplan(branchId: string): FloorplanSnapshot {
  const zoneId = `default-zone-${branchId}`;
  return {
    branchId,
    etag: null,
    zones: [
      { id: zoneId, branchId, name: 'Tầng 1', sortOrder: 0, canvasWidth: 800, canvasHeight: 400, gridSize: 20, version: 1 },
    ],
    tables: Array.from({ length: 8 }, (_, i) => ({
      id: `default-table-${i + 1}`,
      branchId,
      zoneId,
      name: `Bàn ${i + 1}`,
      seats: 4,
      shape: 'square' as const,
      width: 110,
      height: 90,
      posX: 60 + (i % 4) * 180,
      posY: 60 + Math.floor(i / 4) * 160,
      rotation: 0,
      color: null,
      badgeLabel: null,
      isLocked: false,
      sortOrder: i + 1,
      version: 1,
    })),
    decor: [],
  };
}
