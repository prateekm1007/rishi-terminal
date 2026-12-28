'use client';

import { createContext, useContext } from 'react';
import type { PriceData } from '@/hooks/useLivePrices';

const CommoditiesInitialPricesContext = createContext<Record<string, PriceData> | null>(null);

export function CommoditiesInitialPricesProvider({
  value,
  children,
}: {
  value: Record<string, PriceData>;
  children: React.ReactNode;
}) {
  return (
    <CommoditiesInitialPricesContext.Provider value={value}>
      {children}
    </CommoditiesInitialPricesContext.Provider>
  );
}

export function useCommoditiesInitialPrices(): Record<string, PriceData> | null {
  return useContext(CommoditiesInitialPricesContext);
}
