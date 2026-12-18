import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { PayrollClient } from './types';

const PayrollContext = createContext<PayrollClient | null>(null);

function createFallbackPayrollClient(): PayrollClient {
  const unavailable = async (): Promise<never> => {
    throw new Error('Payroll client not configured');
  };
  return {
    listMyPayslips: async () => [],
    downloadPayslipPdf: unavailable,
    listPeriods: async () => [],
    createPeriod: unavailable,
    calculatePeriod: unavailable,
    listPeriodPayslips: async () => [],
    reauthenticate: unavailable,
    approvePeriod: unavailable,
    lockPeriod: unavailable,
  };
}

export function PayrollProvider({ client, children }: { client?: PayrollClient; children: ReactNode }) {
  const fallback = useMemo(() => createFallbackPayrollClient(), []);
  return <PayrollContext.Provider value={client ?? fallback}>{children}</PayrollContext.Provider>;
}

export function usePayroll(): PayrollClient {
  const ctx = useContext(PayrollContext);
  if (!ctx) throw new Error('usePayroll must be used within PayrollProvider');
  return ctx;
}
