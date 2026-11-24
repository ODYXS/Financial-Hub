// Live quotes from /api/quotes: chunked (25 max), de-duplicated, polled, paused while the tab is hidden, aborted on change or unmount.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Quote, QuoteError, QuotesResponse } from '../../../lib/apiTypes';
import { apiFetch } from './apiFetch';

export type QuotesStatus = 'idle' | 'loading' | 'ready' | 'error';

const CHUNK = 25;

// trimmed, uppercased, de-duplicated, empties dropped
export const normaliseSymbols = (symbols: string[]): string[] => [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))];

export const chunk = <T,>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

export const useLiveQuotes = (symbols: string[], intervalMs = 60000) => {
  const key = normaliseSymbols(symbols).join(',');
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [errors, setErrors] = useState<QuoteError[]>([]);
  const [status, setStatus] = useState<QuotesStatus>('idle');
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const runRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    const list = key ? key.split(',') : [];
    if (list.length === 0) {
      setQuotes({});
      setErrors([]);
      setStatus('idle');
      runRef.current = () => undefined;
      return;
    }
    let ctrl: AbortController | null = null;

    const run = () => {
      if (document.hidden) return;
      ctrl?.abort(); // a newer poll replaces one still in flight
      const { signal } = (ctrl = new AbortController());
      setStatus((s) => (s === 'ready' ? s : 'loading'));
      const chunks = chunk(list, CHUNK);
      void Promise.allSettled(chunks.map((c) => apiFetch<QuotesResponse>(`/api/quotes?symbols=${encodeURIComponent(c.join(','))}`, { signal }))).then((results) => {
        if (signal.aborted) return;
        const fresh: Record<string, Quote> = {};
        const errs: QuoteError[] = [];
        const failed = new Set<string>();
        let succeeded = 0;
        results.forEach((r, i) => {
          if (r.status === 'fulfilled') {
            succeeded += 1;
            r.value.quotes.forEach((q) => (fresh[q.symbol.toUpperCase()] = q));
            errs.push(...r.value.errors);
          } else {
            const reason = r.reason instanceof Error ? r.reason.message : 'Request failed.';
            chunks[i].forEach((symbol) => {
              failed.add(symbol);
              errs.push({ symbol, reason });
            });
          }
        });
        // a failed chunk keeps its previous quotes (they carry their own asOf); anything else is replaced
        setQuotes((prev) => {
          const next = { ...fresh };
          failed.forEach((s) => prev[s] && (next[s] = prev[s]));
          return next;
        });
        setErrors(errs);
        setStatus(succeeded > 0 ? 'ready' : 'error');
        if (succeeded > 0) setLastUpdated(new Date());
      });
    };

    const onVisible = () => {
      if (!document.hidden) run();
    };
    runRef.current = run;
    run();
    const id = setInterval(run, intervalMs);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      ctrl?.abort();
    };
  }, [key, intervalMs]);

  const refresh = useCallback(() => runRef.current(), []);

  return { quotes, errors, status, lastUpdated, refresh };
};
