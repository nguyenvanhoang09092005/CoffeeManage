import {
  ArrowLeftRight,
  Minus,
  Pencil,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { cn } from '../../../lib/utils';
import {
  formatVnd,
  ORDER_ITEM_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  shortOrderCode,
} from '../format';
import type { MenuItem, OrderItemStatus, OrderRecord } from '../types';

export const QUICK_NOTE_CHIPS = [
  'Ít đường',
  'Không đường',
  'Ít đá',
  'Đá riêng',
  'Size L',
  'Thêm trân châu',
] as const;

export const CANCEL_REASON_PRESETS = [
  'Khách đổi ý',
  'Làm sai món',
  'Hết nguyên liệu',
] as const;

export interface OrderCartLine {
  lineKey: string;
  orderItemId?: string;
  item: MenuItem;
  qty: number;
  originalQty?: number;
  note: string;
  originalNote?: string;
  status: OrderItemStatus | 'draft';
}

export interface PendingReasonAction {
  kind: 'remove' | 'decrease' | 'replace';
  line: OrderCartLine;
  newMenuItem?: MenuItem;
}

export interface OrderCartPanelProps {
  tablePresets: readonly string[];
  tableLabel: string;
  openOrdersByTable: Map<string, OrderRecord>;
  editingOrder: OrderRecord | null;
  cart: OrderCartLine[];
  allActiveMenuItems: MenuItem[];
  isManagerUp: boolean;
  isSubmitting: boolean;
  kdsEnabled: boolean;
  onSelectTable: (table: string) => void;
  onExitEditMode: () => void;
  onClearCart: () => void;
  onUpdateQty: (lineKey: string, delta: number) => void;
  onUpdateNote: (lineKey: string, note: string) => void;
  onRemoveLine: (lineKey: string, reason?: string) => void;
  onReplaceLine: (lineKey: string, newItem: MenuItem, reason?: string) => void;
  onDecreaseWithReason: (lineKey: string, reason: string) => void;
  onSubmit: () => void;
  onCloseDrawer?: () => void;
}

export function OrderCartPanel({
  tablePresets,
  tableLabel,
  openOrdersByTable,
  editingOrder,
  cart,
  allActiveMenuItems,
  isManagerUp,
  isSubmitting,
  kdsEnabled,
  onSelectTable,
  onExitEditMode,
  onClearCart,
  onUpdateQty,
  onUpdateNote,
  onRemoveLine,
  onReplaceLine,
  onDecreaseWithReason,
  onSubmit,
  onCloseDrawer,
}: OrderCartPanelProps) {
  const [replacingLineKey, setReplacingLineKey] = useState<string | null>(null);
  const [pendingReason, setPendingReason] = useState<PendingReasonAction | null>(null);
  const [reasonText, setReasonText] = useState('');

  const cartCount = cart.reduce((sum, line) => sum + line.qty, 0);
  const cartTotalVnd = cart.reduce((sum, line) => sum + line.item.priceVnd * line.qty, 0);

  function needsReasonForLine(line: OrderCartLine): boolean {
    return (
      Boolean(line.orderItemId) &&
      (line.status === 'preparing' || line.status === 'ready' || line.status === 'served')
    );
  }

  function needsManagerForLine(line: OrderCartLine): boolean {
    return Boolean(line.orderItemId) && (line.status === 'ready' || line.status === 'served');
  }

  function handleRequestRemove(line: OrderCartLine) {
    if (needsReasonForLine(line)) {
      setPendingReason({ kind: 'remove', line });
      setReasonText('');
      return;
    }
    onRemoveLine(line.lineKey);
  }

  function handleRequestDecrease(line: OrderCartLine) {
    if (line.qty <= 1) {
      handleRequestRemove(line);
      return;
    }
    if (needsReasonForLine(line) && line.originalQty !== undefined && line.qty - 1 < line.originalQty) {
      setPendingReason({ kind: 'decrease', line });
      setReasonText('');
      return;
    }
    onUpdateQty(line.lineKey, -1);
  }

  function handleSelectReplacement(line: OrderCartLine, newItem: MenuItem) {
    setReplacingLineKey(null);
    if (needsReasonForLine(line)) {
      setPendingReason({ kind: 'replace', line, newMenuItem: newItem });
      setReasonText('');
      return;
    }
    onReplaceLine(line.lineKey, newItem);
  }

  function handleConfirmReason() {
    if (!pendingReason) return;
    const trimmed = reasonText.trim();
    if (trimmed.length < 3) return;
    if (pendingReason.kind === 'remove') {
      onRemoveLine(pendingReason.line.lineKey, trimmed);
    } else if (pendingReason.kind === 'decrease') {
      onDecreaseWithReason(pendingReason.line.lineKey, trimmed);
    } else if (pendingReason.kind === 'replace' && pendingReason.newMenuItem) {
      onReplaceLine(pendingReason.line.lineKey, pendingReason.newMenuItem, trimmed);
    }
    setPendingReason(null);
    setReasonText('');
  }

  function appendQuickNote(line: OrderCartLine, chip: string) {
    const current = line.note.trim();
    if (current.toLowerCase().includes(chip.toLowerCase())) return;
    const next = current ? `${current}, ${chip}` : chip;
    onUpdateNote(line.lineKey, next);
  }

  return (
    <div className="flex h-full flex-col rounded-xl border border-border bg-card shadow-xs">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-foreground">
              {editingOrder
                ? `Đang chỉnh sửa đơn #${shortOrderCode(editingOrder.id)}`
                : `Giỏ hàng (${cartCount})`}
            </h2>
            {editingOrder ? (
              <Badge variant="accent" className="shrink-0">
                v{editingOrder.version ?? 1}
              </Badge>
            ) : null}
          </div>
          {editingOrder ? (
            <p className="text-xs text-muted-foreground">
              {ORDER_STATUS_LABELS[editingOrder.status]} · {cartCount} món
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          {editingOrder ? (
            <Button type="button" variant="outline" size="sm" onClick={onExitEditMode}>
              Đơn mới
            </Button>
          ) : cart.length > 0 ? (
            <button
              type="button"
              onClick={onClearCart}
              className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-destructive hover:bg-muted"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Xóa hết
            </button>
          ) : null}
          {onCloseDrawer ? (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label="Đóng giỏ hàng"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border text-foreground hover:bg-muted"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Table selection (keep preset buttons as requested) */}
      <div className="border-b border-border px-4 py-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn bàn hoặc mang đi">
          {tablePresets.map((preset) => {
            const hasOpen = openOrdersByTable.has(preset);
            const isSelected = tableLabel === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onSelectTable(preset)}
                className={cn(
                  'relative inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors',
                  isSelected
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-border bg-card text-foreground hover:bg-muted',
                )}
              >
                <span>{preset}</span>
                {hasOpen ? (
                  <span
                    aria-label={`${preset} đang có đơn mở`}
                    className={cn(
                      'h-2 w-2 rounded-full',
                      isSelected ? 'bg-amber-300' : 'bg-accent',
                    )}
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Reason confirmation panel when cancelling/decreasing/replacing preparing+ items */}
      {pendingReason ? (
        <div
          data-testid="edit-reason-panel"
          className="border-b border-destructive/40 bg-destructive/5 px-4 py-3"
        >
          <p className="text-sm font-semibold text-foreground">
            {pendingReason.kind === 'replace'
              ? `Lý do đổi "${pendingReason.line.item.name}" → "${pendingReason.newMenuItem?.name}"`
              : `Lý do ${pendingReason.kind === 'remove' ? 'hủy' : 'giảm'} "${pendingReason.line.item.name}"`}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Món đang ở trạng thái <strong>{ORDER_ITEM_STATUS_LABELS[pendingReason.line.status as OrderItemStatus]}</strong>. Bắt buộc ghi nhận lý do để cảnh báo KDS và lưu nhật ký.
          </p>
          {needsManagerForLine(pendingReason.line) && !isManagerUp ? (
            <div className="mt-2 rounded-lg border border-destructive/40 bg-card p-2.5 text-xs text-destructive">
              Món đã xong/đã phục vụ cần quyền Quản lý hoặc Admin để hủy/đổi.
            </div>
          ) : (
            <>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {CANCEL_REASON_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setReasonText(preset)}
                    className={cn(
                      'min-h-9 rounded-full border px-2.5 text-xs font-medium',
                      reasonText === preset
                        ? 'border-destructive bg-destructive text-on-destructive'
                        : 'border-border bg-card hover:bg-muted',
                    )}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <Input
                aria-label="Nhập lý do hủy hoặc đổi món"
                placeholder="Nhập lý do (tối thiểu 3 ký tự)..."
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                className="mt-2 h-10 text-sm"
              />
            </>
          )}
          <div className="mt-2 flex gap-2">
            {!(needsManagerForLine(pendingReason.line) && !isManagerUp) ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={reasonText.trim().length < 3}
                onClick={handleConfirmReason}
              >
                Xác nhận
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setPendingReason(null);
                setReasonText('');
              }}
            >
              Đóng
            </Button>
          </div>
        </div>
      ) : null}

      {/* Scrollable cart items */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {cart.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center text-sm text-muted-foreground">
            <p className="font-medium text-foreground">Chưa có món trong giỏ</p>
            <p className="mt-1 text-xs">Chạm vào thẻ món bên trái hoặc nhấn / để tìm nhanh.</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {cart.map((line) => {
              const isReplacing = replacingLineKey === line.lineKey;
              const isLockedForStaff = needsManagerForLine(line) && !isManagerUp;
              return (
                <li
                  key={line.lineKey}
                  className="flex flex-col gap-2 rounded-xl border border-border bg-background/40 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-base font-bold leading-snug text-foreground">
                          {line.item.name}
                        </p>
                        {line.status !== 'draft' ? (
                          <Badge
                            variant={line.status === 'new' ? 'accent' : 'outline'}
                            className="text-[11px]"
                          >
                            {ORDER_ITEM_STATUS_LABELS[line.status]}
                          </Badge>
                        ) : editingOrder ? (
                          <Badge variant="accent" className="text-[11px]">
                            Mới thêm
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-sm font-semibold tabular-nums text-accent">
                        {formatVnd(line.item.priceVnd * line.qty)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Giảm ${line.item.name}`}
                        onClick={() => handleRequestDecrease(line)}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted"
                      >
                        <Minus className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <span className="w-7 text-center text-base font-bold tabular-nums">
                        {line.qty}
                      </span>
                      <button
                        type="button"
                        aria-label={`Tăng ${line.item.name}`}
                        onClick={() => onUpdateQty(line.lineKey, 1)}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Quick actions: Swap item + Remove */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {editingOrder ? (
                      <button
                        type="button"
                        disabled={isLockedForStaff}
                        onClick={() =>
                          setReplacingLineKey((prev) => (prev === line.lineKey ? null : line.lineKey))
                        }
                        className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-45"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                        Đổi món
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={isLockedForStaff}
                      onClick={() => handleRequestRemove(line)}
                      aria-label={`Xóa ${line.item.name}`}
                      className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-destructive hover:bg-muted disabled:opacity-45"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Xóa
                    </button>
                  </div>

                  {/* Swap item picker */}
                  {isReplacing ? (
                    <div className="rounded-lg border border-accent/50 bg-card p-2">
                      <p className="mb-1.5 text-xs font-semibold text-foreground">
                        Chọn món thay thế cho {line.item.name}:
                      </p>
                      <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                        {allActiveMenuItems
                          .filter((m) => m.id !== line.item.id)
                          .map((candidate) => (
                            <button
                              key={candidate.id}
                              type="button"
                              onClick={() => handleSelectReplacement(line, candidate)}
                              className="min-h-9 rounded-md border border-border bg-background px-2.5 text-xs font-medium hover:border-primary hover:bg-muted"
                            >
                              {candidate.name} ({formatVnd(candidate.priceVnd)})
                            </button>
                          ))}
                      </div>
                    </div>
                  ) : null}

                  {/* Quick note chips */}
                  <div className="flex flex-wrap gap-1">
                    {QUICK_NOTE_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => appendQuickNote(line, chip)}
                        className="min-h-8 rounded-full border border-border bg-card px-2.5 text-[11px] font-medium text-muted-foreground hover:border-primary hover:text-foreground"
                      >
                        + {chip}
                      </button>
                    ))}
                  </div>

                  <Input
                    aria-label={`Ghi chú cho ${line.item.name}`}
                    placeholder="Ghi chú (ít đường, ít đá, topping...)"
                    value={line.note}
                    onChange={(e) => onUpdateNote(line.lineKey, e.target.value)}
                    className="h-10 text-xs"
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Footer: Total + Submit CTA */}
      <div className="border-t border-border px-4 py-3">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-sm font-medium text-muted-foreground">
            Tạm tính ({tableLabel})
          </span>
          <span className="text-xl font-extrabold tabular-nums text-foreground">
            {formatVnd(cartTotalVnd)}
          </span>
        </div>
        <Button
          type="button"
          className="min-h-12 w-full text-base font-bold"
          size="lg"
          disabled={cart.length === 0 || isSubmitting}
          onClick={onSubmit}
        >
          {editingOrder ? (
            <>
              <Pencil className="h-4 w-4" aria-hidden="true" />
              {isSubmitting
                ? 'Đang lưu...'
                : `Lưu thay đổi đơn #${shortOrderCode(editingOrder.id)}`}
            </>
          ) : (
            <>
              <Send className="h-4 w-4" aria-hidden="true" />
              {isSubmitting
                ? 'Đang gửi...'
                : kdsEnabled
                  ? `Gửi đơn (${tableLabel})`
                  : `Tạo đơn sẵn sàng (${tableLabel})`}
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
