import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { SchedulingClient } from './types';

export interface SchedulingContextValue {
  client: SchedulingClient;
}

const SchedulingContext = createContext<SchedulingContextValue | null>(null);

function createFallbackSchedulingClient(): SchedulingClient {
  const unavailable = async (): Promise<never> => {
    throw new Error('Scheduling client not configured');
  };
  return {
    listCoworkers: async () => [],
    getWorkingTimeLegalParam: async () => null,
    listTemplates: async () => [],
    createTemplate: unavailable,
    deleteTemplate: unavailable,
    listShifts: async () => [],
    saveShift: unavailable,
    cancelShift: unavailable,
    deleteDraftShift: unavailable,
    publishWeek: unavailable,
    copyPreviousWeek: unavailable,
    listAvailability: async () => [],
    saveAvailability: unavailable,
    deleteAvailability: unavailable,
    listLeaveRequests: async () => [],
    requestLeave: unavailable,
    cancelLeaveRequest: unavailable,
    reviewLeaveRequest: unavailable,
    listShiftSwaps: async () => [],
    requestShiftSwap: unavailable,
    cancelShiftSwap: unavailable,
    reviewShiftSwap: unavailable,
    subscribeChanges: () => () => {},
  };
}

export interface SchedulingProviderProps {
  client?: SchedulingClient;
  children: ReactNode;
}

export function SchedulingProvider({ client, children }: SchedulingProviderProps) {
  const fallbackClient = useMemo(() => createFallbackSchedulingClient(), []);
  const value = useMemo<SchedulingContextValue>(
    () => ({ client: client ?? fallbackClient }),
    [client, fallbackClient],
  );
  return <SchedulingContext.Provider value={value}>{children}</SchedulingContext.Provider>;
}

export function useScheduling(): SchedulingContextValue {
  const ctx = useContext(SchedulingContext);
  if (!ctx) {
    throw new Error('useScheduling must be used within SchedulingProvider');
  }
  return ctx;
}
