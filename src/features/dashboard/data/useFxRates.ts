// FX rates (base EUR) from /api/fx: fetched on mount, refreshed every 6 hours. On failure the status flips to 'error'; no rate is ever invented.
import { useEffect, useState } from 'react';
import type { FxRates } from '../../../lib/apiTypes';
import { CURRENCIES } from '../../../lib/currency';
import type { Rates } from '../../../lib/currency';
import { apiFetch } from './apiFetch';

export type RatesStatus = 'loading' | 'ready' | 'error';

const REFRESH_MS = 6 * 60 * 60 * 1000;

export const useFxRates = () => {
  const [rates, setRates] = useState<Rates | null>(null);
  const [status, setStatus] = useState<RatesStatus>('loading');

  useEffect(() => {
    let ctrl: AbortController | null = null;
    const load = () => {
      ctrl?.abort();
      const { signal } = (ctrl = new AbortController());
      apiFetch<FxRates>('/api/fx?base=EUR', { signal })
        .then((r) => {
          if (signal.aborted) return;
          if (!CURRENCIES.every((c) => r.rates[c.code] > 0)) throw new Error('Incomplete FX rates.');
          setRates(r.rates);
          setStatus('ready');
        })
        .catch(() => {
          // keeps the last real rates (if any) but tells the UI they could not be refreshed
          if (!signal.aborted) setStatus('error');
        });
    };
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      clearInterval(id);
      ctrl?.abort();
    };
  }, []);

  return { rates, status };
};
