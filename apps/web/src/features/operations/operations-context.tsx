import { useAuth } from '../../auth/auth-context';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { MockInvoiceProvider, type InvoiceProvider } from './invoice-provider';
import { createIndexedDbOfflineStore, type OfflineStore } from './offline-store';
import type { OperationsClient } from './types';

export interface OperationsContextValue {
  client: OperationsClient;
  offlineStore: OfflineStore;
  invoiceProvider: InvoiceProvider;
}

const OperationsContext = createContext<OperationsContextValue | null>(null);

function createFallbackOperationsClient(): OperationsClient {
  const unavailable = async (): Promise<never> => {
    throw new Error('Operations client not configured');
  };
  return {
    listMenuCategories: async () => [],
    createMenuCategory: unavailable,
    updateMenuCategory: unavailable,
    listMenuItems: async () => [],
    createMenuItem: unavailable,
    updateMenuItem: unavailable,
    uploadMenuImage: unavailable,
    submitOrder: unavailable,
    listOrders: async () => [],
    advanceOrder: unavailable,
    subscribeBranchOrders: () => () => {},
    payAndCompleteOrder: unavailable,
    listPayments: async () => [],
    getActiveCashShift: async () => null,
    listCashShifts: async () => [],
    openCashShift: unavailable,
    closeCashShift: unavailable,
    approveCashShift: unavailable,
    saveInvoiceResult: unavailable,
    listInvoices: async () => [],
  };
}

export interface OperationsProviderProps {
  client?: OperationsClient;
  offlineStore?: OfflineStore;
  invoiceProvider?: InvoiceProvider;
  children: ReactNode;
}

export function OperationsProvider({
  client,
  offlineStore,
  invoiceProvider,
  children,
}: OperationsProviderProps) {
  const fallbackClient = useMemo(() => createFallbackOperationsClient(), []);
  const {state} = useAuth();
  const ownerId = state.profile?.id ?? 'anonymous';
  const defaultStore = useMemo(() => createIndexedDbOfflineStore(ownerId), [ownerId]);
  const defaultInvoice = useMemo(() => new MockInvoiceProvider(), []);

  const value = useMemo<OperationsContextValue>(
    () => ({
      client: client ?? fallbackClient,
      offlineStore: offlineStore ?? defaultStore,
      invoiceProvider: invoiceProvider ?? defaultInvoice,
    }),
    [client, fallbackClient, offlineStore, invoiceProvider, defaultStore, defaultInvoice],
  );

  return <OperationsContext.Provider value={value}>{children}</OperationsContext.Provider>;
}

export function useOperations(): OperationsContextValue {
  const ctx = useContext(OperationsContext);
  if (!ctx) {
    throw new Error('useOperations must be used within OperationsProvider');
  }
  return ctx;
}
