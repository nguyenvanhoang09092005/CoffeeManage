import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { AttendanceClient } from './types';

export interface AttendanceContextValue {
  client: AttendanceClient;
  selfieFlagEnabled: boolean;
}

const AttendanceContext = createContext<AttendanceContextValue | null>(null);

function createFallbackAttendanceClient(): AttendanceClient {
  const unavailable = async (): Promise<never> => {
    throw new Error('Attendance client not configured');
  };
  return {
    getBranchConfig: async () => null,
    listDevices: async () => [],
    registerDevice: unavailable,
    reviewDeviceChange: unavailable,
    punch: unavailable,
    listPunches: async () => [],
    listAttendanceDays: async () => [],
    listCorrections: async () => [],
    requestCorrection: unavailable,
    reviewCorrection: unavailable,
    listAlerts: async () => [],
    resolveAlert: unavailable,
    getSelfieConsent: async () => null,
    recordSelfieConsent: unavailable,
    uploadSelfie: unavailable,
  };
}

export interface AttendanceProviderProps {
  client?: AttendanceClient;
  selfieFlagEnabled?: boolean;
  children: ReactNode;
}

export function AttendanceProvider({
  client,
  selfieFlagEnabled = false,
  children,
}: AttendanceProviderProps) {
  const fallbackClient = useMemo(() => createFallbackAttendanceClient(), []);
  const value = useMemo<AttendanceContextValue>(
    () => ({
      client: client ?? fallbackClient,
      selfieFlagEnabled,
    }),
    [client, fallbackClient, selfieFlagEnabled],
  );

  return <AttendanceContext.Provider value={value}>{children}</AttendanceContext.Provider>;
}

export function useAttendance(): AttendanceContextValue {
  const ctx = useContext(AttendanceContext);
  if (!ctx) {
    throw new Error('useAttendance must be used within AttendanceProvider');
  }
  return ctx;
}
