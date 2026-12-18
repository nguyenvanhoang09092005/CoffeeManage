import {
  BarChart3,
  Boxes,
  CalendarDays,
  Clock,
  Coffee,
  LayoutDashboard,
  ReceiptText,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { AppRole } from '../auth/types';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

export const STAFF_TABS: NavItem[] = [
  { to: '/staff/order', label: 'Order', icon: Coffee },
  { to: '/staff/shifts', label: 'Ca của tôi', icon: CalendarDays },
  { to: '/staff/attendance', label: 'Chấm công', icon: Clock },
  { to: '/staff/payslips', label: 'Phiếu lương', icon: ReceiptText },
];

export const MANAGER_NAV: NavItem[] = [
  { to: '/manager/overview', label: 'Tổng quan', icon: LayoutDashboard },
  { to: '/manager/schedule', label: 'Lịch & Ca', icon: CalendarDays },
  { to: '/manager/inventory', label: 'Kho', icon: Boxes },
  { to: '/manager/reports', label: 'Báo cáo', icon: BarChart3 },
];

export const ADMIN_NAV: NavItem[] = [
  { to: '/admin/overview', label: 'Tổng quan', icon: LayoutDashboard },
  { to: '/admin/users', label: 'Nhân sự', icon: Users },
  { to: '/admin/payroll', label: 'Lương', icon: Wallet },
  { to: '/admin/reports', label: 'Báo cáo', icon: BarChart3 },
];

export function getPrimaryNavForRole(role: AppRole): NavItem[] {
  switch (role) {
    case 'admin':
      return ADMIN_NAV;
    case 'manager':
      return MANAGER_NAV;
    case 'staff':
      return STAFF_TABS;
  }
}

export function getSidebarNavForRole(role: AppRole): NavItem[] {
  if (role === 'admin') {
    return [
      ...ADMIN_NAV,
      { to: '/manager/schedule', label: 'Lịch & Ca', icon: CalendarDays },
      { to: '/manager/inventory', label: 'Kho', icon: Boxes },
      { to: '/staff/order', label: 'Order', icon: Coffee },
    ];
  }
  if (role === 'manager') {
    return [...MANAGER_NAV, { to: '/staff/order', label: 'Order', icon: Coffee }];
  }
  return [];
}
