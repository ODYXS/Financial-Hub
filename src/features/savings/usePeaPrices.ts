// Live prices for the PEA fund list: ONE GET /api/quotes call, made the first time PEA is selected and shared for the session (a remount or a
// StrictMode re-run reuses it). A failed call is forgotten so the next visit to PEA tries again; until then the dated reference prices are used.
import { useEffect, useState } from 'react';
import type { QuotesResponse } from '../../lib/apiTypes';
import { apiFetch } from '../dashboard/data/apiFetch';
import { PEA_SYMBOLS, priceFunds } from './peaFunds';
import type { PricedFund } from './peaFunds';

export type PeaPricesStatus = 'idle' | 'loading' | 'live' | 'fallback';

let pending: Promise<QuotesResponse> | null = null;

const load = () => (pending ??= apiFetch<QuotesResponse>(`/api/quotes?symbols=${encodeURIComponent(PEA_SYMBOLS.join(','))}`).catch((e: unknown) => {
  pending = null;
  throw e;
}));

export const usePeaPrices = (enabled: boolean): { funds: PricedFund[]; status: PeaPricesStatus } => {
  const [state, setState] = useState<{ status: PeaPricesStatus; funds: PricedFund[] }>({ status: 'idle', funds: priceFunds(null) });

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    setState((s) => (s.status === 'idle' ? { ...s, status: 'loading' } : s));
    load().then(
      ({ quotes }) => {
        const funds = priceFunds(quotes);
        if (live) setState({ funds, status: funds.some((f) => f.live) ? 'live' : 'fallback' });
      },
      () => live && setState((s) => ({ ...s, status: 'fallback' })),
    );
    return () => {
      live = false;
    };
  }, [enabled]);

  return state;
};
