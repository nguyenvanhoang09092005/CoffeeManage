import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import {
  createAuthClientFromSupabase,
  createSharedSupabaseClient,
} from './auth/supabase-auth-client';
import { PwaRegistration } from './components/PwaRegistration';
import { parseWebEnv } from './config/env';
import { createSupabaseAttendanceClient } from './features/attendance/supabase-attendance-client';
import { createSupabaseOperationsClient } from './features/operations/supabase-operations-client';
import { createSupabaseSchedulingClient } from './features/scheduling/supabase-scheduling-client';
import { createSupabaseInventoryClient } from './features/inventory/supabase-inventory-client';
import { createApiPayrollClient } from './features/payroll/api-payroll-client';
import { createApiReportsClient } from './features/reports/api-reports-client';
import { createApiAdminUsersClient } from './features/admin-users/api-admin-users-client';
import { createSupabasePrivacyClient } from './features/privacy/supabase-privacy-client';
import './styles/globals.css';

const env = parseWebEnv(import.meta.env);
const supabase = createSharedSupabaseClient(env.supabaseUrl, env.supabaseAnonKey);
const authClient = createAuthClientFromSupabase(supabase);
const operationsClient = createSupabaseOperationsClient(supabase, env.apiUrl);
const attendanceClient = createSupabaseAttendanceClient(supabase);
const schedulingClient = createSupabaseSchedulingClient(supabase);
const inventoryClient = createSupabaseInventoryClient(supabase);
const payrollClient = createApiPayrollClient(supabase, env.apiUrl);
const reportsClient = createApiReportsClient(supabase, env.apiUrl);
const adminUsersClient = createApiAdminUsersClient(supabase, env.apiUrl);
const privacyClient = createSupabasePrivacyClient(supabase);

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <App
      appEnv={env.appEnv}
      authClient={authClient}
      supabaseClient={supabase}
      operationsClient={operationsClient}
      attendanceClient={attendanceClient}
      schedulingClient={schedulingClient}
      inventoryClient={inventoryClient}
      payrollClient={payrollClient}
      reportsClient={reportsClient}
      adminUsersClient={adminUsersClient}
      privacyClient={privacyClient}
      attendanceSelfieEnabled={env.attendanceSelfieEnabled}
    />
    <PwaRegistration />
  </StrictMode>,
);
