// Market check on entry, the requests side (rules are in ../marketCheck.ts). One hook per form:
//   lookup(ticker) -> QuoteLookup   one /api/quotes call per ticker for the life of the form (a failure is never remembered)
//   checkPrice(ticker, buyDate, price) -> warning text | null   at most one /api/history call; any failure means null (never blocks)
//   preview                         the lookup of the ticker being typed, once it is valid and has settled for 500 ms or lost focus
//   onBlur                          look up now instead of waiting
// Every request is cancelled when the form closes. A result for a ticker that is no longer the one shown is never shown.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { HistoryResponse, QuotesResponse } from '../../../lib/apiTypes';
import { validateWatchlistTicker } from '../../../lib/portfolio';
import { localToday } from '../dashboardMath';
import { historyPath } from '../evolutionMath';
import { classifyQuote, priceWarning, rangeForDate } from '../marketCheck';
import type { QuoteLookup } from '../marketCheck';
import { apiFetch } from './apiFetch';

const TIMEOUT_MS = 8000;
const DEBOUNCE_MS = 500;
const FAILED: QuoteLookup = { kind: 'failed' };

export type Preview = QuoteLookup | 'checking' | null; // null = nothing to show yet

type Shown = { key: string; result: QuoteLookup | null }; // result null = still checking

export const useMarketCheck = (ticker: string) => {
  const ctrl = useRef<AbortController | null>(null);
  const cache = useRef(new Map<string, Promise<QuoteLookup>>());
  useEffect(() => {
    const c = (ctrl.current = new AbortController());
    return () => c.abort();
  }, []);

  const lookup = useCallback((raw: string): Promise<QuoteLookup> => {
    const key = raw.trim().toUpperCase();
    let hit = cache.current.get(key);
    if (!hit) {
      hit = apiFetch<QuotesResponse>(`/api/quotes?symbols=${encodeURIComponent(key)}`, { signal: ctrl.current?.signal, timeoutMs: TIMEOUT_MS })
        .then((res) => classifyQuote(key, res), () => FAILED)
        .then((r) => {
          if (r.kind === 'failed') cache.current.delete(key);
          return r;
        });
      cache.current.set(key, hit);
    }
    return hit;
  }, []);

  const checkPrice = useCallback(async (raw: string, buyDate: string, price: number): Promise<string | null> => {
    const symbol = raw.trim().toUpperCase();
    const range = rangeForDate(buyDate, localToday());
    if (!range) return null;
    try {
      const res = await apiFetch<HistoryResponse>(historyPath([symbol], range), { signal: ctrl.current?.signal, timeoutMs: TIMEOUT_MS });
      const series = res.series.find((s) => s.symbol.toUpperCase() === symbol);
      return series ? priceWarning({ symbol, currency: series.currency, points: series.points, range, buyDate, price }) : null;
    } catch {
      return null;
    }
  }, []);

  const key = ticker.trim().toUpperCase();
  const valid = validateWatchlistTicker(key).ok;
  const [target, setTarget] = useState(''); // the ticker to look up: set after the debounce or on blur
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    if (!valid) return setTarget('');
    const id = setTimeout(() => setTarget(key), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [key, valid]);

  useEffect(() => {
    if (!target) return setShown(null);
    let live = true;
    setShown({ key: target, result: null });
    void lookup(target).then((result) => live && setShown({ key: target, result }));
    return () => {
      live = false;
    };
  }, [target, lookup]);

  const onBlur = useCallback(() => valid && setTarget(key), [valid, key]);
  const preview: Preview = shown?.key === key ? (shown.result ?? 'checking') : null;
  return { lookup, checkPrice, preview, onBlur };
};
