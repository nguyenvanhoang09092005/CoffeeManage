import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, CheckCircle2, Flame, XCircle } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth/auth-context';
import { PosNavTabs } from '../components/PosNavTabs';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { PageContainer } from '../layouts/PageLayout';
import {
  formatShortTime,
  formatVnd,
  ORDER_STATUS_LABELS,
  shortOrderCode,
} from '../features/operations/format';
import { useOperations } from '../features/operations/operations-context';
import { mergeOrderEvent, mergeOrdersByUpdatedAt } from '../features/operations/order-merge';
import type { OrderRecord, OrderStatus } from '../features/operations/types';
import { useRealtimeDomain, useRealtimeManager } from '../realtime/RealtimeProvider';

const KDS_STATUSES: OrderStatus[] = ['sent', 'preparing', 'ready'];

function playOrderChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // Ignore autoplay / unsupported AudioContext in headless browsers
  }
}

function getNextKdsAction(status: OrderStatus): { to: OrderStatus; label: string } | null {
  switch (status) {
    case 'sent':
      return { to: 'preparing', label: 'Bắt đầu pha' };
    case 'preparing':
      return { to: 'ready', label: 'Sẵn sàng' };
    case 'ready':
      return { to: 'served', label: 'Đã phục vụ' };
    default:
      return null;
  }
}

