import type { PayrollStatus } from './types';

/** Tiền là số nguyên VND; hiển thị nhóm nghìn bằng dấu chấm. */
export function formatVnd(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const grouped = Math.abs(Math.trunc(amount))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${grouped} ₫`;
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} giờ` : `${h} giờ ${m} phút`;
}

export const STATUS_LABEL: Record<PayrollStatus, string> = {
  draft: 'Nháp',
  reviewed: 'Đã rà giờ công',
  approved: 'Đã duyệt',
  locked: 'Đã khóa',
};
