import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AuthProvider, useAuth } from './auth/auth-context';
import { getHomePathForRole } from './auth/role-home';
import type { AuthClient } from './auth/types';
import type { RealtimeClientLike } from './realtime/realtime-types';
import { AttendanceProvider } from './features/attendance/attendance-context';
import type { AttendanceClient } from './features/attendance/types';
import { SchedulingProvider } from './features/scheduling/scheduling-context';
import type { SchedulingClient } from './features/scheduling/types';
import { InventoryProvider } from './features/inventory/inventory-context';
import type { InventoryClient } from './features/inventory/types';
import { PayrollProvider } from './features/payroll/payroll-context';
import type { PayrollClient } from './features/payroll/types';
import { ReportsProvider } from './features/reports/reports-context';
import type { ReportsClient } from './features/reports/types';
import {
  AdminUsersProvider,
  type AdminUsersClient,
} from './features/admin-users/api-admin-users-client';
import { PrivacyProvider } from './features/privacy/privacy-context';
import type { PrivacyClient } from './features/privacy/types';
import type { InvoiceProvider } from './features/operations/invoice-provider';
import type { OfflineStore } from './features/operations/offline-store';
import { OperationsProvider } from './features/operations/operations-context';
import type { OperationsClient } from './features/operations/types';
import { RoleGuard } from './router/RoleGuard';

