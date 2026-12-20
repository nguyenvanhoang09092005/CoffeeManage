import { useQuery } from '@tanstack/react-query';
import { Minus, Plus, RefreshCw, Send, Trash2, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as z from 'zod/v4-mini';
import { useAuth } from '../auth/auth-context';
import { useRealtimeDomain } from '../realtime/RealtimeProvider';
import { PosNavTabs } from '../components/PosNavTabs';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { PageContainer } from '../layouts/PageLayout';
import { buildCloudinaryMenuUrl } from '../features/operations/cloudinary-url';
import { formatShortTime, formatVnd } from '../features/operations/format';
import type { QueuedOrderEntry } from '../features/operations/offline-store';
import { useOperations } from '../features/operations/operations-context';
import type { MenuCategory, MenuItem } from '../features/operations/types';

interface CartLine {
  item: MenuItem;
  qty: number;
  note: string;
}

const TABLE_PRESETS = [
  'Mang đi',
  'Bàn 1',
  'Bàn 2',
  'Bàn 3',
  'Bàn 4',
  'Bàn 5',
  'Bàn 6',
  'Bàn 7',
  'Bàn 8',
];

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

export default function OrderPage() {
  const { state } = useAuth();
  const { client, offlineStore } = useOperations();
  const branchId = state.profile?.branchId ?? '';

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [tableLabel, setTableLabel] = useState<string>('Mang đi');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [draftClientKey, setDraftClientKey] = useState<string>(() => createClientKey());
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
          client.listMenuItems(branchId, false),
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
          if (nextStatus === 'unsent') break;
        }
      }
      await refreshQueue();
      if (syncedCount > 0) {
        setStatusMessage({
          kind: 'success',
          text: `Đã đồng bộ ${syncedCount} đơn hàng chờ gửi.`,
        });
      }
    } finally {
      syncingRef.current = false;
      setIsSyncingQueue(false);
    }
  }, [branchId, client, offlineStore, refreshQueue]);

  useEffect(() => {
    void refreshQueue();
  }, [refreshQueue]);

  useRealtimeDomain('ops', undefined, Boolean(branchId));

  const refetchMenuRef = useRef(menuQuery.refetch);
  refetchMenuRef.current = menuQuery.refetch;

  useEffect(() => {
    function handleOnline() {
      setIsOnline(true);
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

  const categories = menuQuery.data?.categories ?? [];
  const allItems = useMemo(() => menuQuery.data?.items ?? [], [menuQuery.data?.items]);

  const visibleItems = useMemo(() => {
    if (selectedCategoryId === 'all') return allItems;
    return allItems.filter((item) => item.categoryId === selectedCategoryId);
  }, [allItems, selectedCategoryId]);

  const cartTotalVnd = useMemo(
    () => cart.reduce((sum, line) => sum + line.item.priceVnd * line.qty, 0),
    [cart],
  );
  const cartCount = useMemo(() => cart.reduce((sum, line) => sum + line.qty, 0), [cart]);

  function addToCart(item: MenuItem) {
    setStatusMessage(null);
    setCart((prev) => {
      const idx = prev.findIndex((line) => line.item.id === item.id);
      if (idx === -1) {
        return [...prev, { item, qty: 1, note: '' }];
      }
      return prev.map((line, i) =>
        i === idx ? { ...line, qty: Math.min(99, line.qty + 1) } : line,
      );
    });
  }

  function updateQty(menuItemId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((line) =>
          line.item.id === menuItemId ? { ...line, qty: line.qty + delta } : line,
        )
        .filter((line) => line.qty > 0),
    );
  }

  function updateNote(menuItemId: string, note: string) {
    setCart((prev) =>
      prev.map((line) =>
        line.item.id === menuItemId ? { ...line, note: note.slice(0, 200) } : line,
      ),
    );
  }

  async function handleSubmitOrder() {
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

    try {
      const offlineNow = !isOnline || (typeof navigator !== 'undefined' && !navigator.onLine);
      if (offlineNow) {
        await offlineStore.enqueueOrder({
          clientKey: currentKey,
          branchId,
          tableLabel: parsed.data.tableLabel,
          items: cart.map((line) => ({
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
        setDraftClientKey(createClientKey());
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
        items: parsed.data.items,
      });

      setCart([]);
      setDraftClientKey(createClientKey());
      setStatusMessage({
        kind: 'success',
        text: `Đã gửi đơn ${submitted.tableLabel ?? tableLabel} (${formatVnd(submitted.totalVnd)}) tới quầy pha chế.`,
      });
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await offlineStore.enqueueOrder({
          clientKey: currentKey,
          branchId,
          tableLabel: parsed.data.tableLabel,
          items: cart.map((line) => ({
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
        setDraftClientKey(createClientKey());
        setStatusMessage({
          kind: 'warning',
          text: 'Mất kết nối khi gửi — đơn đã lưu trạng thái Chưa gửi.',
        });
      } else {
        // Keep draftClientKey so user retry stays idempotent
        setStatusMessage({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Không thể gửi đơn.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <PageContainer className="pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PosNavTabs />
        <div className="flex items-center gap-2">
          {!isOnline || usingOfflineCache ? (
            <Badge variant="accent" className="gap-1">
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              Chế độ offline
            </Badge>
          ) : null}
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

      {statusMessage ? (
        <Alert variant={statusMessage.kind === 'error' ? 'destructive' : 'default'}>
          <AlertDescription>{statusMessage.text}</AlertDescription>
        </Alert>
      ) : null}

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

      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Nhóm món">
        <Button
          type="button"
          size="sm"
          variant={selectedCategoryId === 'all' ? 'default' : 'outline'}
          onClick={() => setSelectedCategoryId('all')}
        >
          Tất cả ({allItems.length})
        </Button>
        {categories.map((cat) => (
          <Button
            key={cat.id}
            type="button"
            size="sm"
            variant={selectedCategoryId === cat.id ? 'default' : 'outline'}
            onClick={() => setSelectedCategoryId(cat.id)}
          >
            {cat.name}
          </Button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section aria-label="Danh sách món" className="lg:col-span-2">
          {menuQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">Đang tải thực đơn...</p>
          ) : visibleItems.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center text-sm text-muted-foreground">
                Chưa có món nào khả dụng.
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {visibleItems.map((item) => {
                const inCart = cart.find((line) => line.item.id === item.id);
                const imgSrc = buildCloudinaryMenuUrl(item.imageUrl, 320);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => addToCart(item)}
                    className="flex min-h-28 flex-col justify-between rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary active:bg-muted"
                  >
                    <div className="flex items-start justify-between gap-2">
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={item.name}
                          width={48}
                          height={48}
                          loading="lazy"
                          decoding="async"
                          className="h-12 w-12 rounded-lg object-cover"
                        />
                      ) : null}
                      {inCart ? (
                        <Badge variant="accent" className="ml-auto">
                          x{inCart.qty}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="mt-2">
                      <p className="line-clamp-2 text-sm font-semibold text-foreground">
                        {item.name}
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-accent">
                        {formatVnd(item.priceVnd)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <Card className="h-fit">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center justify-between text-base">
              <span>Giỏ hàng ({cartCount})</span>
              {cart.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="inline-flex min-h-9 items-center gap-1 rounded px-2 text-xs font-medium text-destructive hover:bg-muted"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Xóa
                </button>
              ) : null}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn bàn hoặc mang đi">
              {TABLE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTableLabel(preset)}
                  className={`min-h-10 rounded-lg border px-2.5 text-xs font-medium ${
                    tableLabel === preset
                      ? 'border-primary bg-primary text-on-primary'
                      : 'border-border bg-card text-foreground hover:bg-muted'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            {cart.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Chạm món bên trái để thêm vào đơn.
              </p>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {cart.map((line) => (
                  <li
                    key={line.item.id}
                    className="flex flex-col gap-1.5 rounded-lg border border-border p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{line.item.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatVnd(line.item.priceVnd * line.qty)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Giảm ${line.item.name}`}
                          onClick={() => updateQty(line.item.id, -1)}
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <span className="w-6 text-center text-sm font-semibold">{line.qty}</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Tăng ${line.item.name}`}
                          onClick={() => updateQty(line.item.id, 1)}
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                    <Input
                      aria-label={`Ghi chú cho ${line.item.name}`}
                      placeholder="Ghi chú (ít đường, ít đá...)"
                      value={line.note}
                      onChange={(e) => updateNote(line.item.id, e.target.value)}
                      className="h-9 text-xs"
                    />
                  </li>
                ))}
              </ul>
            )}

            <div className="border-t border-border pt-3">
              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Tạm tính ({tableLabel})</span>
                <span className="text-base font-bold">{formatVnd(cartTotalVnd)}</span>
              </div>
              <Button
                type="button"
                className="w-full"
                size="lg"
                disabled={cart.length === 0 || isSubmitting}
                onClick={() => void handleSubmitOrder()}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {isSubmitting ? 'Đang gửi...' : `Gửi đơn (${tableLabel})`}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
