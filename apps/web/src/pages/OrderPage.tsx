import { useSearchParams } from 'react-router';
import { getOrCreateLocalDeviceId } from '../features/attendance/device-id';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CheckCircle2,
  Flame,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as z from 'zod/v4-mini';
import { useAuth } from '../auth/auth-context';
import { PosNavTabs } from '../components/PosNavTabs';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { useDebouncedValue } from '../hooks/use-debounced-value';
import { PageContainer } from '../layouts/PageLayout';
import { cn } from '../lib/utils';
import { useRealtimeDomain, useRealtimeStatus } from '../realtime/RealtimeProvider';
import { formatShortTime, formatVnd, ORDER_STATUS_LABELS, shortOrderCode } from '../features/operations/format';
import type { QueuedOrderEntry } from '../features/operations/offline-store';
import { useOperations } from '../features/operations/operations-context';
import {
  OrderCartPanel,
  QUICK_NOTE_CHIPS,
  type OrderCartLine,
} from '../features/operations/order/OrderCartPanel';
import { OrderMenuCard } from '../features/operations/order/OrderMenuCard';
import {
  matchesVietnameseSearch,
  readOrderDraft,
  readPopularItemCounts,
  recordPopularItems,
  saveOrderDraft,
} from '../features/operations/order-search';
import type {
  BranchBroadcastEvent,
  EditOrderOperation,
  MenuCategory,
  MenuItem,
  OrderRecord,
  OrderStatus,
} from '../features/operations/types';
import { useBranchKdsSetting } from '../features/operations/use-branch-kds';
import { TablePicker } from '../features/floorplan/TablePicker';
import { broadcastTableStatus, useTableBoard } from '../features/floorplan/use-floorplan';
import type { CafeTable } from '../features/floorplan/types';

const TABLE_PRESETS = ['Mang đi'] as const;

const OPEN_ORDER_STATUSES: OrderStatus[] = ['open', 'sent', 'preparing', 'ready', 'served'];

const OrderDraftSchema = z.object({
  clientKey: z.guid(),
  tableLabel: z.string().check(z.trim(), z.minLength(1), z.maxLength(60)),
  items: z
    .array(
      z.object({
        menuItemId: z.guid(),
        qty: z.number().check(z.int(), z.gte(1), z.lte(99)),
        note: z.optional(z.string().check(z.maxLength(200))),
      }),
    )
    .check(z.minLength(1, 'Chọn ít nhất 1 món'), z.maxLength(50)),
});

function createClientKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const hex = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
  return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-a${hex().slice(1)}-${hex()}${hex()}${hex()}`;
}

function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('offline') ||
    msg.includes('timeout') ||
    msg.includes('load failed')
  );
}

export default function OrderPage({ embedded = false }: { embedded?: boolean }) {
  const { state } = useAuth();
  const { client, offlineStore } = useOperations();
  const queryClient = useQueryClient();
  const realtimeStatus = useRealtimeStatus();
  const [routeParams] = useSearchParams();
  const requestedTableId=routeParams.get('table');
  const branchId = state.profile?.branchId ?? '';
  const isManagerUp = state.profile?.role === 'manager' || state.profile?.role === 'admin';

  const { kdsEnabled, setKdsEnabled, isUpdating: isUpdatingKds } = useBranchKdsSetting(branchId);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 150);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [tableLabel, setTableLabel] = useState<string>('Mang đi');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [cart, setCart] = useState<OrderCartLine[]>([]);
  const [draftClientKey, setDraftClientKey] = useState<string>(() => createClientKey());
  const [draftRestored, setDraftRestored] = useState(false);

  // Edit existing unpaid order state
  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);
  const editingDeviceId = useMemo(() => getOrCreateLocalDeviceId(), []);
  const [otherEditor, setOtherEditor] = useState(false);
  useEffect(() => {
    setOtherEditor(false);
    if (!editingOrder || !client.subscribeBranchBroadcast) return;
    let staleTimer: ReturnType<typeof setTimeout>;
    const stop = client.subscribeBranchBroadcast(branchId, event => {
      if (event.type === 'editing_order' && event.branchId === branchId && event.orderId === editingOrder.id && event.deviceId !== editingDeviceId) {
        setOtherEditor(true);clearTimeout(staleTimer);staleTimer=setTimeout(()=>setOtherEditor(false),25000);
      }
    });
    const announce = () => { void client.broadcastBranchEvent?.(branchId,{type:'editing_order',branchId,orderId:editingOrder.id,deviceId:editingDeviceId}); };
    announce();const timer=setInterval(announce,10000);
    return ()=>{stop();clearInterval(timer);clearTimeout(staleTimer);};
  },[client,branchId,editingOrder,editingDeviceId]);

  const [editOps, setEditOps] = useState<EditOrderOperation[]>([]);
  const [editIdempotencyKey, setEditIdempotencyKey] = useState<string>(() => createClientKey());

  // Card options modal (long-press / quick size-note / sold-out toggle)
  const [optionsItem, setOptionsItem] = useState<MenuItem | null>(null);
  const [optionsNote, setOptionsNote] = useState('');
  const [togglingSoldOutId, setTogglingSoldOutId] = useState<string | null>(null);

  // Mobile/Tablet bottom drawer
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Popular item counts
  const [popularCounts, setPopularCounts] = useState<Record<string, number>>(() =>
    readPopularItemCounts(branchId),
  );

  // Network & Offline Queue
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [usingOfflineCache, setUsingOfflineCache] = useState(false);
  const [queuedOrders, setQueuedOrders] = useState<QueuedOrderEntry[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    kind: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const syncingRef = useRef(false);
  const tableChoiceMade = useRef(false);
  const backoffAttemptRef = useRef(0);
  const backoffTimerRef = useRef<number | null>(null);

  // Instant cache-first hydration of menu from IndexedDB
  useEffect(() => {
    if (!branchId) return;
    let active = true;
    void offlineStore.getCachedMenu(branchId).then((cached) => {
      if (!active || !cached) return;
      const existing = queryClient.getQueryData(['order-menu', branchId]);
      if (!existing) {
        queryClient.setQueryData(['order-menu', branchId], {
          categories: cached.categories,
          items: cached.items,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [branchId, offlineStore, queryClient]);

  // Menu query (include inactive so sold-out items stay visible & dimmed for instant un-mark)
  const menuQuery = useQuery<{ categories: MenuCategory[]; items: MenuItem[] }>({
    queryKey: ['order-menu', branchId],
    enabled: Boolean(branchId),
    staleTime: 60_000,
    queryFn: async () => {
      try {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          throw new Error('offline');
        }
        const [categories, items] = await Promise.all([
          client.listMenuCategories(branchId),
          client.listMenuItems(branchId, true),
        ]);
        const activeCategories = categories.filter((c) => c.isActive);
        await offlineStore.saveCachedMenu(branchId, {
          categories: activeCategories,
          items,
          cachedAt: new Date().toISOString(),
        });
        setUsingOfflineCache(false);
        return { categories: activeCategories, items };
      } catch (err) {
        const cached = await offlineStore.getCachedMenu(branchId);
        if (cached) {
          setUsingOfflineCache(true);
          return { categories: cached.categories, items: cached.items };
        }
        throw err;
      }
    },
  });

  // Open unpaid orders query (for loading into edit mode)
  const openOrdersQuery = useQuery<OrderRecord[]>({
    queryKey: ['open-orders', branchId],
    enabled: Boolean(branchId),
    staleTime: 15_000,
    queryFn: () => client.listOrders(branchId, OPEN_ORDER_STATUSES),
  });
  const tableBoard = useTableBoard(branchId, openOrdersQuery.data ?? [], openOrdersQuery.dataUpdatedAt);
  const tablePresets = useMemo(
    () => [...TABLE_PRESETS, ...(tableBoard.snapshot?.tables ?? []).map((table) => table.name)],
    [tableBoard.snapshot?.tables],
  );

  useEffect(() => {
    tableChoiceMade.current = false;
    setSelectedTableId(null);
  }, [branchId]);

  useEffect(() => {
    const tables = tableBoard.snapshot?.tables ?? [];
    if (tableChoiceMade.current) return;
    if (!tables.length) return;
    if (selectedTableId && tables.some((table) => table.id === selectedTableId && !table.isLocked)) return;
    const restoredTable = tables.find((table) => table.name === tableLabel && !table.isLocked);
    const firstFree = tables.find((table) => tableBoard.statusByTableId.get(table.id)?.status === 'free');
    const requestedTable = tables.find(table => table.id === requestedTableId && !table.isLocked);
    const initial = requestedTable ?? restoredTable ?? firstFree ?? tables.find((table) => !table.isLocked);
    if (initial && !editingOrder && cart.length === 0) {
      setSelectedTableId(initial.id);
      setTableLabel(initial.name);
    }
  }, [branchId, tableBoard.snapshot, tableBoard.statusByTableId, selectedTableId, tableLabel, editingOrder, cart.length, requestedTableId]);

  useRealtimeDomain(
    'ops',
    (events) => {
      if (events.some((e) => e.table === 'orders')) {
        void queryClient.invalidateQueries({ queryKey: ['open-orders', branchId] });
      }
    },
    Boolean(branchId),
  );

  // Subscribe to branch Realtime Broadcast for instant sold-out / order-edited delta updates
  useEffect(() => {
    if (!branchId || !client.subscribeBranchBroadcast) return;
    return client.subscribeBranchBroadcast(branchId, (event: BranchBroadcastEvent) => {
      if (event.type === 'menu_item_sold_out' && event.branchId === branchId) {
        queryClient.setQueryData<{ categories: MenuCategory[]; items: MenuItem[] }>(
          ['order-menu', branchId],
          (prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              items: prev.items.map((it) =>
                it.id === event.menuItemId ? { ...it, isActive: event.isActive } : it,
              ),
            };
          },
        );
      } else if (event.type === 'order_edited' && event.branchId === branchId) {
        void queryClient.invalidateQueries({ queryKey: ['open-orders', branchId] });
      }
    });
  }, [branchId, client, queryClient]);

  const categories = menuQuery.data?.categories ?? [];
  const allItems = useMemo(() => menuQuery.data?.items ?? [], [menuQuery.data?.items]);
  const allActiveMenuItems = useMemo(() => allItems.filter((i) => i.isActive), [allItems]);
  const itemById = useMemo(() => new Map(allItems.map((i) => [i.id, i])), [allItems]);

  // Restore saved draft cart once menu is loaded
  useEffect(() => {
    if (!branchId || draftRestored || allItems.length === 0 || editingOrder) return;
    setDraftRestored(true);
    const saved = readOrderDraft(branchId, state.profile?.id);
    if (!saved || saved.lines.length === 0) return;
    const restored: OrderCartLine[] = [];
    for (const line of saved.lines) {
      const found = itemById.get(line.menuItemId);
      if (found && found.isActive) {
        restored.push({
          lineKey: `draft-${found.id}`,
          item: found,
          qty: Math.max(1, Math.min(99, line.qty)),
          note: line.note ?? '',
          status: 'draft',
        });
      }
    }
    if (restored.length > 0) {
      tableChoiceMade.current = true;
      setTableLabel(saved.tableLabel || 'Mang đi');
      setSelectedTableId(tableBoard.snapshot?.tables.find((table) => table.name === saved.tableLabel)?.id ?? null);
      setCart(restored);
    }
  }, [branchId, draftRestored, allItems.length, editingOrder, itemById, tableBoard.snapshot, state.profile?.id]);

  // Auto-save draft cart in new-order mode
  useEffect(() => {
    if (!branchId || !draftRestored || editingOrder) return;
    saveOrderDraft(
      branchId,
      cart.length > 0
        ? {
            tableLabel,
            lines: cart.map((l) => ({ menuItemId: l.item.id, qty: l.qty, note: l.note })),
            savedAt: new Date().toISOString(),
          }
        : null,
      state.profile?.id,
    );
  }, [branchId, draftRestored, editingOrder, cart, tableLabel, state.profile?.id]);

  // Open orders map by tableLabel (latest unpaid order per table)
  const openOrders = useMemo(() => openOrdersQuery.data ?? [], [openOrdersQuery.data]);
  const openOrdersByTable = useMemo(() => {
    const map = new Map<string, OrderRecord>();
    for (const order of openOrders) {
      const key = order.tableLabel || 'Mang đi';
      if (!map.has(key)) {
        map.set(key, order);
      }
      if (order.tableId && !map.has(order.tableId)) map.set(order.tableId, order);
    }
    return map;
  }, [openOrders]);

  // Offline queue management with exponential backoff
  const refreshQueue = useCallback(async () => {
    if (!branchId) return;
    const list = await offlineStore.listQueuedOrders(branchId);
    setQueuedOrders(list);
  }, [branchId, offlineStore]);

  const syncQueuedOrders = useCallback(async () => {
    if (!branchId || syncingRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    syncingRef.current = true;
    setIsSyncingQueue(true);
    try {
      const pending = await offlineStore.listQueuedOrders(branchId);
      let syncedCount = 0;
      let hitNetworkError = false;
      for (const entry of pending) {
        await offlineStore.updateQueuedOrder(entry.clientKey, { status: 'syncing' });
        try {
          await client.submitOrder({
            clientKey: entry.clientKey,
            branchId: entry.branchId,
            tableLabel: entry.tableLabel,
            items: entry.items.map((item) => ({
              menuItemId: item.menuItemId,
              qty: item.qty,
              note: item.note,
            })),
          });
          await offlineStore.removeQueuedOrder(entry.clientKey);
          syncedCount += 1;
        } catch (err) {
          const nextStatus = isLikelyNetworkError(err) ? 'unsent' : 'failed';
          await offlineStore.updateQueuedOrder(entry.clientKey, {
            status: nextStatus,
            lastError: err instanceof Error ? err.message : 'Lỗi đồng bộ',
          });
          if (nextStatus === 'unsent') {
            hitNetworkError = true;
            break;
          }
        }
      }
      await refreshQueue();
      if (syncedCount > 0) {
        backoffAttemptRef.current = 0;
        void queryClient.invalidateQueries({ queryKey: ['open-orders', branchId] });
        setStatusMessage({
          kind: 'success',
          text: `Đã đồng bộ ${syncedCount} đơn hàng chờ gửi.`,
        });
      }
      if (hitNetworkError && backoffAttemptRef.current < 5) {
        const delayMs = Math.min(16_000, 1000 * 2 ** backoffAttemptRef.current);
        backoffAttemptRef.current += 1;
        if (backoffTimerRef.current !== null) window.clearTimeout(backoffTimerRef.current);
        backoffTimerRef.current = window.setTimeout(() => {
          void syncQueuedOrders();
        }, delayMs);
      }
    } finally {
      syncingRef.current = false;
      setIsSyncingQueue(false);
    }
  }, [branchId, client, offlineStore, queryClient, refreshQueue]);

  useEffect(() => {
    void refreshQueue();
    return () => {
      if (backoffTimerRef.current !== null) {
        window.clearTimeout(backoffTimerRef.current);
        backoffTimerRef.current = null;
      }
    };
  }, [refreshQueue]);

  const refetchMenuRef = useRef(menuQuery.refetch);
  refetchMenuRef.current = menuQuery.refetch;

  useEffect(() => {
    function handleOnline() {
      setIsOnline(true);
      backoffAttemptRef.current = 0;
      void syncQueuedOrders();
      void refetchMenuRef.current();
    }
    function handleOffline() {
      setIsOnline(false);
    }
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncQueuedOrders]);

  // Sort & filter visible menu items (active first, popular items at top, Vietnamese search)
  const visibleItems = useMemo(() => {
    const filtered = allItems.filter((item) => {
      if (selectedCategoryId === 'popular') {
        if ((popularCounts[item.id] ?? 0) <= 0) return false;
      } else if (selectedCategoryId !== 'all') {
        if (item.categoryId !== selectedCategoryId) return false;
      }
      if (debouncedSearch && !matchesVietnameseSearch(item, debouncedSearch)) {
        return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      const popDiff = (popularCounts[b.id] ?? 0) - (popularCounts[a.id] ?? 0);
      if (popDiff !== 0) return popDiff;
      return a.name.localeCompare(b.name, 'vi');
    });
  }, [allItems, selectedCategoryId, debouncedSearch, popularCounts]);

  // Map menuItemId -> total qty currently in cart (for card badges without re-rendering other cards)
  const cartQtyByItemId = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of cart) {
      map.set(line.item.id, (map.get(line.item.id) ?? 0) + line.qty);
    }
    return map;
  }, [cart]);

  const cartCount = useMemo(() => cart.reduce((sum, l) => sum + l.qty, 0), [cart]);
  const cartTotalVnd = useMemo(
    () => cart.reduce((sum, l) => sum + l.item.priceVnd * l.qty, 0),
    [cart],
  );

  // Cart & Edit-mode handlers
  const handleAddItem = useCallback(
    (item: MenuItem, customNote = '') => {
      if (!item.isActive) return;
      setStatusMessage(null);
      const trimmedNote = customNote.trim().slice(0, 200);

      if (editingOrder) {
        // In edit mode, append a new draft line (sent as delta 'add' to server)
        setCart((prev) => {
          const draftIdx = prev.findIndex(
            (l) => !l.orderItemId && l.item.id === item.id && l.note === trimmedNote,
          );
          if (draftIdx !== -1) {
            return prev.map((l, i) =>
              i === draftIdx ? { ...l, qty: Math.min(99, l.qty + 1) } : l,
            );
          }
          return [
            ...prev,
            {
              lineKey: `new-${item.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              item,
              qty: 1,
              note: trimmedNote,
              status: 'draft',
            },
          ];
        });
        return;
      }

      setCart((prev) => {
        const idx = prev.findIndex((l) => l.item.id === item.id && l.note === trimmedNote);
        if (idx === -1) {
          return [
            ...prev,
            {
              lineKey: trimmedNote ? `draft-${item.id}-${Date.now()}` : `draft-${item.id}`,
              item,
              qty: 1,
              note: trimmedNote,
              status: 'draft',
            },
          ];
        }
        return prev.map((l, i) => (i === idx ? { ...l, qty: Math.min(99, l.qty + 1) } : l));
      });
    },
    [editingOrder],
  );

  const handleCardAdjustQty = useCallback(
    (menuItemId: string, delta: number) => {
      setCart((prev) => {
        // Prefer adjusting draft / 'new' line for this item
        const targetIdx = prev.findIndex(
          (l) => l.item.id === menuItemId && (l.status === 'draft' || l.status === 'new'),
        );
        if (targetIdx === -1) {
          if (delta > 0) {
            const found = itemById.get(menuItemId);
            if (found && found.isActive) {
              return [
                ...prev,
                {
                  lineKey: `new-${found.id}-${Date.now()}`,
                  item: found,
                  qty: 1,
                  note: '',
                  status: 'draft',
                },
              ];
            }
          }
          return prev;
        }
        const target = prev[targetIdx]!;
        const nextQty = target.qty + delta;
        if (nextQty <= 0) {
          if (target.orderItemId) {
            setEditOps((ops) => [...ops, { op: 'remove', orderItemId: target.orderItemId! }]);
          }
          return prev.filter((_, i) => i !== targetIdx);
        }
        return prev.map((l, i) => (i === targetIdx ? { ...l, qty: Math.min(99, nextQty) } : l));
      });
    },
    [itemById],
  );

  // Keyboard shortcuts: '/' focuses search, 'Enter' in search adds first active matching item
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (e.key === '/' && !isInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  function loadOrderIntoEditMode(order: OrderRecord) {
    if (order.status === 'paid' || order.status === 'void') {
      setStatusMessage({
        kind: 'warning',
        text: `Đơn #${shortOrderCode(order.id)} đã khóa (${ORDER_STATUS_LABELS[order.status]}), không thể chỉnh sửa.`,
      });
      return;
    }
    const activeLines: OrderCartLine[] = order.items
      .filter((oi) => oi.status !== 'cancelled')
      .map((oi) => {
        const menuItem = itemById.get(oi.menuItemId) ?? {
          id: oi.menuItemId,
          branchId: order.branchId,
          categoryId: null,
          category: null,
          name: oi.menuItemName ?? oi.menuItemId.slice(0, 8),
          priceVnd: oi.unitPriceVnd,
          imageUrl: null,
          isActive: true,
        };
        return {
          lineKey: `oi-${oi.id}`,
          orderItemId: oi.id,
          item: menuItem,
          qty: oi.qty,
          originalQty: oi.qty,
          note: oi.note ?? '',
          originalNote: oi.note ?? '',
          status: oi.status ?? 'new',
        };
      });

    setEditingOrder(order);
    tableChoiceMade.current = true;
    setSelectedTableId(order.tableId ?? tableBoard.snapshot?.tables.find((table) => table.name === order.tableLabel)?.id ?? null);
    setTableLabel(order.tableLabel || 'Mang đi');
    setCart(activeLines);
    setEditOps([]);
    setEditIdempotencyKey(createClientKey());
    setStatusMessage({
      kind: 'warning',
      text: `Đang chỉnh sửa đơn #${shortOrderCode(order.id)} (${order.tableLabel || 'Mang đi'}).`,
    });
  }

  function exitEditMode() {
    setEditingOrder(null);
    setEditOps([]);
    setCart([]);
    setTableLabel('Mang đi');
    setDraftClientKey(createClientKey());
    setStatusMessage(null);
  }

  function handleSelectTable(preset: string | CafeTable) {
    const table = typeof preset === 'string'
      ? null
      : preset;
    const label = table?.name ?? preset as string;
    tableChoiceMade.current = true;
    if (table?.isLocked) {
      const existing = openOrdersByTable.get(table.id) ?? openOrdersByTable.get(label);
      if (existing && !editingOrder && cart.length === 0) {
        setSelectedTableId(table.id);
        setTableLabel(label);
        loadOrderIntoEditMode(existing);
        return;
      }
      setStatusMessage({ kind: 'error', text: `${table.name} đang tạm khóa, vui lòng chọn bàn khác.` });
      return;
    }
    setSelectedTableId(table?.id ?? (tableBoard.snapshot?.tables.find((item) => item.name === label)?.id ?? null));
    setTableLabel(label);
    // If not already editing and cart is empty, auto-load open order for that table if any (except Mang đi)
    if (!editingOrder && cart.length === 0 && label !== 'Mang đi') {
      const existing = table?.id ? openOrdersByTable.get(table.id) : openOrdersByTable.get(label);
      if (existing) {
        loadOrderIntoEditMode(existing);
      }
    }
  }

  function handleUpdateLineQty(lineKey: string, delta: number) {
    setCart((prev) =>
      prev
        .map((line) =>
          line.lineKey === lineKey
            ? { ...line, qty: Math.min(99, line.qty + delta) }
            : line,
        )
        .filter((line) => line.qty > 0),
    );
  }

  function handleDecreaseWithReason(lineKey: string, reason: string) {
    const line = cart.find((l) => l.lineKey === lineKey);
    if (!line || !line.orderItemId) return;
    const nextQty = Math.max(1, line.qty - 1);
    setCart((prev) =>
      prev.map((l) => (l.lineKey === lineKey ? { ...l, qty: nextQty, originalQty: nextQty } : l)),
    );
    setEditOps((ops) => [
      ...ops,
      { op: 'update_qty', orderItemId: line.orderItemId!, qty: nextQty, reason },
    ]);
  }

  function handleUpdateLineNote(lineKey: string, note: string) {
    setCart((prev) =>
      prev.map((line) =>
        line.lineKey === lineKey ? { ...line, note: note.slice(0, 200) } : line,
      ),
    );
  }

  function handleRemoveLine(lineKey: string, reason?: string) {
    const line = cart.find((l) => l.lineKey === lineKey);
    if (!line) return;
    if (line.orderItemId) {
      setEditOps((ops) => [
        ...ops,
        { op: 'remove', orderItemId: line.orderItemId!, ...(reason ? { reason } : {}) },
      ]);
    }
    setCart((prev) => prev.filter((l) => l.lineKey !== lineKey));
  }

  function handleReplaceLine(lineKey: string, newItem: MenuItem, reason?: string) {
    const line = cart.find((l) => l.lineKey === lineKey);
    if (!line) return;
    if (line.orderItemId) {
      setEditOps((ops) => [
        ...ops,
        {
          op: 'replace',
          orderItemId: line.orderItemId!,
          newMenuItemId: newItem.id,
          qty: line.qty,
          note: line.note.trim() || undefined,
          ...(reason ? { reason } : {}),
        },
      ]);
      // Replace visually in cart as a newly added draft line (already tracked in editOps)
      setCart((prev) =>
        prev.map((l) =>
          l.lineKey === lineKey
            ? {
                lineKey: `replaced-${line.orderItemId}-${newItem.id}`,
                item: newItem,
                qty: l.qty,
                note: l.note,
                status: 'draft',
                // Mark as already recorded in editOps by setting originalQty = -1 sentinel
                originalQty: -1,
              }
            : l,
        ),
      );
    } else {
      setCart((prev) => prev.map((l) => (l.lineKey === lineKey ? { ...l, item: newItem } : l)));
    }
  }

  async function handleSaveOrderEdit() {
    if (!editingOrder || !client.editOrder || isSubmitting) return;
    if (cart.length === 0) {
      setStatusMessage({
        kind: 'error',
        text: 'Đơn hàng phải có ít nhất 1 món. Nếu muốn hủy toàn bộ đơn, vui lòng dùng nút Hủy đơn.',
      });
      return;
    }

    // Build final delta operations from editOps + remaining line diffs
    const ops: EditOrderOperation[] = [...editOps];
    for (const line of cart) {
      if (!line.orderItemId) {
        if (line.originalQty === -1) continue; // Already included via 'replace' op
        ops.push({
          op: 'add',
          menuItemId: line.item.id,
          qty: line.qty,
          note: line.note.trim() || undefined,
        });
      } else {
        if (line.originalQty !== undefined && line.qty !== line.originalQty) {
          ops.push({
            op: 'update_qty',
            orderItemId: line.orderItemId,
            qty: line.qty,
          });
        }
        if (line.originalNote !== undefined && line.note.trim() !== line.originalNote.trim()) {
          ops.push({
            op: 'update_note',
            orderItemId: line.orderItemId,
            note: line.note.trim(),
          });
        }
      }
    }

    const tableChanged = tableLabel !== (editingOrder.tableLabel || 'Mang đi');
    if (ops.length === 0 && !tableChanged) {
      setStatusMessage({ kind: 'warning', text: 'Chưa có thay đổi nào để lưu.' });
      return;
    }

    setIsSubmitting(true);
    setStatusMessage(null);
    try {
      const result = await client.editOrder({
        orderId: editingOrder.id,
        expectedVersion: editingOrder.version ?? 1,
        idempotencyKey: editIdempotencyKey,
        ...(tableChanged ? { tableLabel } : {}),
        operations: ops,
      });

      if (client.broadcastBranchEvent) {
        void client.broadcastBranchEvent(branchId, {
          type: 'order_edited',
          branchId,
          orderId: result.order.id,
          delta: result.delta,
        });
      }
      broadcastTableStatus(client, branchId, result.order);

      void queryClient.invalidateQueries({ queryKey: ['open-orders', branchId] });
      void queryClient.invalidateQueries({ queryKey: ['kds-orders', branchId] });
      void queryClient.invalidateQueries({ queryKey: ['cashier-orders', branchId] });

      setEditingOrder(null);
      setEditOps([]);
      setCart([]);
      setEditIdempotencyKey(createClientKey());
      setMobileDrawerOpen(false);
      setStatusMessage({
        kind: 'success',
        text: `Đã cập nhật đơn #${shortOrderCode(result.order.id)} (${formatVnd(result.order.totalVnd)})${
          result.delta.added.length > 0 ? ` · +${result.delta.added.length} món mới gửi KDS` : ''
        }.`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể cập nhật đơn.';
      if (message.includes('VERSION_CONFLICT')) {
        // Optimistic lock conflict -> auto-reload latest order and notify gently
        const freshList = await client.listOrders(branchId, OPEN_ORDER_STATUSES);
        queryClient.setQueryData(['open-orders', branchId], freshList);
        const latest = freshList.find((o) => o.id === editingOrder.id);
        if (latest) {
          loadOrderIntoEditMode(latest);
          setStatusMessage({
            kind: 'warning',
            text: `Đơn #${shortOrderCode(latest.id)} vừa được cập nhật từ thiết bị khác — đã tải bản mới nhất (v${latest.version ?? 1}).`,
          });
        } else {
          exitEditMode();
          setStatusMessage({
            kind: 'warning',
            text: 'Đơn này đã được thanh toán hoặc hủy từ thiết bị khác.',
          });
        }
      } else {
        setStatusMessage({ kind: 'error', text: message });
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSubmitOrder() {
    if (editingOrder) {
      await handleSaveOrderEdit();
      return;
    }
    if (!branchId || cart.length === 0 || isSubmitting) return;
    setStatusMessage(null);

    const parsed = OrderDraftSchema.safeParse({
      clientKey: draftClientKey,
      tableLabel,
      items: cart.map((line) => ({
        menuItemId: line.item.id,
        qty: line.qty,
        note: line.note.trim() || undefined,
      })),
    });

    if (!parsed.success) {
      setStatusMessage({
        kind: 'error',
        text: parsed.error.issues[0]?.message ?? 'Đơn hàng chưa hợp lệ.',
      });
      return;
    }

    setIsSubmitting(true);
    const currentKey = parsed.data.clientKey;
    const prevCart = cart;

    try {
      const offlineNow = !isOnline || (typeof navigator !== 'undefined' && !navigator.onLine);
      if (offlineNow) {
        await offlineStore.enqueueOrder({
          clientKey: currentKey,
          branchId,
          tableLabel: parsed.data.tableLabel,
          items: prevCart.map((line) => ({
            menuItemId: line.item.id,
            name: line.item.name,
            qty: line.qty,
            priceVnd: line.item.priceVnd,
            note: line.note.trim() || undefined,
          })),
          createdAt: new Date().toISOString(),
          status: 'unsent',
        });
        await refreshQueue();
        setCart([]);
        saveOrderDraft(branchId, null, state.profile?.id);
        setDraftClientKey(createClientKey());
        setMobileDrawerOpen(false);
        setStatusMessage({
          kind: 'warning',
          text: 'Đang mất mạng — đơn đã lưu hàng đợi (Chưa gửi) và sẽ tự đồng bộ khi có mạng.',
        });
        return;
      }

      const submitted = await client.submitOrder({
        clientKey: currentKey,
        branchId,
        tableLabel: parsed.data.tableLabel,
        tableId: selectedTableId,
        items: parsed.data.items,
      });

      setPopularCounts(recordPopularItems(branchId, prevCart.map((l) => l.item.id)));
      setCart([]);
      saveOrderDraft(branchId, null, state.profile?.id);
      setDraftClientKey(createClientKey());
      if (submitted.id && client.broadcastBranchEvent) {
        void client.broadcastBranchEvent(branchId, {
          type: 'table_status', branchId, tableKey: tableLabel.trim().toLocaleLowerCase(), tableId: submitted.tableId ?? selectedTableId, orderId: submitted.id,
          status: submitted.status, totalVnd: submitted.totalVnd, createdAt: submitted.createdAt, updatedAt: submitted.updatedAt,
        });
      }
      setMobileDrawerOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['open-orders', branchId] });
      setStatusMessage({
        kind: 'success',
        text: kdsEnabled
          ? `Đã gửi đơn ${submitted.tableLabel ?? tableLabel} (${formatVnd(submitted.totalVnd)}) tới quầy pha chế.`
          : `Đã tạo đơn ${submitted.tableLabel ?? tableLabel} (${formatVnd(submitted.totalVnd)}) — sẵn sàng phục vụ/thu ngân.`,
      });
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await offlineStore.enqueueOrder({
          clientKey: currentKey,
          branchId,
          tableLabel: parsed.data.tableLabel,
          items: prevCart.map((line) => ({
            menuItemId: line.item.id,
            name: line.item.name,
            qty: line.qty,
            priceVnd: line.item.priceVnd,
            note: line.note.trim() || undefined,
          })),
          createdAt: new Date().toISOString(),
          status: 'unsent',
          lastError: err instanceof Error ? err.message : 'Mất kết nối',
        });
        await refreshQueue();
        setCart([]);
        saveOrderDraft(branchId, null, state.profile?.id);
        setDraftClientKey(createClientKey());
        setMobileDrawerOpen(false);
        setStatusMessage({
          kind: 'warning',
          text: 'Mất kết nối khi gửi — đơn đã lưu trạng thái Chưa gửi.',
        });
      } else {
        setStatusMessage({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Không thể gửi đơn.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleToggleSoldOut(item: MenuItem) {
    if (!branchId) return;
    const nextActive = !item.isActive;
    setTogglingSoldOutId(item.id);
    // Optimistic update
    queryClient.setQueryData<{ categories: MenuCategory[]; items: MenuItem[] }>(
      ['order-menu', branchId],
      (prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((it) =>
                it.id === item.id ? { ...it, isActive: nextActive } : it,
              ),
            }
          : prev,
    );
    try {
      if (client.toggleMenuItemSoldOut) {
        await client.toggleMenuItemSoldOut(item.id, nextActive);
      } else {
        await client.updateMenuItem(item.id, { isActive: nextActive });
      }
      if (client.broadcastBranchEvent) {
        await client.broadcastBranchEvent(branchId, {
          type: 'menu_item_sold_out',
          branchId,
          menuItemId: item.id,
          isActive: nextActive,
        });
      }
      setOptionsItem(null);
      setStatusMessage({
        kind: 'success',
        text: nextActive
          ? `Đã mở bán lại "${item.name}".`
          : `Đã đánh dấu "${item.name}" Hết món trên tất cả thiết bị.`,
      });
    } catch (err) {
      // Rollback
      queryClient.setQueryData<{ categories: MenuCategory[]; items: MenuItem[] }>(
        ['order-menu', branchId],
        (prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.map((it) =>
                  it.id === item.id ? { ...it, isActive: item.isActive } : it,
                ),
              }
            : prev,
      );
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể cập nhật trạng thái hết món.',
      });
    } finally {
      setTogglingSoldOutId(null);
    }
  }

  async function handleQuickToggleKds() {
    if (!isManagerUp || isUpdatingKds) return;
    const nextEnabled = !kdsEnabled;
    try {
      const res = await setKdsEnabled({ enabled: nextEnabled, completeActiveKds: true });
      setStatusMessage({
        kind: 'success',
        text: res.kdsEnabled
          ? 'Đã BẬT quy trình pha chế (KDS) cho chi nhánh.'
          : `Đã TẮT quy trình pha chế (KDS)${
              res.transitionedOrderCount > 0
                ? ` — đã chuyển ${res.transitionedOrderCount} đơn đang dở sang Sẵn sàng thanh toán`
                : ''
            }.`,
      });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể đổi chế độ KDS.',
      });
    }
  }

  const cartPanelProps = {
    tablePresets,
    tableLabel,
    openOrdersByTable,
    editingOrder,
    cart,
    allActiveMenuItems,
    isManagerUp,
    isSubmitting,
    kdsEnabled,
    onSelectTable: handleSelectTable,
    onExitEditMode: exitEditMode,
    onClearCart: () => {
      setCart([]);
      saveOrderDraft(branchId, null, state.profile?.id);
    },
    onUpdateQty: handleUpdateLineQty,
    onUpdateNote: handleUpdateLineNote,
    onRemoveLine: handleRemoveLine,
    onReplaceLine: handleReplaceLine,
    onDecreaseWithReason: handleDecreaseWithReason,
    onSubmit: () => void handleSubmitOrder(),
  };

  return (
    <PageContainer size="full" className="pb-28 lg:pb-6">
      {/* Top navigation & live connection status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {embedded ? null : <PosNavTabs />}
        {otherEditor ? <Alert>Đơn đang được sửa trên thiết bị khác. Kiểm tra phiên bản mới trước khi lưu.</Alert> : null}
        <div className="flex flex-wrap items-center gap-2">
          {isManagerUp && client.setBranchKdsEnabled ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isUpdatingKds}
              onClick={() => void handleQuickToggleKds()}
              title="Bật hoặc tắt quy trình pha chế (KDS) của chi nhánh"
            >
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              KDS: {kdsEnabled ? 'BẬT' : 'TẮT'}
            </Button>
          ) : null}

          {!isOnline || usingOfflineCache ? (
            <Badge variant="destructive" className="gap-1.5">
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              Mất kết nối
            </Badge>
          ) : realtimeStatus === 'reconnecting' ? (
            <Badge variant="accent" className="gap-1.5">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Đang kết nối lại
            </Badge>
          ) : (
            <Badge variant="outline" className="gap-1.5">
              <Wifi className="h-3.5 w-3.5 text-[var(--status-ok)]" aria-hidden="true" />
              Trực tuyến
            </Badge>
          )}

          {queuedOrders.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!isOnline || isSyncingQueue}
              onClick={() => void syncQueuedOrders()}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Đồng bộ ({queuedOrders.length})
            </Button>
          ) : null}
        </div>
      </div>

      {tableBoard.snapshot?.tables.length ? (
        <Card className="border-border/70">
          <CardContent className="p-3 sm:p-4">
            <TablePicker
              snapshot={tableBoard.snapshot}
              statusByTableId={tableBoard.statusByTableId}
              selectedTableId={selectedTableId}
              onSelect={(table) => handleSelectTable(table)}
              title={`Bàn đang chọn: ${tableLabel}`}
            />
          </CardContent>
        </Card>
      ) : null}

      {statusMessage ? (
        <Alert variant={statusMessage.kind === 'error' ? 'destructive' : 'default'}>
          <AlertDescription>{statusMessage.text}</AlertDescription>
        </Alert>
      ) : null}

      {/* Offline queue banner */}
      {queuedOrders.length > 0 ? (
        <Card className="border-accent/50 bg-accent/5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-sm">
              <span>Đơn chờ đồng bộ ({queuedOrders.length})</span>
              <Badge variant="accent">Chưa gửi</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {queuedOrders.map((entry) => (
              <div
                key={entry.clientKey}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm"
              >
                <div>
                  <span className="font-semibold">{entry.tableLabel}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {formatShortTime(entry.createdAt)} ·{' '}
                    {entry.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                  </span>
                </div>
                <Badge variant={entry.status === 'failed' ? 'destructive' : 'accent'}>
                  {entry.status === 'syncing'
                    ? 'Đang gửi'
                    : entry.status === 'failed'
                      ? 'Lỗi gửi'
                      : 'Chưa gửi'}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Open unpaid orders quick strip (click to edit) */}
      {openOrders.length > 0 ? (
        <div className="flex items-center gap-2 overflow-x-auto pb-1" aria-label="Đơn đang mở">
          <span className="shrink-0 text-xs font-semibold text-muted-foreground">
            Đơn đang mở ({openOrders.length}):
          </span>
          {openOrders.slice(0, 10).map((order) => {
            const isEditingThis = editingOrder?.id === order.id;
            return (
              <button
                key={order.id}
                type="button"
                data-testid={`open-order-${order.id}`}
                onClick={() => loadOrderIntoEditMode(order)}
                className={cn(
                  'inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors',
                  isEditingThis
                    ? 'border-accent bg-accent text-on-accent'
                    : 'border-border bg-card text-foreground hover:border-primary hover:bg-muted',
                )}
              >
                <span>{order.tableLabel || 'Mang đi'}</span>
                <span className="opacity-75">#{shortOrderCode(order.id)}</span>
                <span className="tabular-nums">{formatVnd(order.totalVnd)}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Main 2-column POS workspace */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        {/* Left: Sticky Search + Category Chips + Auto-fill Menu Grid */}
        <section aria-label="Danh sách món" className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="sticky top-0 z-20 flex flex-col gap-2.5 bg-background/95 pt-1 pb-2 backdrop-blur-xs">
            {/* Search bar with '/' shortcut & Enter-to-add */}
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchInput.trim()) {
                    const firstActive = visibleItems.find((i) => i.isActive);
                    if (firstActive) {
                      e.preventDefault();
                      handleAddItem(firstActive);
                    }
                  } else if (e.key === 'Escape') {
                    setSearchInput('');
                  }
                }}
                placeholder="Tìm món nhanh (nhấn / để tìm, Enter thêm món đầu tiên)..."
                aria-label="Tìm món"
                className="flex min-h-11 w-full rounded-lg border border-border bg-card py-2 pl-10 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              />
              {searchInput ? (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label="Xóa từ khóa tìm món"
                  className="absolute top-1/2 right-2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            {/* Large sticky category chips */}
            <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Nhóm món">
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategoryId === 'all'}
                onClick={() => setSelectedCategoryId('all')}
                className={cn(
                  'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors',
                  selectedCategoryId === 'all'
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-border bg-card text-foreground hover:bg-muted',
                )}
              >
                Tất cả ({allItems.length})
              </button>

              {Object.keys(popularCounts).length > 0 ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedCategoryId === 'popular'}
                  onClick={() => setSelectedCategoryId('popular')}
                  className={cn(
                    'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors',
                    selectedCategoryId === 'popular'
                      ? 'border-primary bg-primary text-on-primary'
                      : 'border-border bg-card text-foreground hover:bg-muted',
                  )}
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Bán chạy
                </button>
              ) : null}

              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedCategoryId === cat.id}
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={cn(
                    'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors',
                    selectedCategoryId === cat.id
                      ? 'border-primary bg-primary text-on-primary'
                      : 'border-border bg-card text-foreground hover:bg-muted',
                  )}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          {/* Menu Grid */}
          {menuQuery.isLoading && allItems.length === 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(195px,1fr))]">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="ui-skeleton h-60 w-full rounded-xl" />
              ))}
            </div>
          ) : visibleItems.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-muted-foreground">
                {searchInput.trim()
                  ? `Không tìm thấy món phù hợp với "${searchInput.trim()}".`
                  : 'Chưa có món nào khả dụng.'}
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(195px,1fr))]">
              {visibleItems.map((item) => (
                <OrderMenuCard
                  key={item.id}
                  item={item}
                  cartQty={cartQtyByItemId.get(item.id) ?? 0}
                  isPopular={(popularCounts[item.id] ?? 0) >= 2}
                  onAdd={handleAddItem}
                  onAdjustQty={handleCardAdjustQty}
                  onOpenOptions={(target) => {
                    setOptionsItem(target);
                    setOptionsNote('');
                  }}
                />
              ))}
            </div>
          )}
        </section>

        {/* Right: Desktop Sticky Cart Panel (390-420px, independent scroll) */}
        <aside className="hidden lg:sticky lg:top-4 lg:block lg:h-[calc(100dvh-2rem)] lg:w-[390px] lg:shrink-0 xl:w-[420px]">
          <OrderCartPanel {...cartPanelProps} />
        </aside>
      </div>

      {/* Tablet / Mobile Sticky Bottom Summary Bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 px-4 py-3 shadow-lg backdrop-blur-xs lg:hidden">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="flex min-h-11 flex-1 items-center gap-3 text-left"
          >
            <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary">
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              {cartCount > 0 ? (
                <span className="absolute -top-1.5 -right-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold text-on-accent">
                  {cartCount}
                </span>
              ) : null}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-muted-foreground">
                {editingOrder
                  ? `Đang sửa #${shortOrderCode(editingOrder.id)} · ${tableLabel}`
                  : `${tableLabel} · ${cartCount} món`}
              </p>
              <p className="text-lg font-extrabold tabular-nums text-foreground">
                {formatVnd(cartTotalVnd)}
              </p>
            </div>
          </button>

          <Button
            type="button"
            size="lg"
            className="min-h-12 shrink-0 px-5 font-bold"
            onClick={() => setMobileDrawerOpen(true)}
          >
            {editingOrder ? 'Xem & Lưu' : 'Giỏ hàng'}
          </Button>
        </div>
      </div>

      {/* Tablet / Mobile Bottom Cart Drawer (mounted only when open) */}
      {mobileDrawerOpen ? (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Giỏ hàng"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div
            className="h-[85dvh] w-full overflow-hidden rounded-t-2xl bg-card"
            onClick={(e) => e.stopPropagation()}
          >
            <OrderCartPanel
              {...cartPanelProps}
              onCloseDrawer={() => setMobileDrawerOpen(false)}
            />
          </div>
        </div>
      ) : null}

      {/* Card Long-Press / Options Modal (Size/Note + Instant Sold-out toggle) */}
      {optionsItem ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Tùy chọn món ${optionsItem.name}`}
          onClick={() => setOptionsItem(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-foreground">{optionsItem.name}</h3>
                <p className="text-sm font-bold text-accent">{formatVnd(optionsItem.priceVnd)}</p>
              </div>
              <button
                type="button"
                aria-label="Đóng tùy chọn"
                onClick={() => setOptionsItem(null)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg hover:bg-muted"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {optionsItem.isActive ? (
              <div className="mt-4 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Thêm nhanh kèm ghi chú / Size / Topping
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_NOTE_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() =>
                        setOptionsNote((prev) =>
                          prev.toLowerCase().includes(chip.toLowerCase())
                            ? prev
                            : prev.trim()
                              ? `${prev.trim()}, ${chip}`
                              : chip,
                        )
                      }
                      className="min-h-10 rounded-full border border-border bg-background px-3 text-xs font-semibold hover:border-primary hover:bg-muted"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
                <Input
                  placeholder="Ghi chú riêng (vd: ít đường, thêm kem cheese)..."
                  value={optionsNote}
                  onChange={(e) => setOptionsNote(e.target.value)}
                  className="min-h-11"
                />
                <Button
                  type="button"
                  className="min-h-11 w-full"
                  onClick={() => {
                    handleAddItem(optionsItem, optionsNote);
                    setOptionsItem(null);
                  }}
                >
                  Thêm vào giỏ
                </Button>
              </div>
            ) : null}

            <div className="mt-4 border-t border-border pt-4">
              <Button
                type="button"
                variant={optionsItem.isActive ? 'destructive' : 'outline'}
                className="min-h-11 w-full"
                disabled={togglingSoldOutId === optionsItem.id}
                onClick={() => void handleToggleSoldOut(optionsItem)}
              >
                {optionsItem.isActive ? (
                  <>
                    <Ban className="h-4 w-4" aria-hidden="true" />
                    Đánh dấu Hết món (tức thì mọi thiết bị)
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Mở bán lại món này
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </PageContainer>
  );
}
