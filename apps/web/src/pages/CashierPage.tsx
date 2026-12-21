import { useWakeLock } from '../features/workspaces/use-wake-lock';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, CheckCircle2, Lock, Printer, QrCode, RotateCcw, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import * as z from 'zod/v4-mini';
import { useAuth } from '../auth/auth-context';
import { useRealtimeDomain } from '../realtime/RealtimeProvider';
import { PosNavTabs } from '../components/PosNavTabs';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { ReceiptPrintView } from '../components/ReceiptPrintView';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { PageContainer } from '../layouts/PageLayout';
import {
  CASH_SHIFT_STATUS_LABELS,
  formatShortTime,
  formatVnd,
  shortOrderCode,
} from '../features/operations/format';
import { useOperations } from '../features/operations/operations-context';
import type {
  CashShiftRecord,
  InvoiceRecord,
  OrderRecord,
  PaymentMethod,
  PaymentRecord,
} from '../features/operations/types';
import { buildVietQrPayload } from '../features/operations/vietqr';
import { mergeOrdersByUpdatedAt } from '../features/operations/order-merge';
import { TablePicker } from '../features/floorplan/TablePicker';
import { useTableBoard } from '../features/floorplan/use-floorplan';

const VndAmountSchema = z.coerce
  .number()
  .check(
    z.int('Số tiền phải là số nguyên VND'),
    z.gte(0, 'Số tiền không được âm'),
    z.lte(500_000_000, 'Số tiền quá lớn'),
  );

// Default VietQR merchant config (can be overridden by env in future)
const DEFAULT_VIETQR_BANK_BIN = '970415';
const DEFAULT_VIETQR_ACCOUNT = '113366668888';

