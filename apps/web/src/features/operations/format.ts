import type { CashShiftStatus, OrderItemStatus, OrderStatus } from './types';

const VND_FORMATTER = new Intl.NumberFormat('vi-VN');

export function formatVnd(amount: number): string {
  const safeInt = Number.isFinite(amount) ? Math.trunc(amount) : 0;
  return `${VND_FORMATTER.format(safeInt)} ₫`;
}

export function formatVietnamTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  open: 'Nháp',
  sent: 'Mới gửi',
  preparing: 'Đang pha',
  ready: 'Sẵn sàng',
  served: 'Đã phục vụ',
  paid: 'Đã thanh toán',
  void: 'Đã hủy',
};

export const ORDER_ITEM_STATUS_LABELS: Record<OrderItemStatus, string> = {
  new: 'Mới',
  preparing: 'Đang pha',
  ready: 'Sẵn sàng',
  served: 'Đã phục vụ',
  cancelled: 'Đã hủy',
};

export const CASH_SHIFT_STATUS_LABELS: Record<CashShiftStatus, string> = {
  open: 'Đang mở',
  closed: 'Đã chốt khớp',
  pending_approval: 'Chờ quản lý duyệt',
  approved: 'Quản lý đã duyệt',
};

export function shortOrderCode(orderId: string): string {
  return orderId.replace(/-/g, '').slice(0, 8).toUpperCase();
}

const CATEGORY_GRADIENTS = [
  'from-amber-900/15 via-amber-700/10 to-stone-900/10 dark:from-amber-500/20 dark:via-amber-900/20 dark:to-stone-900/40',
  'from-emerald-900/15 via-teal-700/10 to-stone-900/10 dark:from-emerald-500/20 dark:via-teal-900/20 dark:to-stone-900/40',
  'from-rose-900/15 via-orange-700/10 to-stone-900/10 dark:from-rose-500/20 dark:via-orange-900/20 dark:to-stone-900/40',
  'from-sky-900/15 via-cyan-700/10 to-stone-900/10 dark:from-sky-500/20 dark:via-cyan-900/20 dark:to-stone-900/40',
  'from-stone-800/15 via-amber-800/10 to-stone-900/10 dark:from-stone-600/25 dark:via-amber-900/20 dark:to-stone-900/40',
  'from-orange-900/15 via-yellow-700/10 to-stone-900/10 dark:from-orange-500/20 dark:via-yellow-900/20 dark:to-stone-900/40',
] as const;

export function getCategoryGradient(category: string | null): string {
  if (!category) return CATEGORY_GRADIENTS[0];
  let hash = 0;
  for (let i = 0; i < category.length; i += 1) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_GRADIENTS[hash % CATEGORY_GRADIENTS.length] ?? CATEGORY_GRADIENTS[0];
}
