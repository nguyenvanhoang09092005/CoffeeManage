import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useMemo } from 'react';
import { AppShell, type AppShellProps } from './AppShell';

export default function AuthenticatedShell({ appEnv }: AppShellProps) {
  const queryClient = useMemo(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
          },
        },
      }),
    [],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AppShell appEnv={appEnv} />
    </QueryClientProvider>
  );
}
