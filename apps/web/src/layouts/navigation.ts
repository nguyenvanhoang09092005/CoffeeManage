import {
  BarChart3,
  Boxes,
  Building2,
  CalendarDays,
  Clock,
  Coffee,
  CreditCard,
  Flame,
  LayoutGrid,
  History,
  LayoutDashboard,
  ReceiptText,
  Settings,
  ShieldCheck,
  Users,
  UtensilsCrossed,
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
      { to: '/admin/branches', label: 'Chi nhánh', icon: Building2 },
      { to: '/admin/settings', label: 'Cài đặt', icon: Settings },
      { to: '/admin/audit', label: 'Nhật ký Audit', icon: History },
      { to: '/manager/attendance', label: 'Chấm công', icon: Clock },
      { to: '/manager/menu', label: 'Thực đơn', icon: UtensilsCrossed },
      { to: '/manager/floorplan', label: 'Sơ đồ bàn', icon: LayoutGrid },
      { to: '/manager/schedule', label: 'Lịch & Ca', icon: CalendarDays },
      { to: '/manager/inventory', label: 'Kho', icon: Boxes },
      { to: '/staff/order', label: 'Order', icon: Coffee },
      { to: '/staff/kds', label: 'Pha chế (KDS)', icon: Flame },
      { to: '/staff/cashier', label: 'Thu ngân', icon: CreditCard },
      { to: '/admin/privacy', label: 'Pháp lý dữ liệu', icon: ShieldCheck },
      { to: '/privacy', label: 'Quyền riêng tư', icon: ShieldCheck },
    ];
  }
  if (role === 'manager') {
    return [
      ...MANAGER_NAV,
      { to: '/manager/users', label: 'Nhân sự', icon: Users },
      { to: '/manager/attendance', label: 'Chấm công', icon: Clock },
      { to: '/manager/menu', label: 'Thực đơn', icon: UtensilsCrossed },
      { to: '/manager/floorplan', label: 'Sơ đồ bàn', icon: LayoutGrid },
      { to: '/staff/order', label: 'Order', icon: Coffee },
      { to: '/staff/kds', label: 'Pha chế (KDS)', icon: Flame },
      { to: '/staff/cashier', label: 'Thu ngân', icon: CreditCard },
      { to: '/privacy', label: 'Quyền riêng tư', icon: ShieldCheck },
    ];
  }
  return [];
}

export function getDrawerNavForRole(role: AppRole): NavItem[] {
  if (role === 'staff') {
    return [
      ...STAFF_TABS,
      { to: '/staff/kds', label: 'Pha chế (KDS)', icon: Flame },
      { to: '/staff/cashier', label: 'Thu ngân', icon: CreditCard },
      { to: '/staff/inventory', label: 'Kho', icon: Boxes },
      { to: '/privacy', label: 'Quyền riêng tư', icon: ShieldCheck },
    ];
  }
  return getSidebarNavForRole(role);
}
