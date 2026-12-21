import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Outlet } from 'react-router';
import { useAuth } from '../auth/auth-context';
import { RealtimeProvider } from '../realtime/RealtimeProvider';
import { BackgroundSyncIndicator } from '../components/BackgroundSyncIndicator';
import type { RealtimeClientLike } from '../realtime/realtime-types';
import type { AppShellProps } from './AppShell';
import StaffShell from './StaffShell';
import ManagerShell from './ManagerShell';
import AdminShell from './AdminShell';

export interface AuthenticatedShellProps extends AppShellProps {
  supabaseClient?: RealtimeClientLike;
}

export default function AuthenticatedShell({
  appEnv,
  supabaseClient,
}: AuthenticatedShellProps) {
  const { state } = useAuth();
  const queryClient = useMemo(
    () => {
      // Identity changes replace the cache before any screen for the new scope renders.
      const identity = [state.profile?.id,state.profile?.role,state.profile?.branchId];
      void identity;
      return new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            gcTime: 5 * 60_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      });
    },
    [state.profile?.id, state.profile?.role, state.profile?.branchId],
  );

  // Let inner RoleGuard redirect unauthenticated / MFA-pending users cleanly
  if (state.status !== 'authenticated' || !state.profile) {
    return <Outlet />;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <RealtimeProvider supabaseClient={supabaseClient}>
        <>
          <BackgroundSyncIndicator />
          {state.profile.role === 'staff' ? <StaffShell appEnv={appEnv} /> : state.profile.role === 'manager' ? <ManagerShell appEnv={appEnv} /> : <AdminShell appEnv={appEnv} />}
        </>
      </RealtimeProvider>
    </QueryClientProvider>
  );
}