const AuthenticatedShell = lazy(() => import('./layouts/AuthenticatedShell'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const MfaPage = lazy(() => import('./pages/MfaPage'));
const AccountPage = lazy(() => import('./pages/AccountPage'));
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage'));
const AdminBranchesPage = lazy(() => import('./pages/AdminBranchesPage'));
const AdminSettingsPage = lazy(() => import('./pages/AdminSettingsPage'));
const AdminAuditPage = lazy(() => import('./pages/AdminAuditPage'));
const InstallPwaPage = lazy(() => import('./pages/InstallPwaPage'));
const AuthConfirmPage = lazy(() => import('./pages/AuthConfirmPage'));
const OrderPage = lazy(() => import('./pages/OrderPage'));
const KdsPage = lazy(() => import('./pages/KdsPage'));
const CashierPage = lazy(() => import('./pages/CashierPage'));
const MenuManagePage = lazy(() => import('./pages/MenuManagePage'));
const StaffAttendancePage = lazy(() => import('./pages/StaffAttendancePage'));
const ManagerAttendancePage = lazy(() => import('./pages/ManagerAttendancePage'));
const StaffShiftsPage = lazy(() => import('./pages/StaffShiftsPage'));
const ManagerSchedulePage = lazy(() => import('./pages/ManagerSchedulePage'));
const InventoryPage = lazy(() => import('./pages/InventoryPage'));
const StaffPayslipsPage = lazy(() => import('./pages/StaffPayslipsPage'));
const AdminPayrollPage = lazy(() => import('./pages/AdminPayrollPage'));
const ReportsDashboardPage = lazy(() => import('./pages/ReportsDashboardPage'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));
const AdminPrivacyPage = lazy(() => import('./pages/AdminPrivacyPage'));

function RouteLoadingFallback() {
  return (
    <div className="flex min-h-40 items-center justify-center p-6">
      <p className="text-sm text-muted-foreground">Đang tải...</p>
    </div>
  );
}

function RoleHomeRedirect() {
  const { state } = useAuth();
  if (state.status === 'loading') {
    return <RouteLoadingFallback />;
  }
  if (state.status === 'mfa_enroll' || state.status === 'mfa_verify') {
    return <Navigate to="/mfa" replace />;
  }
  if (state.status === 'authenticated' && state.profile) {
    return <Navigate to={getHomePathForRole(state.profile.role)} replace />;
  }
  return <Navigate to="/login" replace />;
}

export interface AppShellRouterProps {
  appEnv: string;
  authClient: AuthClient;
  supabaseClient?: RealtimeClientLike;
  operationsClient?: OperationsClient;
  attendanceClient?: AttendanceClient;
  schedulingClient?: SchedulingClient;
  inventoryClient?: InventoryClient;
  payrollClient?: PayrollClient;
  reportsClient?: ReportsClient;
  privacyClient?: PrivacyClient;
  adminUsersClient?: AdminUsersClient;
  attendanceSelfieEnabled?: boolean;
  offlineStore?: OfflineStore;
  invoiceProvider?: InvoiceProvider;
}

export function AppShellRouter({
  appEnv,
  authClient,
  supabaseClient,
  operationsClient,
  attendanceClient,
  schedulingClient,
  inventoryClient,
  payrollClient,
  reportsClient,
  privacyClient,
  adminUsersClient,
  attendanceSelfieEnabled = false,
  offlineStore,
  invoiceProvider,
}: AppShellRouterProps) {
  const routes = (
    <Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        <Route path="/" element={<RoleHomeRedirect />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/mfa" element={<MfaPage />} />
        <Route path="/install" element={<InstallPwaPage />} />
        <Route path="/auth/confirm" element={<AuthConfirmPage />} />

        {/* Single persistent AuthenticatedShell (1 QueryClient + 1 RealtimeProvider) across all role routes */}
        <Route element={<AuthenticatedShell appEnv={appEnv} supabaseClient={supabaseClient} />}>
          <Route element={<RoleGuard allowedRoles={['staff', 'manager', 'admin']} />}>
            <Route path="/staff/order" element={<OrderPage />} />
            <Route path="/staff/kds" element={<KdsPage />} />
            <Route path="/staff/cashier" element={<CashierPage />} />
            <Route path="/staff/shifts" element={<StaffShiftsPage />} />
            <Route path="/staff/attendance" element={<StaffAttendancePage />} />
            <Route path="/staff/inventory" element={<InventoryPage />} />
            <Route path="/staff/payslips" element={<StaffPayslipsPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/account" element={<AccountPage />} />
          </Route>

          <Route element={<RoleGuard allowedRoles={['manager', 'admin']} />}>
            <Route path="/manager/menu" element={<MenuManagePage />} />
            <Route path="/manager/attendance" element={<ManagerAttendancePage />} />
            <Route path="/manager/overview" element={<ReportsDashboardPage />} />
            <Route path="/manager/schedule" element={<ManagerSchedulePage />} />
            <Route path="/manager/inventory" element={<InventoryPage />} />
            <Route path="/manager/reports" element={<ReportsDashboardPage />} />
            <Route path="/manager/users" element={<AdminUsersPage />} />
          </Route>

          <Route element={<RoleGuard allowedRoles={['admin']} />}>
            <Route path="/admin/overview" element={<ReportsDashboardPage />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
            <Route path="/admin/branches" element={<AdminBranchesPage />} />
            <Route path="/admin/settings" element={<AdminSettingsPage />} />
            <Route path="/admin/audit" element={<AdminAuditPage />} />
            <Route path="/admin/payroll" element={<AdminPayrollPage />} />
            <Route path="/admin/reports" element={<ReportsDashboardPage />} />
            <Route path="/admin/privacy" element={<AdminPrivacyPage />} />
          </Route>
        </Route>

        <Route path="*" element={<RoleHomeRedirect />} />
      </Routes>
    </Suspense>
  );

  return (
    <AuthProvider client={authClient}>
      <OperationsProvider
        client={operationsClient}
        offlineStore={offlineStore}
        invoiceProvider={invoiceProvider}
      >
        <AttendanceProvider
          client={attendanceClient}
          selfieFlagEnabled={attendanceSelfieEnabled}
        >
          <SchedulingProvider client={schedulingClient}>
            <InventoryProvider client={inventoryClient}>
              <PayrollProvider client={payrollClient}>
                <ReportsProvider client={reportsClient}>
                  <AdminUsersProvider client={adminUsersClient}>
                    <PrivacyProvider client={privacyClient}>{routes}</PrivacyProvider>
                  </AdminUsersProvider>
                </ReportsProvider>
              </PayrollProvider>
            </InventoryProvider>
          </SchedulingProvider>
        </AttendanceProvider>
      </OperationsProvider>
    </AuthProvider>
  );
}

export interface AppProps {
  appEnv: string;
  authClient: AuthClient;
  supabaseClient?: RealtimeClientLike;
  operationsClient?: OperationsClient;
  attendanceClient?: AttendanceClient;
  schedulingClient?: SchedulingClient;
  inventoryClient?: InventoryClient;
  payrollClient?: PayrollClient;
  reportsClient?: ReportsClient;
  privacyClient?: PrivacyClient;
  adminUsersClient?: AdminUsersClient;
  attendanceSelfieEnabled?: boolean;
  offlineStore?: OfflineStore;
  invoiceProvider?: InvoiceProvider;
}

export function App({
  appEnv,
  authClient,
  supabaseClient,
  operationsClient,
  attendanceClient,
  schedulingClient,
  inventoryClient,
  payrollClient,
  reportsClient,
  privacyClient,
  adminUsersClient,
  attendanceSelfieEnabled = false,
  offlineStore,
  invoiceProvider,
}: AppProps) {
  return (
    <BrowserRouter>
      <AppShellRouter
        appEnv={appEnv}
        authClient={authClient}
        supabaseClient={supabaseClient}
        operationsClient={operationsClient}
        attendanceClient={attendanceClient}
        schedulingClient={schedulingClient}
        inventoryClient={inventoryClient}
        payrollClient={payrollClient}
        reportsClient={reportsClient}
        privacyClient={privacyClient}
        adminUsersClient={adminUsersClient}
        attendanceSelfieEnabled={attendanceSelfieEnabled}
        offlineStore={offlineStore}
        invoiceProvider={invoiceProvider}
      />
    </BrowserRouter>
  );
}
