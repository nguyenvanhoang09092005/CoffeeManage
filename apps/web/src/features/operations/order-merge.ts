import type { OrderRecord } from './types';

/** Merge refetch results without letting an older response move an order backwards. */
export function mergeOrdersByUpdatedAt(current: OrderRecord[], incoming: OrderRecord[]): OrderRecord[] {
  const merged = new Map(current.map((order) => [order.id, order]));
  for (const next of incoming) {
    const previous = merged.get(next.id);
    if (!previous || next.updatedAt >= previous.updatedAt) merged.set(next.id, next);
  }
  return [...merged.values()];
}

export function mergeOrderEvent(current: OrderRecord[], incoming: OrderRecord, deleted = false): OrderRecord[] {
  if (deleted) return current.filter((order) => order.id !== incoming.id);
  return mergeOrdersByUpdatedAt(current, [incoming]);
}
