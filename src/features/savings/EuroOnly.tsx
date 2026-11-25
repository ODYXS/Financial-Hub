// While active, everything inside reads EUR as the display currency (a PEA is always euro) without touching the saved currency choice.
import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { formatMoney } from '../../lib/currency';
import { CurrencyContext, useCurrency } from '../dashboard/data/CurrencyContext';

export const EuroOnly = ({ active, children }: { active: boolean; children: ReactNode }) => {
  const ctx = useCurrency();
  const value = useMemo(
    () => (active ? { ...ctx, currency: 'EUR' as const, convert: (amount: number, from: string, to = 'EUR') => (from === to ? amount : null), format: (amount: number, code = 'EUR') => formatMoney(amount, code) } : ctx),
    [active, ctx],
  );
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
};
