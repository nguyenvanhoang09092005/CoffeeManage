import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '../auth/auth-context';
import { RealtimeManager } from './realtime-manager';
import { useRefreshFallback } from './use-refresh-fallback';
import type {
  DomainEventListener,
  RealtimeClientLike,
  RealtimeConnectionStatus,
  RealtimeDomain,
  RealtimeEventEnvelope,
} from './realtime-types';

interface RealtimeContextValue {
  status: RealtimeConnectionStatus;
  manager: RealtimeManager | null;
}

const RealtimeContext = createContext<RealtimeContextValue>({
  status: 'disconnected',
  manager: null,
});

export interface RealtimeProviderProps {
  supabaseClient?: RealtimeClientLike;
  children: ReactNode;
}

export function RealtimeProvider({ supabaseClient, children }: RealtimeProviderProps) {
  const { state, signOut } = useAuth();
  const queryClient = useQueryClient();
  const [ctx, setCtx] = useState<RealtimeContextValue>({ status: 'disconnected', manager: null });
  const signOutRef = useRef(signOut);
  signOutRef.current = signOut;

  const userId = state.status === 'authenticated' ? state.profile?.id ?? null : null;
  const role = state.status === 'authenticated' ? state.profile?.role ?? null : null;
  const branchId = state.status === 'authenticated' ? state.profile?.branchId ?? null : null;
  useRefreshFallback(() => window.dispatchEvent(new Event('coffeemanage:profile-changed')), Boolean(userId), 45000);

  useEffect(() => {
    if (state.status === 'unauthenticated') queryClient.clear();
  }, [queryClient, state.status]);

  useEffect(() => {
    if (!supabaseClient || !userId || !role) {
      setCtx({ status: 'disconnected', manager: null });
      return;
    }

    const mgr = new RealtimeManager({
      client: supabaseClient,
      queryClient,
      context: { userId, role, branchId },
      onSelfProfileChange: () => window.dispatchEvent(new Event('coffeemanage:profile-changed')),
      onForceSignOut: () => {
        queryClient.clear();
        void signOutRef.current();
      },
    });

    const unsubStatus = mgr.onStatusChange((status) => setCtx({ status, manager: mgr }));
    const releaseSelf = mgr.acquire('self', 'rt-self');

    return () => {
      releaseSelf();
      unsubStatus();
      mgr.disconnectAll();
      setCtx({ status: 'disconnected', manager: null });
    };
  }, [supabaseClient, userId, role, branchId, queryClient]);

  return <RealtimeContext.Provider value={ctx}>{children}</RealtimeContext.Provider>;
}

export const useRealtimeStatus = (): RealtimeConnectionStatus => useContext(RealtimeContext).status;
export const useRealtimeManager = (): RealtimeManager | null => useContext(RealtimeContext).manager;

export function useRealtimeDomain(
  domain: RealtimeDomain,
  onEvent?: DomainEventListener,
  enabled = true,
): void {
  const { manager, status } = useContext(RealtimeContext);
  const id = useId();
  const hasCb = Boolean(onEvent);
  const cbRef = useRef(onEvent);
  cbRef.current = onEvent;
  useRefreshFallback(() => {
    manager?.refreshDomain(domain);
  }, Boolean(manager) && enabled, status === 'connected' ? 45000 : 30000);

  useEffect(() => {
    if (!manager || !enabled) return;
    return manager.acquire(domain, id, hasCb ? (ev) => cbRef.current?.(ev) : undefined);
  }, [manager, domain, id, enabled, hasCb]);
}

export function useRealtimeTables(
  domain: RealtimeDomain,
  tables: readonly string[],
  onMatch: (events: RealtimeEventEnvelope[]) => void,
  enabled = true,
): void {
  const cbRef = useRef(onMatch);
  cbRef.current = onMatch;
  useRealtimeDomain(
    domain,
    (events) => {
      if (events.some((e) => tables.includes(e.table) || (e.table === 'orders' && tables.some(t => ['stock_levels', 'payments', 'invoices'].includes(t))))) cbRef.current(events);
    },
    enabled,
  );
}
