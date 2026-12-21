import { lazy } from 'react';
import { attachRoutePrefetchListener, createRoutePrefetcher } from './route-prefetch';

export type PreloadableComponent<T> = T & {
  preload: () => Promise<{ default: T }>;
};

export function lazyWithPreload<T>(loader: () => Promise<{ default: T }>): PreloadableComponent<T> {
  let promise: Promise<{ default: T }> | undefined;
  const load = () => {
    promise ??= loader();
    return promise;
  };
  const component = lazy(load as Parameters<typeof lazy>[0]) as unknown as PreloadableComponent<T>;
  component.preload = load;
  return component;
}

export const MfaPage = lazyWithPreload(() => import('../pages/MfaPage'));
export const InstallPwaPage = lazyWithPreload(() => import('../pages/InstallPwaPage'));
export const AuthConfirmPage = lazyWithPreload(() => import('../pages/AuthConfirmPage'));

import { getRoleRoutes } from './role-routes';
import type { ComponentType } from 'react';
export const rolePages: Record<string, PreloadableComponent<ComponentType>> = {
  '/staff/overview': lazyWithPreload(() => import('../pages/staff/OverviewPage')),
  '/staff/order': lazyWithPreload(() => import('../pages/staff/OrderPage')),
  '/staff/kds': lazyWithPreload(() => import('../pages/staff/KdsPage')),
  '/staff/cashier': lazyWithPreload(() => import('../pages/staff/CashierPage')),
  '/staff/menu': lazyWithPreload(() => import('../pages/staff/MenuPage')),
  '/staff/floorplan': lazyWithPreload(() => import('../pages/staff/FloorplanPage')),
  '/staff/users': lazyWithPreload(() => import('../pages/staff/UsersPage')),
  '/staff/shifts': lazyWithPreload(() => import('../pages/staff/SchedulePage')),
  '/staff/attendance': lazyWithPreload(() => import('../pages/staff/AttendancePage')),
  '/staff/payslips': lazyWithPreload(() => import('../pages/staff/PayrollPage')),
  '/staff/inventory': lazyWithPreload(() => import('../pages/staff/InventoryPage')),
  '/staff/settings': lazyWithPreload(() => import('../pages/staff/SettingsPage')),
  '/staff/privacy': lazyWithPreload(() => import('../pages/staff/PrivacyPage')),
  '/staff/notifications': lazyWithPreload(() => import('../pages/staff/NotificationsPage')),
  '/staff/account': lazyWithPreload(() => import('../pages/staff/AccountPage')),
  '/staff/devices': lazyWithPreload(() => import('../pages/staff/DevicesPage')),
  '/manager/overview': lazyWithPreload(() => import('../pages/manager/OverviewPage')),
  '/manager/order': lazyWithPreload(() => import('../pages/manager/OrderPage')),
  '/manager/kds': lazyWithPreload(() => import('../pages/manager/KdsPage')),
  '/manager/cashier': lazyWithPreload(() => import('../pages/manager/CashierPage')),
  '/manager/menu': lazyWithPreload(() => import('../pages/manager/MenuPage')),
  '/manager/floorplan': lazyWithPreload(() => import('../pages/manager/FloorplanPage')),
  '/manager/users': lazyWithPreload(() => import('../pages/manager/UsersPage')),
  '/manager/schedule': lazyWithPreload(() => import('../pages/manager/SchedulePage')),
  '/manager/attendance': lazyWithPreload(() => import('../pages/manager/AttendancePage')),
  '/manager/payroll': lazyWithPreload(() => import('../pages/manager/PayrollPage')),
  '/manager/inventory': lazyWithPreload(() => import('../pages/manager/InventoryPage')),
  '/manager/reports': lazyWithPreload(() => import('../pages/manager/ReportsPage')),
  '/manager/branches': lazyWithPreload(() => import('../pages/manager/BranchesPage')),
  '/manager/settings': lazyWithPreload(() => import('../pages/manager/SettingsPage')),
  '/manager/audit': lazyWithPreload(() => import('../pages/manager/AuditPage')),
  '/manager/privacy': lazyWithPreload(() => import('../pages/manager/PrivacyPage')),
  '/manager/notifications': lazyWithPreload(() => import('../pages/manager/NotificationsPage')),
  '/manager/account': lazyWithPreload(() => import('../pages/manager/AccountPage')),
  '/manager/devices': lazyWithPreload(() => import('../pages/manager/DevicesPage')),
  '/admin/overview': lazyWithPreload(() => import('../pages/admin/OverviewPage')),
  '/admin/order': lazyWithPreload(() => import('../pages/admin/OrderPage')),
  '/admin/kds': lazyWithPreload(() => import('../pages/admin/KdsPage')),
  '/admin/cashier': lazyWithPreload(() => import('../pages/admin/CashierPage')),
  '/admin/menu': lazyWithPreload(() => import('../pages/admin/MenuPage')),
  '/admin/floorplan': lazyWithPreload(() => import('../pages/admin/FloorplanPage')),
  '/admin/users': lazyWithPreload(() => import('../pages/admin/UsersPage')),
  '/admin/schedule': lazyWithPreload(() => import('../pages/admin/SchedulePage')),
  '/admin/attendance': lazyWithPreload(() => import('../pages/admin/AttendancePage')),
  '/admin/payroll': lazyWithPreload(() => import('../pages/admin/PayrollPage')),
  '/admin/inventory': lazyWithPreload(() => import('../pages/admin/InventoryPage')),
  '/admin/reports': lazyWithPreload(() => import('../pages/admin/ReportsPage')),
  '/admin/branches': lazyWithPreload(() => import('../pages/admin/BranchesPage')),
  '/admin/settings': lazyWithPreload(() => import('../pages/admin/SettingsPage')),
  '/admin/audit': lazyWithPreload(() => import('../pages/admin/AuditPage')),
  '/admin/privacy': lazyWithPreload(() => import('../pages/admin/PrivacyPage')),
  '/admin/notifications': lazyWithPreload(() => import('../pages/admin/NotificationsPage')),
  '/admin/account': lazyWithPreload(() => import('../pages/admin/AccountPage')),
  '/admin/devices': lazyWithPreload(() => import('../pages/admin/DevicesPage')),
};
export const prefetchRoute = createRoutePrefetcher(Object.fromEntries(['staff','manager','admin'].flatMap(role => getRoleRoutes(role as import('../auth/types').AppRole)).map(r => [r.path, rolePages[r.path]!.preload])));
attachRoutePrefetchListener(prefetchRoute);
