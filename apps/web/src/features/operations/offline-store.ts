import type { MenuCategory, MenuItem } from './types';

export interface CachedBranchMenu {
  categories: MenuCategory[];
  items: MenuItem[];
  cachedAt: string;
}

export interface QueuedOrderItem {
  menuItemId: string;
  name: string;
  qty: number;
  priceVnd: number;
  note?: string;
}

export interface QueuedOrderEntry {
  clientKey: string;
  branchId: string;
  tableLabel: string;
  items: QueuedOrderItem[];
  createdAt: string;
  status: 'unsent' | 'syncing' | 'failed';
  lastError?: string;
}

export interface OfflineStore {
  getCachedMenu(branchId: string): Promise<CachedBranchMenu | null>;
  saveCachedMenu(branchId: string, data: CachedBranchMenu): Promise<void>;
  listQueuedOrders(branchId: string): Promise<QueuedOrderEntry[]>;
  enqueueOrder(entry: QueuedOrderEntry): Promise<void>;
  updateQueuedOrder(
    clientKey: string,
    patch: Partial<Pick<QueuedOrderEntry, 'status' | 'lastError'>>,
  ): Promise<void>;
  removeQueuedOrder(clientKey: string): Promise<void>;
}

const DB_NAME = 'cafe-erp-offline-v1';
const DB_VERSION = 1;
const STORE_MENU = 'menu_cache';
const STORE_QUEUE = 'order_queue';

export function createMemoryOfflineStore(): OfflineStore {
  const menus = new Map<string, CachedBranchMenu>();
  const queue = new Map<string, QueuedOrderEntry>();

  return {
    async getCachedMenu(branchId) {
      return menus.get(branchId) ?? null;
    },
    async saveCachedMenu(branchId, data) {
      menus.set(branchId, data);
    },
    async listQueuedOrders(branchId) {
      return Array.from(queue.values())
        .filter((item) => item.branchId === branchId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async enqueueOrder(entry) {
      queue.set(entry.clientKey, entry);
    },
    async updateQueuedOrder(clientKey, patch) {
      const existing = queue.get(clientKey);
      if (!existing) return;
      queue.set(clientKey, { ...existing, ...patch });
    },
    async removeQueuedOrder(clientKey) {
      queue.delete(clientKey);
    },
  };
}

function openOfflineDb(databaseName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(databaseName, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_MENU)) {
        db.createObjectStore(STORE_MENU, { keyPath: 'branchId' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'clientKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('indexedDB open failed'));
  });
}

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexedDB request failed'));
  });
}

export function createIndexedDbOfflineStore(ownerId = 'legacy'): OfflineStore {
  const fallback = createMemoryOfflineStore();
  if (typeof indexedDB === 'undefined') {
    return fallback;
  }

  async function withStore<T>(
    storeName: string,
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => Promise<T>,
  ): Promise<T> {
    const db = await openOfflineDb(`${DB_NAME}:${ownerId}`);
    try {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      return await run(store);
    } finally {
      db.close();
    }
  }

  return {
    async getCachedMenu(branchId) {
      try {
        const record = await withStore<
          (CachedBranchMenu & { branchId: string }) | undefined
        >(STORE_MENU, 'readonly', (store) =>
          idbRequest(
            store.get(branchId) as IDBRequest<
              (CachedBranchMenu & { branchId: string }) | undefined
            >,
          ),
        );
        if (!record) return null;
        return {
          categories: record.categories,
          items: record.items,
          cachedAt: record.cachedAt,
        };
      } catch {
        return fallback.getCachedMenu(branchId);
      }
    },

    async saveCachedMenu(branchId, data) {
      try {
        await withStore(STORE_MENU, 'readwrite', (store) =>
          idbRequest(store.put({ branchId, ...data })),
        );
      } catch {
        await fallback.saveCachedMenu(branchId, data);
      }
    },

    async listQueuedOrders(branchId) {
      try {
        const all = await withStore<QueuedOrderEntry[]>(STORE_QUEUE, 'readonly', (store) =>
          idbRequest(store.getAll() as IDBRequest<QueuedOrderEntry[]>),
        );
        return all
          .filter((item) => item.branchId === branchId)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      } catch {
        return fallback.listQueuedOrders(branchId);
      }
    },

    async enqueueOrder(entry) {
      try {
        await withStore(STORE_QUEUE, 'readwrite', (store) => idbRequest(store.put(entry)));
      } catch {
        await fallback.enqueueOrder(entry);
      }
    },

    async updateQueuedOrder(clientKey, patch) {
      try {
        await withStore(STORE_QUEUE, 'readwrite', async (store) => {
          const existing = await idbRequest(
            store.get(clientKey) as IDBRequest<QueuedOrderEntry | undefined>,
          );
          if (!existing) return;
          await idbRequest(store.put({ ...existing, ...patch }));
        });
      } catch {
        await fallback.updateQueuedOrder(clientKey, patch);
      }
    },

    async removeQueuedOrder(clientKey) {
      try {
        await withStore(STORE_QUEUE, 'readwrite', (store) =>
          idbRequest(store.delete(clientKey)),
        );
      } catch {
        await fallback.removeQueuedOrder(clientKey);
      }
    },
  };
}