function sortKdsOrders(orders: OrderRecord[]): OrderRecord[] {
  const rank: Record<string, number> = { sent: 0, preparing: 1, ready: 2 };
  return [...orders].sort((a, b) => {
    const rDiff = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
    if (rDiff !== 0) return rDiff;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export default function KdsPage() {
  const { state } = useAuth();
  const { client } = useOperations();
  const queryClient = useQueryClient();
  const realtimeManager = useRealtimeManager();
  const branchId = state.profile?.branchId ?? '';
  const isManagerUp = state.profile?.role === 'manager' || state.profile?.role === 'admin';

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [chimeCount, setChimeCount] = useState(0);
  const [voidingOrderId, setVoidingOrderId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seenSentIdsRef = useRef<Set<string>>(new Set());
  const initialLoadedRef = useRef(false);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const queryKey = useMemo(() => ['kds-orders', branchId] as const, [branchId]);

  const ordersQuery = useQuery<OrderRecord[]>({
    queryKey,
    enabled: Boolean(branchId),
    queryFn: async () => {
      const rows = await client.listOrders(branchId, KDS_STATUSES);
      let newSentCount = 0;
      for (const row of rows) {
        if (row.status === 'sent' && !seenSentIdsRef.current.has(row.id)) {
          seenSentIdsRef.current.add(row.id);
          if (initialLoadedRef.current) {
            newSentCount += 1;
          }
        }
      }
      initialLoadedRef.current = true;
      if (newSentCount > 0) {
        setChimeCount((c) => c + newSentCount);
        if (soundEnabledRef.current) {
          playOrderChime();
        }
      }
      const current = queryClient.getQueryData<OrderRecord[]>(queryKey) ?? [];
      return sortKdsOrders(mergeOrdersByUpdatedAt(current, rows));
    },
  });

  // Centralized Realtime subscription (active when Supabase RealtimeManager is present)
  useRealtimeDomain('ops', undefined, Boolean(branchId));

  // Fallback for mock-client unit tests without a live Supabase RealtimeManager
  useEffect(() => {
    if (!branchId || realtimeManager) return;
    const unsubscribe = client.subscribeBranchOrders(branchId, (event) => {
      const incoming = event.order;
      const isNewSentOrder =
        event.eventType !== 'DELETE' &&
        incoming.status === 'sent' &&
        !seenSentIdsRef.current.has(incoming.id);

      if (isNewSentOrder) {
        seenSentIdsRef.current.add(incoming.id);
        setChimeCount((c) => c + 1);
        if (soundEnabledRef.current) {
          playOrderChime();
        }
      }

      queryClient.setQueryData<OrderRecord[]>(queryKey, (current = []) => {
        const merged = mergeOrderEvent(current, incoming, event.eventType === 'DELETE');
        return sortKdsOrders(merged.filter((order) => KDS_STATUSES.includes(order.status)));
      });
    });

    return unsubscribe;
  }, [branchId, client, queryClient, queryKey, realtimeManager]);

  const advanceMutation = useMutation({
    mutationFn: ({ orderId, to, reason }: { orderId: string; to: OrderStatus; reason?: string }) =>
      client.advanceOrder(orderId, to, reason),
    onSuccess: (updated) => {
      setErrorMsg(null);
      setVoidingOrderId(null);
      setVoidReason('');
      queryClient.setQueryData<OrderRecord[]>(queryKey, (current = []) =>
        sortKdsOrders(mergeOrderEvent(current, updated).filter((order) => KDS_STATUSES.includes(order.status))),
      );
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
    },
  });

  const orders = ordersQuery.data ?? [];

  return (
    <PageContainer size="full">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PosNavTabs />
        <div className="flex items-center gap-2">
          {chimeCount > 0 ? (
            <Badge variant="accent" data-testid="kds-chime-indicator">
              Đơn mới ({chimeCount})
            </Badge>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSoundEnabled((prev) => !prev)}
          >
            {soundEnabled ? (
              <>
                <Bell className="h-4 w-4" aria-hidden="true" />
                Chuông bật
              </>
            ) : (
              <>
                <BellOff className="h-4 w-4" aria-hidden="true" />
                Chuông tắt
              </>
            )}
          </Button>
        </div>
      </div>

      {errorMsg ? (
        <Alert variant="destructive">
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      ) : null}

      {!branchId || ordersQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">Đang kết nối quầy pha chế...</p>
      ) : orders.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <Flame className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">Chưa có đơn cần pha chế</p>
            <p className="text-xs text-muted-foreground">
              Đơn mới từ nhân viên order sẽ hiện ngay tại đây theo thời gian thực.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {orders.map((order) => {
            const nextAction = getNextKdsAction(order.status);
            const isVoiding = voidingOrderId === order.id;

            return (
              <Card
                key={order.id}
                data-testid={`kds-order-${order.id}`}
                className={order.status === 'sent' ? 'border-accent shadow-sm' : ''}
              >
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center justify-between gap-2 text-lg">
                    <span className="truncate">
                      {order.tableLabel || 'Mang đi'} · #{shortOrderCode(order.id)}
                    </span>
                    <Badge variant={order.status === 'sent' ? 'accent' : 'outline'}>
                      {ORDER_STATUS_LABELS[order.status]}
                    </Badge>
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    {formatShortTime(order.createdAt)} · {formatVnd(order.totalVnd)}
                  </p>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <ul className="flex flex-col gap-2 text-base">
                    {order.items.map((item) => (
                      <li key={item.id} className="flex flex-col rounded-lg bg-muted/40 px-3 py-2">
                        <span className="font-semibold">
                          {item.qty}× {item.menuItemName ?? item.menuItemId.slice(0, 8)}
                        </span>
                        {item.note ? (
                          <span className="text-sm font-medium text-accent">Ghi chú: {item.note}</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>

                  <div className="flex flex-col gap-2 pt-1">
                    {nextAction ? (
                      <Button
                        type="button"
                        disabled={advanceMutation.isPending}
                        onClick={() =>
                          advanceMutation.mutate({ orderId: order.id, to: nextAction.to })
                        }
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        {nextAction.label}
                      </Button>
                    ) : null}

                    {isManagerUp ? (
                      isVoiding ? (
                        <div className="flex flex-col gap-2 rounded-lg border border-destructive/40 p-2">
                          <Input
                            aria-label="Lý do hủy đơn"
                            placeholder="Nhập lý do hủy (≥3 ký tự)"
                            value={voidReason}
                            onChange={(e) => setVoidReason(e.target.value)}
                          />
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              className="flex-1"
                              disabled={
                                voidReason.trim().length < 3 || advanceMutation.isPending
                              }
                              onClick={() =>
                                advanceMutation.mutate({
                                  orderId: order.id,
                                  to: 'void',
                                  reason: voidReason.trim(),
                                })
                              }
                            >
                              Xác nhận hủy
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setVoidingOrderId(null);
                                setVoidReason('');
                              }}
                            >
                              Đóng
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setVoidingOrderId(order.id);
                            setVoidReason('');
                          }}
                        >
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                          Hủy đơn
                        </Button>
                      )
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </PageContainer>
  );
}
