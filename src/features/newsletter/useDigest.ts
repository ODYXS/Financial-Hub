// Loads /api/digest once. No polling: it refetches only on refresh() / retry; aborted on unmount.
import { useCallback, useEffect, useState } from 'react';
import type { DigestResponse } from '../../lib/apiTypes';
import { apiFetch } from '../dashboard/data/apiFetch';
import { cleanCards, cleanSources } from './newsletterMath';

export type FeedStatus = 'loading' | 'ready' | 'error';

type State = { status: FeedStatus; data: DigestResponse | null };

export const useDigest = () => {
  const [state, setState] = useState<State>({ status: 'loading', data: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ status: 'loading', data: null });
    apiFetch<DigestResponse>('/api/digest', { signal: ctrl.signal, timeoutMs: 20000 })
      .then((raw) => {
        if (!Array.isArray(raw?.cards)) throw new Error('Unexpected response.');
        setState({ status: 'ready', data: { cards: cleanCards(raw.cards), sources: cleanSources(raw.sources), asOf: typeof raw.asOf === 'string' ? raw.asOf : '' } });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setState({ status: 'error', data: null });
      });
    return () => ctrl.abort();
  }, [attempt]);

  return { ...state, refresh: useCallback(() => setAttempt((n) => n + 1), []) };
};
