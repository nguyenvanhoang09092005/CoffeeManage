import { BarChart3, Boxes, Building2, CalendarDays, Clock, Coffee, CreditCard, Flame, LayoutGrid, History, LayoutDashboard, ReceiptText, Settings, ShieldCheck, Users, UtensilsCrossed, Wallet, Bell, Smartphone, UserCircle2, type LucideIcon } from 'lucide-react';
import type { AppRole } from '../auth/types';
import { getRoleRoutes, type RoleModule } from '../router/role-routes';
export interface NavItem {
    to: string;
    label: string;
    icon: LucideIcon;
}
const icons: Record<RoleModule, LucideIcon> = { overview: LayoutDashboard, order: Coffee, kds: Flame, cashier: CreditCard, menu: UtensilsCrossed, floorplan: LayoutGrid, users: Users, schedule: CalendarDays, attendance: Clock, payroll: Wallet, inventory: Boxes, reports: BarChart3, branches: Building2, settings: Settings, audit: History, privacy: ShieldCheck, notifications: Bell, account: UserCircle2, devices: Smartphone };
export function getSidebarNavForRole(role: AppRole): NavItem[] {
    return getRoleRoutes(role).map(r => ({ to: r.path, label: role === 'staff' && r.module === 'payroll' ? 'Phiếu lương' : role === 'staff' && r.module === 'schedule' ? 'Ca của tôi' : r.label, icon: r.module === 'payroll' && role === 'staff' ? ReceiptText : icons[r.module] }));
}
export function getPrimaryNavForRole(role: AppRole): NavItem[] {
    const keys: RoleModule[] = role === 'staff' ? ['overview', 'order', 'schedule', 'attendance'] : role === 'manager' ? ['overview', 'order', 'schedule', 'reports'] : ['overview', 'users', 'payroll', 'reports'];
    return keys.map(k => getSidebarNavForRole(role).find(n => n.to === getRoleRoutes(role).find(r => r.module === k)?.path)!);
}
export const getDrawerNavForRole = getSidebarNavForRole;
export const STAFF_TABS = getPrimaryNavForRole('staff');
export const MANAGER_NAV = getPrimaryNavForRole('manager');
export const ADMIN_NAV = getPrimaryNavForRole('admin');
export function filterPositionNav(items: NavItem[], role: AppRole, position?: string): NavItem[] { return role === 'staff' ? items.filter(i => (i.to !== '/staff/kds' || position === 'barista') && (i.to !== '/staff/cashier' || position === 'cashier')) : items; }
