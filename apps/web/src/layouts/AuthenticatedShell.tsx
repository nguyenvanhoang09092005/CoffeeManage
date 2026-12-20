import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Outlet } from 'react-router';
import { useAuth } from '../auth/auth-context';
import { RealtimeProvider } from '../realtime/RealtimeProvider';
import { BackgroundSyncIndicator } from '../components/BackgroundSyncIndicator';
import type { RealtimeClientLike } from '../realtime/realtime-types';
import { AppShell, type AppShellProps } from './AppShell';

export interface AuthenticatedShellProps extends AppShellProps {
  supabaseClient?: RealtimeClientLike;
}

export default function AuthenticatedShell({
  appEnv,
  supabaseClient,
}: AuthenticatedShellProps) {
  const { state } = useAuth();
  const queryClient = useMemo(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            gcTime: 5 * 60_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
    [],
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
          <AppShell appEnv={appEnv} />
        </>
      </RealtimeProvider>
    </QueryClientProvider>
  );
}
