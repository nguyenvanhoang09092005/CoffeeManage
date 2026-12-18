import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { ReportDashboardData, ReportsClient } from './types';

const ReportsContext = createContext<ReportsClient | null>(null);

function createFallbackReportsClient(): ReportsClient {
  const empty = (from: string, to: string, branchId: string | null): ReportDashboardData => ({
    filters: { from, to, branchId },
    lastRefreshedAt: null,
    revenueDaily: [],
    revenueHourly: [],
    revenueByCategory: [],
    topItems: [],
    cogsMargin: [],
    laborCost: [],
    inventoryVariance: [],
    attendanceSummary: [],
    reconciliation: [],
  });
  return {
    listBranches: async () => [],
    getSummary: async (filters) => empty(filters.from, filters.to, filters.branchId),
    refreshReports: async () => {
      throw new Error('Reports client not configured');
    },
    exportReport: async () => {
      throw new Error('Reports client not configured');
    },
  };
}

export function ReportsProvider({
  client,
  children,
}: {
  client?: ReportsClient;
  children: ReactNode;
}) {
  const fallback = useMemo(() => createFallbackReportsClient(), []);
  return <ReportsContext.Provider value={client ?? fallback}>{children}</ReportsContext.Provider>;
}

export function useReports(): ReportsClient {
  const ctx = useContext(ReportsContext);
  if (!ctx) throw new Error('useReports must be used within ReportsProvider');
  return ctx;
}
