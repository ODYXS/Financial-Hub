// Loads /api/earnings for a scope and date window. Refetches when the parameters change (aborting the earlier call) or on retry; no polling.
// `enabled` false holds the hook in 'loading' (the caller is still working out which tickers to ask for).
import { useEffect, useState } from 'react';
import type { EarningsResponse } from '../../lib/apiTypes';
import { apiFetch } from '../dashboard/data/apiFetch';
import type { FeedStatus } from './useDigest';
import { cleanEvents } from './newsletterMath';

export type EarningsScope = 'mine' | 'market';

type Params = { scope: EarningsScope; symbols: string[]; from: string; to: string; enabled?: boolean };

type State = { status: FeedStatus; data: EarningsResponse | null };

export const useEarnings = ({ scope, symbols, from, to, enabled = true }: Params) => {
  const [state, setState] = useState<State>({ status: 'loading', data: null });
  const [attempt, setAttempt] = useState(0);
  const key = symbols.join(','); // a stable dependency: the array itself is new on every render

  useEffect(() => {
    if (!enabled) {
      setState({ status: 'loading', data: null });
      return;
    }
    const ctrl = new AbortController();
    setState({ status: 'loading', data: null });
    const q = new URLSearchParams({ scope, from, to });
    if (scope === 'mine') q.set('symbols', key);
    apiFetch<EarningsResponse>(`/api/earnings?${q}`, { signal: ctrl.signal, timeoutMs: 20000 })
      .then((raw) => {
        if (raw?.status !== 'ok' && raw?.status !== 'unconfigured') throw new Error('Unexpected response.');
        setState({ status: 'ready', data: { status: raw.status, events: cleanEvents(raw.events), from: raw.from, to: raw.to, asOf: raw.asOf } });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setState({ status: 'error', data: null });
      });
    return () => ctrl.abort();
  }, [scope, key, from, to, enabled, attempt]);

  return { ...state, retry: () => setAttempt((n) => n + 1) };
};
