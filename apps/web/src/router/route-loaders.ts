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

export const LoginPage = lazyWithPreload(() => import('../pages/LoginPage'));
export const MfaPage = lazyWithPreload(() => import('../pages/MfaPage'));
export const AccountPage = lazyWithPreload(() => import('../pages/AccountPage'));
export const AdminUsersPage = lazyWithPreload(() => import('../pages/AdminUsersPage'));
export const AdminBranchesPage = lazyWithPreload(() => import('../pages/AdminBranchesPage'));
export const AdminSettingsPage = lazyWithPreload(() => import('../pages/AdminSettingsPage'));
export const AdminAuditPage = lazyWithPreload(() => import('../pages/AdminAuditPage'));
export const InstallPwaPage = lazyWithPreload(() => import('../pages/InstallPwaPage'));
export const AuthConfirmPage = lazyWithPreload(() => import('../pages/AuthConfirmPage'));
export const OrderPage = lazyWithPreload(() => import('../pages/OrderPage'));
export const KdsPage = lazyWithPreload(() => import('../pages/KdsPage'));
export const CashierPage = lazyWithPreload(() => import('../pages/CashierPage'));
export const MenuManagePage = lazyWithPreload(() => import('../pages/MenuManagePage'));
export const FloorplanManagePage = lazyWithPreload(() => import('../pages/FloorplanManagePage'));
export const StaffAttendancePage = lazyWithPreload(() => import('../pages/StaffAttendancePage'));
export const ManagerAttendancePage = lazyWithPreload(() => import('../pages/ManagerAttendancePage'));
export const StaffShiftsPage = lazyWithPreload(() => import('../pages/StaffShiftsPage'));
export const ManagerSchedulePage = lazyWithPreload(() => import('../pages/ManagerSchedulePage'));
export const InventoryPage = lazyWithPreload(() => import('../pages/InventoryPage'));
export const StaffPayslipsPage = lazyWithPreload(() => import('../pages/StaffPayslipsPage'));
export const AdminPayrollPage = lazyWithPreload(() => import('../pages/AdminPayrollPage'));
export const ReportsDashboardPage = lazyWithPreload(() => import('../pages/ReportsDashboardPage'));
export const PrivacyPage = lazyWithPreload(() => import('../pages/PrivacyPage'));
export const AdminPrivacyPage = lazyWithPreload(() => import('../pages/AdminPrivacyPage'));

export const prefetchRoute = createRoutePrefetcher({
  '/staff/order': OrderPage.preload,
  '/staff/kds': KdsPage.preload,
  '/staff/cashier': CashierPage.preload,
  '/staff/shifts': StaffShiftsPage.preload,
  '/staff/attendance': StaffAttendancePage.preload,
  '/staff/inventory': InventoryPage.preload,
  '/staff/payslips': StaffPayslipsPage.preload,
  '/privacy': PrivacyPage.preload,
  '/account': AccountPage.preload,
  '/manager/menu': MenuManagePage.preload,
  '/manager/floorplan': FloorplanManagePage.preload,
  '/manager/attendance': ManagerAttendancePage.preload,
  '/manager/overview': ReportsDashboardPage.preload,
  '/manager/schedule': ManagerSchedulePage.preload,
  '/manager/inventory': InventoryPage.preload,
  '/manager/reports': ReportsDashboardPage.preload,
  '/manager/users': AdminUsersPage.preload,
  '/admin/overview': ReportsDashboardPage.preload,
  '/admin/users': AdminUsersPage.preload,
  '/admin/branches': AdminBranchesPage.preload,
  '/admin/settings': AdminSettingsPage.preload,
  '/admin/audit': AdminAuditPage.preload,
  '/admin/payroll': AdminPayrollPage.preload,
  '/admin/reports': ReportsDashboardPage.preload,
  '/admin/privacy': AdminPrivacyPage.preload,
});

attachRoutePrefetchListener(prefetchRoute);

