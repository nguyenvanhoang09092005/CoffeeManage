import type { CashShiftStatus, OrderStatus } from './types';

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

export const CASH_SHIFT_STATUS_LABELS: Record<CashShiftStatus, string> = {
  open: 'Đang mở',
  closed: 'Đã chốt khớp',
  pending_approval: 'Chờ quản lý duyệt',
  approved: 'Quản lý đã duyệt',
};

export function shortOrderCode(orderId: string): string {
  return orderId.replace(/-/g, '').slice(0, 8).toUpperCase();
}
