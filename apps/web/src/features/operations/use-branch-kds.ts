import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useOperations } from './operations-context';
import type { BranchBroadcastEvent, SetBranchKdsResult } from './types';

const KDS_CACHE_PREFIX = 'cm:kds-enabled:';

function readCachedKds(branchId: string): boolean | undefined {
  if (typeof window === 'undefined' || !branchId) return undefined;
  try {
    const raw = window.localStorage.getItem(`${KDS_CACHE_PREFIX}${branchId}`);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return undefined;
}

function writeCachedKds(branchId: string, enabled: boolean): void {
  if (typeof window === 'undefined' || !branchId) return;
  try {
    window.localStorage.setItem(`${KDS_CACHE_PREFIX}${branchId}`, String(enabled));
  } catch {
    // ignore storage errors
  }
}

export function useBranchKdsSetting(branchId: string) {
  const { client } = useOperations();
  const queryClient = useQueryClient();

  const query = useQuery<boolean>({
    queryKey: ['branch-kds', branchId],
    enabled: Boolean(branchId),
    staleTime: 30_000,
    initialData: () => readCachedKds(branchId),
    queryFn: async () => {
      if (!client.getBranchKdsEnabled) return true;
      const enabled = await client.getBranchKdsEnabled(branchId);
      writeCachedKds(branchId, enabled);
      return enabled;
    },
  });

  useEffect(() => {
    if (!branchId || !client.subscribeBranchBroadcast) return;
    return client.subscribeBranchBroadcast(branchId, (event: BranchBroadcastEvent) => {
      if (event.type === 'kds_setting_changed' && event.branchId === branchId) {
        writeCachedKds(branchId, event.kdsEnabled);
        queryClient.setQueryData(['branch-kds', branchId], event.kdsEnabled);
        void queryClient.invalidateQueries({ queryKey: ['kds-orders', branchId] });
        void queryClient.invalidateQueries({ queryKey: ['cashier-orders', branchId] });
        void queryClient.invalidateQueries({ queryKey: ['open-orders', branchId] });
      }
    });
  }, [branchId, client, queryClient]);

  const toggleMutation = useMutation<
    SetBranchKdsResult,
    Error,
    { enabled: boolean; completeActiveKds?: boolean }
  >({
    mutationFn: async ({ enabled, completeActiveKds = true }) => {
      if (!client.setBranchKdsEnabled) {
        throw new Error('Chức năng bật/tắt KDS chưa được cấu hình.');
      }
      const res = await client.setBranchKdsEnabled(branchId, enabled, completeActiveKds);
      writeCachedKds(branchId, res.kdsEnabled);
      if (client.broadcastBranchEvent) {
        await client.broadcastBranchEvent(branchId, {
          type: 'kds_setting_changed',
          branchId,
          kdsEnabled: res.kdsEnabled,
          transitionedOrderCount: res.transitionedOrderCount,
        });
      }
      return res;
    },
    onSuccess: (res) => {
      queryClient.setQueryData(['branch-kds', branchId], res.kdsEnabled);
      void queryClient.invalidateQueries({ queryKey: ['kds-orders', branchId] });
      void queryClient.invalidateQueries({ queryKey: ['cashier-orders', branchId] });
      void queryClient.invalidateQueries({ queryKey: ['open-orders', branchId] });
    },
  });

  return {
    kdsEnabled: query.data ?? true,
    isLoading: query.isLoading,
    setKdsEnabled: toggleMutation.mutateAsync,
    isUpdating: toggleMutation.isPending,
    error: toggleMutation.error,
  };
}
