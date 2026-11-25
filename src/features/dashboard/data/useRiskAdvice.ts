// Daily AI risk check state. On mount (signed in) it reads today's saved answer straight from Supabase (row level security: own rows only),
// so a reload shows the same answer without a new AI call. ask() posts the payload with the session's access token to /api/risk-advice,
// which enforces the one-check-per-day rule. One request at a time, aborted on unmount; a late answer for an older account is ignored.
// Never logs the token or the answer.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../auth/useAuth';
import { adviceErrorMessage, dayIn, isUsedBody, parseAdviceResponse } from '../riskAdviceMath';
import type { SavedAdvice } from '../riskAdviceMath';

export type AdviceSource = {
  account: string; // whose day it is: a new account starts over
  readToday: (day: string, signal: AbortSignal) => Promise<SavedAdvice | null>; // throws when it cannot read
  token: () => Promise<string | null>;
  send: (body: string, token: string, signal: AbortSignal) => Promise<Response>;
};

// The dev page puts a fake source here; production leaves it null and the Supabase one is used.
export const AdviceSourceContext = createContext<AdviceSource | null>(null);

const TIMEOUT_MS = 30000; // the server's worst case is about 25 s (three Supabase calls of 3 s, Gemini and Groq 8 s each)

type SavedRow = { answer: string; provider: string; created_at: string };

const supabaseSource = (userId: string): AdviceSource => ({
  account: userId,
  readToday: async (day, signal) => {
    const { data, error } = await supabase!.from('risk_ai_runs').select('answer, provider, created_at').eq('run_on', day).abortSignal(signal).maybeSingle<SavedRow>();
    if (error) throw new Error('read failed'); // never the database message
    return data ? { answer: data.answer, provider: data.provider, createdAt: data.created_at } : null;
  },
  token: async () => (await supabase!.auth.getSession()).data.session?.access_token ?? null,
  send: (body, token, signal) =>
    fetch('/api/risk-advice', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${token}` }, body, signal }),
});

export type AdviceState =
  | { status: 'idle' } // nothing to show: signed out, or sign-in not set up
  | { status: 'loading' } // reading today's saved answer
  | { status: 'ready' }
  | { status: 'asking' }
  | { status: 'answered'; answer: string; provider: string; madeAt: string }
  | { status: 'used' }
  | { status: 'error'; message: string };

export const useRiskAdvice = () => {
  const fake = useContext(AdviceSourceContext);
  const { status: auth, user } = useAuth();
  const userId = auth === 'signed-in' ? user?.id : undefined;
  const source = useMemo(() => fake ?? (supabase && userId ? supabaseSource(userId) : null), [fake, userId]);
  const [state, setState] = useState<AdviceState>({ status: source ? 'loading' : 'idle' });
  const inflight = useRef<AbortController | null>(null);

  useEffect(() => {
    inflight.current?.abort(); // an answer for the previous account must not land here
    inflight.current = null;
    if (!source) {
      setState({ status: 'idle' });
      return;
    }
    const ctrl = new AbortController();
    setState({ status: 'loading' });
    source.readToday(dayIn(new Date()), ctrl.signal).then(
      (saved) => {
        if (!ctrl.signal.aborted) setState(saved ? { status: 'answered', answer: saved.answer, provider: saved.provider, madeAt: saved.createdAt } : { status: 'ready' });
      },
      () => {
        if (!ctrl.signal.aborted) setState({ status: 'ready' }); // the server still checks the day before any AI call
      },
    );
    return () => ctrl.abort();
  }, [source]);

  useEffect(() => () => {
    inflight.current?.abort();
    inflight.current = null;
  }, []);

  const ask = useCallback(
    async (body: string) => {
      if (!source) return;
      inflight.current?.abort();
      const ctrl = new AbortController();
      inflight.current = ctrl;
      setState({ status: 'asking' });
      const settle = (next: AdviceState) => {
        if (inflight.current !== ctrl) return; // aborted, or a newer request owns the state
        inflight.current = null;
        setState(next);
      };
      try {
        const token = await source.token();
        if (!token) return settle({ status: 'error', message: adviceErrorMessage(401) });
        const res = await source.send(body, token, AbortSignal.any([ctrl.signal, AbortSignal.timeout(TIMEOUT_MS)]));
        const data: unknown = await res.json().catch(() => null);
        const ok = res.ok ? parseAdviceResponse(data) : null;
        if (ok) return settle({ status: 'answered', answer: ok.answer, provider: ok.provider, madeAt: new Date().toISOString() });
        if (res.status === 429 && isUsedBody(data)) return settle({ status: 'used' });
        settle({ status: 'error', message: adviceErrorMessage(res.ok ? 0 : res.status) });
      } catch {
        settle({ status: 'error', message: adviceErrorMessage(0) });
      }
    },
    [source],
  );

  return { state, ask };
};
