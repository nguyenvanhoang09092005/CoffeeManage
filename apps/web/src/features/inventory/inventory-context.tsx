import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { InventoryClient } from './types';

export interface InventoryContextValue {
  client: InventoryClient;
}

const InventoryContext = createContext<InventoryContextValue | null>(null);

function createFallbackInventoryClient(): InventoryClient {
  const unavailable = async (): Promise<never> => {
    throw new Error('Inventory client not configured');
  };
  return {
    listSnapshot: async () => ({
      items: [],
      conversions: [],
      suppliers: [],
      levels: [],
      batches: [],
      purchaseOrders: [],
      stocktakes: [],
      movements: [],
    }),
    createPurchaseOrder: unavailable,
    receiveGoods: unavailable,
    recordWaste: unavailable,
    transferStock: unavailable,
    createStocktake: unavailable,
    approveStocktake: unavailable,
  };
}

export interface InventoryProviderProps {
  client?: InventoryClient;
  children: ReactNode;
}

export function InventoryProvider({ client, children }: InventoryProviderProps) {
  const fallbackClient = useMemo(() => createFallbackInventoryClient(), []);
  const value = useMemo<InventoryContextValue>(
    () => ({ client: client ?? fallbackClient }),
    [client, fallbackClient],
  );
  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>;
}

export function useInventory(): InventoryContextValue {
  const ctx = useContext(InventoryContext);
  if (!ctx) {
    throw new Error('useInventory must be used within InventoryProvider');
  }
  return ctx;
}
