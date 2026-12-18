import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { PrivacyClient } from './types';

function createFallbackPrivacyClient(): PrivacyClient {
  const unsupported = async (): Promise<never> => {
    throw new Error('Privacy client is not configured');
  };
  return {
    listMyConsents: async () => [],
    listAllConsents: async () => [],
    acceptConsent: unsupported,
    listMyDataRequests: async () => [],
    listAllDataRequests: async () => [],
    createDataRequest: unsupported,
    resolveDataRequest: unsupported,
    listRetentionRuns: async () => [],
    runRetentionJob: unsupported,
  };
}

const PrivacyContext = createContext<PrivacyClient | null>(null);

export interface PrivacyProviderProps {
  client?: PrivacyClient;
  children: ReactNode;
}

export function PrivacyProvider({ client, children }: PrivacyProviderProps) {
  const value = useMemo(() => client ?? createFallbackPrivacyClient(), [client]);
  return <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>;
}

export function usePrivacy(): PrivacyClient {
  const ctx = useContext(PrivacyContext);
  if (!ctx) {
    throw new Error('usePrivacy must be used within PrivacyProvider');
  }
  return ctx;
}
