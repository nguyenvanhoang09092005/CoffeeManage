import { lazyService } from './lib/lazy-service';
import { createWorkspaceClient } from './features/workspaces/workspace-client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import {
  createAuthClientFromSupabase,
  createSharedSupabaseClient,
} from './auth/supabase-auth-client';
import { PwaRegistration } from './components/PwaRegistration';
import { parseWebEnv } from './config/env';
import type { AttendanceClient } from './features/attendance/types';
import { createSupabaseOperationsClient } from './features/operations/supabase-operations-client';
import type { SchedulingClient } from './features/scheduling/types';
import type { InventoryClient } from './features/inventory/types';
import type { PayrollClient } from './features/payroll/types';
import type { ReportsClient } from './features/reports/types';
import { createApiAdminUsersClient } from './features/admin-users/api-admin-users-client';
import type { PrivacyClient } from './features/privacy/types';
import './styles/globals.css';
import { guardWriteClient, setWriteScope } from './lib/guarded-action';
import { guardSupabase } from './lib/guarded-supabase';

const env = parseWebEnv(import.meta.env);
const supabase = guardSupabase(createSharedSupabaseClient(env.supabaseUrl, env.supabaseAnonKey));
supabase.auth.onAuthStateChange((_event,session)=>setWriteScope(session?.user.id ?? 'anonymous'));
const authClient = createAuthClientFromSupabase(supabase);
const operationsClient = createSupabaseOperationsClient(supabase, env.apiUrl);
const attendanceClient = lazyService<AttendanceClient>(() => import('./features/attendance/supabase-attendance-client').then(m => m.createSupabaseAttendanceClient(supabase)));
const schedulingClient = lazyService<SchedulingClient>(() => import('./features/scheduling/supabase-scheduling-client').then(m => m.createSupabaseSchedulingClient(supabase)));
const inventoryClient = lazyService<InventoryClient>(() => import('./features/inventory/supabase-inventory-client').then(m => m.createSupabaseInventoryClient(supabase)));
const payrollClient = lazyService<PayrollClient>(() => import('./features/payroll/api-payroll-client').then(m => m.createApiPayrollClient(supabase, env.apiUrl)));
const reportsClient = lazyService<ReportsClient>(() => import('./features/reports/api-reports-client').then(m => m.createApiReportsClient(supabase, env.apiUrl)));
const adminUsersClient = createApiAdminUsersClient(supabase, env.apiUrl);
const privacyClient = lazyService<PrivacyClient>(() => import('./features/privacy/supabase-privacy-client').then(m => m.createSupabasePrivacyClient(supabase)));

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <App
      workspaceClient={createWorkspaceClient(supabase, env.apiUrl)}
      appEnv={env.appEnv}
      authClient={authClient}
      supabaseClient={supabase}
      operationsClient={guardWriteClient(operationsClient,'operations')}
      attendanceClient={guardWriteClient(attendanceClient,'attendance')}
      schedulingClient={guardWriteClient(schedulingClient,'scheduling')}
      inventoryClient={guardWriteClient(inventoryClient,'inventory')}
      payrollClient={guardWriteClient(payrollClient,'payroll')}
      reportsClient={guardWriteClient(reportsClient,'reports')}
      adminUsersClient={guardWriteClient(adminUsersClient,'admin')}
      privacyClient={guardWriteClient(privacyClient,'privacy')}
      attendanceSelfieEnabled={env.attendanceSelfieEnabled}
    />
    <PwaRegistration />
  </StrictMode>,
);
