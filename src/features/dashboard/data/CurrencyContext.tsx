// CurrencyProvider / useCurrency: display currency, FX rates and bound convert / format helpers for the whole dashboard.
import { createContext, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import { convert, formatMoney } from '../../../lib/currency';
import type { CurrencyCode, Rates } from '../../../lib/currency';
import { useFxRates } from './useFxRates';
import type { RatesStatus } from './useFxRates';
import { useSettings } from './useSettings';

export type CurrencyValue = {
  currency: CurrencyCode;
  setCurrency: (c: CurrencyCode) => void;
  rates: Rates | null; // null until the first successful fetch; after a failed refresh these are the last real rates
  ratesStatus: RatesStatus;
  convert: (amount: number, from: string, to?: string) => number | null; // to defaults to the display currency; null when a rate is missing
  format: (amount: number, currency?: string) => string; // currency defaults to the display currency
};

export const CurrencyContext = createContext<CurrencyValue | null>(null);

// must sit inside AuthProvider
export const CurrencyProvider = ({ children }: { children: ReactNode }) => {
  const { currency, setCurrency } = useSettings();
  const { rates, status: ratesStatus } = useFxRates();

  const value = useMemo<CurrencyValue>(
    () => ({
      currency,
      setCurrency,
      rates,
      ratesStatus,
      convert: (amount, from, to = currency) => (rates ? convert(amount, from, to, rates) : from === to ? amount : null),
      format: (amount, code = currency) => formatMoney(amount, code),
    }),
    [currency, setCurrency, rates, ratesStatus],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
};

export const useCurrency = () => {
  const ctx = useContext(CurrencyContext);
  if (!ctx) throw new Error('useCurrency must be used inside CurrencyProvider');
  return ctx;
};
