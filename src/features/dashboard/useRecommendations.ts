// Loads /api/recommendations for a region. No polling: one fetch per region change or retry; aborted on change or unmount.
import { useEffect, useState } from 'react';
import type { RecommendationsResponse } from '../../lib/apiTypes';
import { apiFetch } from './data/apiFetch';

export type RecRegion = 'all' | 'US' | 'EU';

type State = { status: 'loading' | 'ready' | 'error'; data: RecommendationsResponse | null };

export const useRecommendations = (region: RecRegion) => {
  const [state, setState] = useState<State>({ status: 'loading', data: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ status: 'loading', data: null });
    apiFetch<RecommendationsResponse>(`/api/recommendations?region=${region}`, { signal: ctrl.signal, timeoutMs: 20000 })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error('Unexpected response.');
        setState({ status: 'ready', data });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setState({ status: 'error', data: null });
      });
    return () => ctrl.abort();
  }, [region, attempt]);

  return { ...state, retry: () => setAttempt((n) => n + 1) };
};
