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
import { guardWriteClient, setWriteScope } from './lib/guarded-action';
import { guardSupabase } from './lib/guarded-supabase';

const env = parseWebEnv(import.meta.env);
const supabase = guardSupabase(createSharedSupabaseClient(env.supabaseUrl, env.supabaseAnonKey));
supabase.auth.onAuthStateChange((_event,session)=>setWriteScope(session?.user.id ?? 'anonymous'));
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
