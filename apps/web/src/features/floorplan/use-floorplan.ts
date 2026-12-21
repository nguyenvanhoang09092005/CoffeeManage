import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useOperations } from '../operations/operations-context';
import type { BranchBroadcastEvent, OperationsClient, OrderRecord } from '../operations/types';
import {
  buildDefaultFloorplan,
  computeTableStatuses,
  tableKey,
  type TableStatusDelta,
} from './table-status';
import type { FloorplanSnapshot, TableStatusInfo } from './types';

const CACHE_PREFIX = 'cm:floorplan:v1:';

export function floorplanQueryKey(branchId: string) {
  return ['floorplan', branchId] as const;
}

export function readCachedFloorplan(branchId: string): FloorplanSnapshot | undefined {
  if (typeof window === 'undefined' || !branchId) return undefined;
  try {
    const raw = window.localStorage.getItem(`${CACHE_PREFIX}${branchId}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as FloorplanSnapshot;
    return Array.isArray(parsed?.zones) && Array.isArray(parsed?.tables) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function writeCachedFloorplan(branchId: string, snapshot: FloorplanSnapshot): void {
  if (typeof window === 'undefined' || !branchId) return;
  try {
    window.localStorage.setItem(`${CACHE_PREFIX}${branchId}`, JSON.stringify(snapshot));
  } catch {
    // quota/private mode: memory cache still works
  }
}

/**
 * Floorplan with stale-while-revalidate: shows the localStorage copy instantly,
 * then revalidates in background with If-None-Match (304 keeps the cached copy).
 */
export function useFloorplan(branchId: string) {
  const { client } = useOperations();
  const queryClient = useQueryClient();

  const query = useQuery<FloorplanSnapshot>({
    queryKey: floorplanQueryKey(branchId),
    enabled: Boolean(branchId),
    staleTime: 60_000,
    initialData: () => readCachedFloorplan(branchId),
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      if (!client.floorplan) return buildDefaultFloorplan(branchId);
      const current = queryClient.getQueryData<FloorplanSnapshot>(floorplanQueryKey(branchId));
      const res = await client.floorplan.getFloorplan(branchId, current?.etag ?? null);
      if (res.notModified && current) return current;
      if (res.notModified) {
        const fresh = await client.floorplan.getFloorplan(branchId, null);
        if (fresh.notModified) return buildDefaultFloorplan(branchId);
        writeCachedFloorplan(branchId, fresh.snapshot);
        return fresh.snapshot;
      }
      writeCachedFloorplan(branchId, res.snapshot);
      return res.snapshot;
    },
  });

  useEffect(() => {
    if (!branchId || !client.subscribeBranchBroadcast) return;
    return client.subscribeBranchBroadcast(branchId, (event: BranchBroadcastEvent) => {
      if (event.type === 'floorplan_updated' && event.branchId === branchId) {
        void queryClient.invalidateQueries({ queryKey: floorplanQueryKey(branchId) });
      }
    });
  }, [branchId, client, queryClient]);

  return query;
}

type DeltaMap = Record<string, Record<string, TableStatusDelta & { receivedAt: number }>>;

/** Small realtime deltas (one table per message) applied on top of the last order snapshot. */
export function useTableStatusDeltas(branchId: string, baseUpdatedAt: number) {
  const { client } = useOperations();
  const [deltas, setDeltas] = useState<DeltaMap>({});

  useEffect(() => {
    if (!branchId || !client.subscribeBranchBroadcast) return;
    return client.subscribeBranchBroadcast(branchId, (event: BranchBroadcastEvent) => {
      if (event.type !== 'table_status' || event.branchId !== branchId || (!event.tableKey && !event.tableId)) return;
      const key = event.tableId || event.tableKey;
      setDeltas((prev) => ({
        ...prev,
        [key]: {
          ...prev[key],
          [event.orderId]: {
            orderId: event.orderId,
            status: event.status,
            totalVnd: event.totalVnd,
            createdAt: event.createdAt,
            updatedAt: event.updatedAt,
            receivedAt: Date.now(),
          },
        },
      }));
    });
  }, [branchId, client]);

  // Deltas received before the latest full order snapshot are already reflected there.
  return useMemo(() => {
    const out: DeltaMap = {};
    for (const [key, perOrder] of Object.entries(deltas)) {
      const kept = Object.fromEntries(
        Object.entries(perOrder).filter(([, d]) => d.receivedAt > baseUpdatedAt),
      );
      if (Object.keys(kept).length > 0) out[key] = kept;
    }
    return out;
  }, [deltas, baseUpdatedAt]);
}

export function useTableBoard(branchId: string, orders: OrderRecord[], ordersUpdatedAt: number) {
  const floorplanQuery = useFloorplan(branchId);
  const deltas = useTableStatusDeltas(branchId, ordersUpdatedAt);
  const snapshot = floorplanQuery.data ?? null;

  const statusByTableId = useMemo<Map<string, TableStatusInfo>>(
    () => computeTableStatuses(snapshot?.tables ?? [], orders, deltas),
    [snapshot?.tables, orders, deltas],
  );

  return { snapshot, statusByTableId, isLoading: floorplanQuery.isLoading && !snapshot };
}

/** Fire-and-forget broadcast so every device updates a single table without refetching. */
export function broadcastTableStatus(
  client: OperationsClient,
  branchId: string,
  order: Pick<OrderRecord, 'id' | 'tableId' | 'tableLabel' | 'status' | 'totalVnd' | 'createdAt' | 'updatedAt'>,
): void {
  const key = tableKey(order.tableLabel);
  if (!client.broadcastBranchEvent || !key || key === tableKey('Mang đi')) return;
  void client.broadcastBranchEvent(branchId, {
    type: 'table_status',
    branchId,
    tableKey: key,
    tableId: order.tableId ?? null,
    orderId: order.id,
    status: order.status,
    totalVnd: order.totalVnd,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt || new Date().toISOString(),
  });
}