export default function CashierPage() {
  useWakeLock();
  const { state } = useAuth();
  const { client, invoiceProvider } = useOperations();
  const queryClient = useQueryClient();
  const branchId = state.profile?.branchId ?? '';
  const isManagerUp = state.profile?.role === 'manager' || state.profile?.role === 'admin';

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [cashTenderedRaw, setCashTenderedRaw] = useState('');
  const [transferRef, setTransferRef] = useState('');
  const [receiptState, setReceiptState] = useState<{
    order: OrderRecord;
    payment: PaymentRecord | null;
    invoice: InvoiceRecord | null;
  } | null>(null);

  const [openingFloatRaw, setOpeningFloatRaw] = useState('500000');
  const [countedCashRaw, setCountedCashRaw] = useState('');
  const [closeNote, setCloseNote] = useState('');
  const [approvalNotes, setApprovalNotes] = useState<Record<string, string>>({});
  const [refundOrderId, setRefundOrderId] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );

  const ordersQuery = useQuery<OrderRecord[]>({
    queryKey: ['cashier-orders', branchId],
    enabled: Boolean(branchId),
    queryFn: async () => {
      const rows = await client.listOrders(branchId, ['served', 'paid']);
      const current = queryClient.getQueryData<OrderRecord[]>(['cashier-orders', branchId]) ?? [];
      return mergeOrdersByUpdatedAt(current, rows);
    },
  });

  const paymentsQuery = useQuery<PaymentRecord[]>({
    queryKey: ['cashier-payments', branchId],
    enabled: Boolean(branchId),
    queryFn: () => client.listPayments(branchId),
  });

  const invoicesQuery = useQuery<InvoiceRecord[]>({
    queryKey: ['cashier-invoices', branchId],
    enabled: Boolean(branchId),
    queryFn: () => client.listInvoices(branchId),
  });

  const shiftsQuery = useQuery<CashShiftRecord[]>({
    queryKey: ['cash-shifts', branchId],
    enabled: Boolean(branchId),
    queryFn: () => client.listCashShifts(branchId),
  });

  useRealtimeDomain('ops', undefined, Boolean(branchId));

  async function refreshCashierData() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['cashier-orders', branchId] }),
      queryClient.invalidateQueries({ queryKey: ['cashier-payments', branchId] }),
      queryClient.invalidateQueries({ queryKey: ['cashier-invoices', branchId] }),
      queryClient.invalidateQueries({ queryKey: ['cash-shifts', branchId] }),
    ]);
  }

  const orders = useMemo(() => ordersQuery.data ?? [], [ordersQuery.data]);
  const servedOrders = useMemo(() => orders.filter((o) => o.status === 'served'), [orders]);
  const paidOrders = useMemo(() => orders.filter((o) => o.status === 'paid'), [orders]);
  const servedUpdatedAt = ordersQuery.dataUpdatedAt;
  const tableBoard = useTableBoard(branchId, servedOrders, servedUpdatedAt);
  const shifts = useMemo(() => shiftsQuery.data ?? [], [shiftsQuery.data]);
  const activeShift = useMemo(() => shifts.find((s) => s.status === 'open') ?? null, [shifts]);

  const paymentByOrderId = useMemo(() => {
    const map = new Map<string, PaymentRecord>();
    for (const p of paymentsQuery.data ?? []) {
      if (p.status === 'completed' && !map.has(p.orderId)) {
        map.set(p.orderId, p);
      }
    }
    return map;
  }, [paymentsQuery.data]);

  const invoiceByOrderId = useMemo(() => {
    const map = new Map<string, InvoiceRecord>();
    for (const inv of invoicesQuery.data ?? []) {
      map.set(inv.orderId, inv);
    }
    return map;
  }, [invoicesQuery.data]);

  const selectedOrder = selectedTableId
    ? servedOrders.find((order) => order.tableId === selectedTableId || (!order.tableId && order.tableLabel === tableBoard.snapshot?.tables.find((table) => table.id === selectedTableId)?.name)) ?? null
    : servedOrders.find((o) => o.id === selectedOrderId) ?? servedOrders[0] ?? null;

  const selectedOrderKeyId = selectedOrder?.id ?? null;
  const paymentIdempotencyKey = useMemo(() => {
    if (!selectedOrderKeyId) return null;
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return null;
  }, [selectedOrderKeyId]);

  const cashTenderedInt = useMemo(() => {
    const parsed = Number.parseInt(cashTenderedRaw, 10);
    return Number.isNaN(parsed) ? 0 : parsed;
  }, [cashTenderedRaw]);

  const changeVnd = selectedOrder ? cashTenderedInt - selectedOrder.totalVnd : 0;

  const vietQrPayload = useMemo(() => {
    if (!selectedOrder) return '';
    return buildVietQrPayload({
      bankBin: DEFAULT_VIETQR_BANK_BIN,
      accountNumber: DEFAULT_VIETQR_ACCOUNT,
      amountVnd: selectedOrder.totalVnd,
      description: `CAFE ${shortOrderCode(selectedOrder.id)}`,
    });
  }, [selectedOrder]);

  const payMutation = useMutation({
    mutationFn: async (order: OrderRecord) => {
      if (!navigator.onLine) throw new Error('Cần kết nối mạng để thanh toán.');
      if (paymentMethod === 'cash') {
        if (!activeShift) {
          throw new Error('Chưa mở ca két. Vui lòng mở ca két trước khi thu tiền mặt.');
        }
        const parsedCash = VndAmountSchema.safeParse(cashTenderedRaw);
        if (!parsedCash.success || parsedCash.data < order.totalVnd) {
          throw new Error('Tiền khách đưa phải lớn hơn hoặc bằng tổng đơn.');
        }
      }

      const { order: paidOrder, payment } = await client.payAndCompleteOrder({
        orderId: order.id,
        method: paymentMethod,
        cashTenderedVnd: paymentMethod === 'cash' ? cashTenderedInt : null,
        transferRef: paymentMethod === 'vietqr' ? transferRef.trim() || null : null,
        cashShiftId: paymentMethod === 'cash' ? activeShift?.id ?? null : null,
        idempotencyKey: paymentIdempotencyKey,
      });

      const issued = await invoiceProvider.issueInvoice({
        orderId: paidOrder.id,
        branchId: paidOrder.branchId,
        totalVnd: paidOrder.totalVnd,
        items: paidOrder.items.map((item) => ({
          name: item.menuItemName ?? item.menuItemId,
          qty: item.qty,
          unitPriceVnd: item.unitPriceVnd,
        })),
      });

      const savedInvoice = await client.saveInvoiceResult({
        orderId: paidOrder.id,
        provider: issued.provider,
        invoiceNumber: issued.invoiceNumber,
        lookupCode: issued.lookupCode,
        status: issued.status,
        providerPayload: issued.providerPayload,
        errorMessage: issued.errorMessage ?? null,
      });

      return { order: paidOrder, payment, invoice: savedInvoice };
    },
    onSuccess: async (result) => {
      setCashTenderedRaw('');
      setTransferRef('');
      setSelectedOrderId(null);
      setSelectedTableId(null);
      if (client.broadcastBranchEvent && result.order.tableLabel) {
        void client.broadcastBranchEvent(branchId, {
          type: 'table_status', branchId, tableKey: result.order.tableLabel.trim().toLocaleLowerCase(), tableId: result.order.tableId ?? null, orderId: result.order.id,
          status: result.order.status, totalVnd: result.order.totalVnd, createdAt: result.order.createdAt, updatedAt: result.order.updatedAt,
        });
      }
      setReceiptState(result);
      setFeedback({
        kind: 'success',
        text: `Thanh toán thành công đơn #${shortOrderCode(result.order.id)} · HĐ ${result.invoice.invoiceNumber ?? ''}`,
      });
      await refreshCashierData();
    },
    onError: (err: Error) => {
      setFeedback({ kind: 'error', text: err.message });
    },
  });

  const openShiftMutation = useMutation({
    mutationFn: () => {
      const parsed = VndAmountSchema.safeParse(openingFloatRaw);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Tiền đầu ca không hợp lệ.');
      return client.openCashShift(parsed.data);
    },
    onSuccess: async () => {
      setFeedback({ kind: 'success', text: 'Đã mở ca két.' });
      await refreshCashierData();
    },
    onError: (err: Error) => setFeedback({ kind: 'error', text: err.message }),
  });

  const closeShiftMutation = useMutation({
    mutationFn: (shiftId: string) => {
      const parsed = VndAmountSchema.safeParse(countedCashRaw);
      if (!parsed.success) throw new Error('Nhập số tiền đếm thực tế hợp lệ (VND).');
      return client.closeCashShift(shiftId, parsed.data, closeNote.trim() || undefined);
    },
    onSuccess: async (closed) => {
      setCountedCashRaw('');
      setCloseNote('');
      setFeedback({
        kind: 'success',
        text:
          closed.status === 'pending_approval'
            ? `Đã đóng ca két — lệch ${formatVnd(closed.varianceVnd ?? 0)}, chờ quản lý duyệt.`
            : 'Đã đóng ca két khớp tiền.',
      });
      await refreshCashierData();
    },
    onError: (err: Error) => setFeedback({ kind: 'error', text: err.message }),
  });

  const approveShiftMutation = useMutation({
    mutationFn: (shiftId: string) =>
      client.approveCashShift(shiftId, approvalNotes[shiftId]?.trim() || undefined),
    onSuccess: async () => {
      setFeedback({ kind: 'success', text: 'Đã duyệt chênh lệch ca két.' });
      await refreshCashierData();
    },
    onError: (err: Error) => setFeedback({ kind: 'error', text: err.message }),
  });

  const refundMutation = useMutation({
    mutationFn: ({ orderId, reason }: { orderId: string; reason: string }) =>
      client.advanceOrder(orderId, 'void', reason),
    onSuccess: async (voided) => {
      setRefundOrderId(null);
      setRefundReason('');
      setFeedback({
        kind: 'success',
        text: `Đã hoàn tiền/hủy đơn #${shortOrderCode(voided.id)}.`,
      });
      await refreshCashierData();
    },
    onError: (err: Error) => setFeedback({ kind: 'error', text: err.message }),
  });

  return (
    <PageContainer size="full" className="gap-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <PosNavTabs />
        {activeShift ? (
          <Badge variant="default" className="gap-1">
            <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
            Ca két đang mở · Đầu ca {formatVnd(activeShift.openingFloatVnd)}
          </Badge>
        ) : (
          <Badge variant="outline">Chưa mở ca két</Badge>
        )}
      </div>

      {feedback ? (
        <Alert
          className="no-print"
          variant={feedback.kind === 'error' ? 'destructive' : 'default'}
        >
          <AlertDescription>{feedback.text}</AlertDescription>
        </Alert>
      ) : null}

      {receiptState ? (
        <ReceiptPrintView
          order={receiptState.order}
          payment={receiptState.payment}
          invoice={receiptState.invoice}
          onClose={() => setReceiptState(null)}
        />
      ) : null}

      {tableBoard.snapshot?.tables.length ? (
        <Card className="no-print">
          <CardContent className="p-3 sm:p-4">
            <TablePicker
              snapshot={tableBoard.snapshot}
              statusByTableId={tableBoard.statusByTableId}
              selectedTableId={selectedTableId}
              compact
              title="Chọn bàn cần thanh toán"
              onSelect={(table) => {
                setSelectedTableId(table.id);
                setSelectedOrderId(servedOrders.find((order) => order.tableId === table.id || (!order.tableId && order.tableLabel === table.name))?.id ?? null);
                setCashTenderedRaw(String(servedOrders.find((order) => order.tableId === table.id || (!order.tableId && order.tableLabel === table.name))?.totalVnd ?? ''));
              }}
            />
          </CardContent>
        </Card>
      ) : null}

      <div className="no-print grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">
              Đơn chờ thanh toán ({servedOrders.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {servedOrders.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Không có đơn nào ở trạng thái Đã phục vụ cần thu tiền.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {servedOrders.map((order) => (
                    <Button
                      key={order.id}
                      type="button"
                      size="sm"
                      variant={selectedOrder?.id === order.id ? 'default' : 'outline'}
                      onClick={() => {
                        setSelectedOrderId(order.id);
                        setSelectedTableId(order.tableId ?? null);
                        setCashTenderedRaw(String(order.totalVnd));
                      }}
                    >
                      {order.tableLabel || 'Mang đi'} · {formatVnd(order.totalVnd)}
                    </Button>
                  ))}
                </div>

                {selectedOrder ? (
                  <div className="flex flex-col gap-4 rounded-xl border border-border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                      <div>
                        <p className="text-base font-bold">
                          {selectedOrder.tableLabel || 'Mang đi'} · #
                          {shortOrderCode(selectedOrder.id)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {selectedOrder.items
                            .map((i) => `${i.qty}× ${i.menuItemName ?? i.menuItemId.slice(0, 8)}`)
                            .join(', ')}
                        </p>
                      </div>
                      <p className="text-lg font-bold text-accent">
                        {formatVnd(selectedOrder.totalVnd)}
                      </p>
                    </div>

                    <div className="flex gap-2" role="group" aria-label="Phương thức thanh toán">
                      <Button
                        type="button"
                        variant={paymentMethod === 'cash' ? 'default' : 'outline'}
                        className="flex-1"
                        onClick={() => setPaymentMethod('cash')}
                      >
                        <Banknote className="h-4 w-4" aria-hidden="true" />
                        Tiền mặt
                      </Button>
                      <Button
                        type="button"
                        variant={paymentMethod === 'vietqr' ? 'default' : 'outline'}
                        className="flex-1"
                        onClick={() => setPaymentMethod('vietqr')}
                      >
                        <QrCode className="h-4 w-4" aria-hidden="true" />
                        Chuyển khoản VietQR
                      </Button>
                    </div>

                    {paymentMethod === 'cash' ? (
                      <div className="flex flex-col gap-3">
                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="cash-tendered">Tiền khách đưa (VND)</Label>
                          <Input
                            id="cash-tendered"
                            type="number"
                            min={selectedOrder.totalVnd}
                            step={1000}
                            placeholder={String(selectedOrder.totalVnd)}
                            value={cashTenderedRaw}
                            onChange={(e) => setCashTenderedRaw(e.target.value)}
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {[selectedOrder.totalVnd, 50_000, 100_000, 200_000, 500_000].map(
                            (preset) => (
                              <Button
                                key={preset}
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setCashTenderedRaw(String(preset))}
                              >
                                {formatVnd(preset)}
                              </Button>
                            ),
                          )}
                        </div>
                        {!activeShift ? (
                          <Alert variant="destructive" data-testid="cash-shift-required-alert">
                            <AlertDescription>
                              Chưa mở ca két — vui lòng mở ca két ở mục Quản lý ca két trước khi
                              thu tiền mặt (chuyển khoản VietQR vẫn thanh toán được).
                            </AlertDescription>
                          </Alert>
                        ) : null}
                        <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-sm">
                          <span>Tiền thừa trả khách:</span>
                          <span
                            data-testid="cash-change-vnd"
                            className={`text-base font-bold ${
                              changeVnd < 0 ? 'text-destructive' : 'text-foreground'
                            }`}
                          >
                            {changeVnd >= 0 ? formatVnd(changeVnd) : 'Chưa đủ tiền'}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-muted/30 p-4">
                        <QrCodeSvg
                          value={vietQrPayload}
                          size={168}
                          label={`Mã VietQR đơn ${shortOrderCode(selectedOrder.id)}`}
                        />
                        <div className="text-center text-xs text-muted-foreground">
                          <p className="font-semibold text-foreground">
                            Số tiền: {formatVnd(selectedOrder.totalVnd)}
                          </p>
                          <p>
                            STK: {DEFAULT_VIETQR_ACCOUNT} (BIN {DEFAULT_VIETQR_BANK_BIN})
                          </p>
                          <p>Nội dung: CAFE {shortOrderCode(selectedOrder.id)}</p>
                        </div>
                        <div className="w-full">
                          <Label htmlFor="transfer-ref">Mã tham chiếu giao dịch (tùy chọn)</Label>
                          <Input
                            id="transfer-ref"
                            placeholder="vd: FT2612180001"
                            value={transferRef}
                            onChange={(e) => setTransferRef(e.target.value)}
                          />
                        </div>
                      </div>
                    )}

                    <Button
                      type="button"
                      size="lg"
                      disabled={
                        payMutation.isPending ||
                        (paymentMethod === 'cash' && (!activeShift || changeVnd < 0))
                      }
                      onClick={() => payMutation.mutate(selectedOrder)}
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {paymentMethod === 'cash'
                        ? 'Xác nhận thu tiền mặt & xuất HĐ'
                        : 'Xác nhận đã nhận tiền VietQR & xuất HĐ'}
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Quản lý ca két</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {activeShift ? (
              <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
                <p className="text-sm font-semibold">
                  Đóng ca két (mở lúc {formatShortTime(activeShift.openedAt)})
                </p>
                <p className="text-xs text-muted-foreground">
                  Tiền đầu ca: {formatVnd(activeShift.openingFloatVnd)}
                </p>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="counted-cash">Tiền mặt đếm thực tế (VND)</Label>
                  <Input
                    id="counted-cash"
                    type="number"
                    min={0}
                    placeholder="Nhập tổng tiền trong két"
                    value={countedCashRaw}
                    onChange={(e) => setCountedCashRaw(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="close-note">Ghi chú đóng ca</Label>
                  <Input
                    id="close-note"
                    placeholder="Lý do nếu có chênh lệch"
                    value={closeNote}
                    onChange={(e) => setCloseNote(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  disabled={closeShiftMutation.isPending || countedCashRaw.trim() === ''}
                  onClick={() => closeShiftMutation.mutate(activeShift.id)}
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  Đóng ca két
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
                <p className="text-sm font-semibold">Mở ca két mới</p>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="opening-float">Tiền đầu ca (VND)</Label>
                  <Input
                    id="opening-float"
                    type="number"
                    min={0}
                    step={10000}
                    value={openingFloatRaw}
                    onChange={(e) => setOpeningFloatRaw(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  disabled={openShiftMutation.isPending}
                  onClick={() => openShiftMutation.mutate()}
                >
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                  Mở ca két
                </Button>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Lịch sử ca két gần đây
              </p>
              {shifts.length === 0 ? (
                <p className="text-xs text-muted-foreground">Chưa có ca két nào.</p>
              ) : (
                shifts.slice(0, 6).map((shift) => (
                  <div
                    key={shift.id}
                    className="flex flex-col gap-2 rounded-lg border border-border p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        Đầu ca: {formatVnd(shift.openingFloatVnd)}
                      </span>
                      <Badge
                        variant={
                          shift.status === 'pending_approval' ? 'destructive' : 'outline'
                        }
                      >
                        {CASH_SHIFT_STATUS_LABELS[shift.status]}
                      </Badge>
                    </div>
                    {shift.expectedCashVnd !== null && shift.countedCashVnd !== null ? (
                      <p className="text-muted-foreground">
                        Dự kiến {formatVnd(shift.expectedCashVnd)} · Đếm{' '}
                        {formatVnd(shift.countedCashVnd)} · Lệch{' '}
                        <strong>{formatVnd(shift.varianceVnd ?? 0)}</strong>
                      </p>
                    ) : null}
                    {shift.status === 'pending_approval' && isManagerUp ? (
                      <div className="flex flex-col gap-1.5 pt-1">
                        <Input
                          aria-label={`Ghi chú duyệt ca ${shift.id}`}
                          placeholder="Ghi chú duyệt chênh lệch"
                          value={approvalNotes[shift.id] ?? ''}
                          onChange={(e) =>
                            setApprovalNotes((prev) => ({
                              ...prev,
                              [shift.id]: e.target.value,
                            }))
                          }
                          className="h-9 text-xs"
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={approveShiftMutation.isPending}
                          onClick={() => approveShiftMutation.mutate(shift.id)}
                        >
                          Duyệt chênh lệch
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="no-print">
        <CardHeader>
          <CardTitle className="text-base">Đơn đã thanh toán ({paidOrders.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {paidOrders.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có đơn đã thanh toán.</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {paidOrders.map((order) => {
                const payment = paymentByOrderId.get(order.id) ?? null;
                const invoice = invoiceByOrderId.get(order.id) ?? null;
                const isRefunding = refundOrderId === order.id;

                return (
                  <li
                    key={order.id}
                    className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="text-sm">
                      <p className="font-semibold">
                        {order.tableLabel || 'Mang đi'} · #{shortOrderCode(order.id)} ·{' '}
                        {formatVnd(order.totalVnd)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {payment?.method === 'vietqr' ? 'VietQR' : 'Tiền mặt'}
                        {invoice?.invoiceNumber ? ` · HĐ: ${invoice.invoiceNumber}` : ''}
                        {invoice?.lookupCode ? ` · Tra cứu: ${invoice.lookupCode}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setReceiptState({ order, payment, invoice })}
                      >
                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                        In bill
                      </Button>
                      {isManagerUp ? (
                        isRefunding ? (
                          <div className="flex items-center gap-1.5">
                            <Input
                              aria-label="Lý do hoàn tiền"
                              placeholder="Lý do hoàn tiền (≥3 ký tự)"
                              value={refundReason}
                              onChange={(e) => setRefundReason(e.target.value)}
                              className="h-9 w-48 text-xs"
                            />
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              disabled={
                                refundReason.trim().length < 3 || refundMutation.isPending
                              }
                              onClick={() =>
                                refundMutation.mutate({
                                  orderId: order.id,
                                  reason: refundReason.trim(),
                                })
                              }
                            >
                              Xác nhận
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setRefundOrderId(order.id);
                              setRefundReason('');
                            }}
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Hoàn tiền
                          </Button>
                        )
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
