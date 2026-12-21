import LoginPage from './pages/LoginPage';
import { WorkspaceProvider, type WorkspaceClient } from './features/workspaces/workspace-client';
import { lazy, Suspense, type ReactNode } from 'react';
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
import { AuthConfirmPage, InstallPwaPage, MfaPage, rolePages } from './router/route-loaders';
import { getRoleRoutes } from './router/role-routes';
import type { AppRole } from './auth/types';
import { useLocation } from 'react-router';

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

function LegacyPersonalRedirect({ module }: { module: string }) {
 const { state } = useAuth();
 const location = useLocation();
 return state.status === 'authenticated' && state.profile
   ? <Navigate to={`/${state.profile.role}/${module}${location.search}`} replace />
   : <RoleHomeRedirect />;
}

function IdentityBoundary({ children }: { children: ReactNode }) {
 const {state}=useAuth();
 return <div key={`${state.profile?.id}:${state.profile?.role}:${state.profile?.branchId}`}>{children}</div>;
}

export interface AppShellRouterProps {
  workspaceClient?: WorkspaceClient;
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
  workspaceClient,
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

        {(['staff', 'manager', 'admin'] as AppRole[]).map(role => (
          <Route key={role} element={<RoleGuard allowedRoles={[role]} />}>
            <Route element={<AuthenticatedShell appEnv={appEnv} supabaseClient={supabaseClient} />}>
              <Route path={`/${role}`} element={<Navigate to={`/${role}/overview`} replace />} />
              {getRoleRoutes(role).map(route => {
                const Page = rolePages[route.path]!;
                return <Route key={route.path} path={route.path} element={<Page />} />;
              })}
              {role === 'staff' ? <><Route path="/staff/schedule" element={<Navigate to="/staff/shifts" replace />} /><Route path="/staff/payroll" element={<Navigate to="/staff/payslips" replace />} /></> : null}
              <Route path={`/${role}/*`} element={<p role="alert">404 ? Kh?ng t?m th?y trang trong khu v?c n?y.</p>} />
            </Route>
          </Route>
        ))}
        <Route path="/account" element={<LegacyPersonalRedirect module="account" />} />
        <Route path="/privacy" element={<LegacyPersonalRedirect module="privacy" />} />

        <Route path="*" element={<RoleHomeRedirect />} />
      </Routes>
    </Suspense>
  );

  return (
    <AuthProvider client={authClient}>
      <IdentityBoundary>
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
                    <PrivacyProvider client={privacyClient}><WorkspaceProvider client={workspaceClient}>{routes}</WorkspaceProvider></PrivacyProvider>
                  </AdminUsersProvider>
                </ReportsProvider>
              </PayrollProvider>
            </InventoryProvider>
          </SchedulingProvider>
        </AttendanceProvider>
      </OperationsProvider>
      </IdentityBoundary>
    </AuthProvider>
  );
}

export type AppProps = AppShellRouterProps;

export function App({
  workspaceClient,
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
        workspaceClient={workspaceClient}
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
