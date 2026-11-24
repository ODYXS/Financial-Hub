// Portfolio history for the line chart. Four hooks:
//   useSymbolHistory(symbols, range) -> { histories, status, errors, refresh }
//     Fetches /api/history once per (symbol set, range): chunked (25 max), de-duplicated, no polling, aborted on change or unmount.
//     histories is keyed by upper-case symbol and is {} until the data for the CURRENT range and symbols has arrived (never stale-range data).
//     status: 'idle' (no symbols) | 'loading' | 'ready' (at least one chunk answered; check errors for symbols that did not) | 'error'.
//     refresh() refetches; the previous data stays visible meanwhile (after an error it goes back to 'loading').
//   usePortfolioHistory(positions, range): the same for the tickers of the positions.
//   usePortfolioSeries(positions, range) -> { series, status, errors, refresh, ratesStatus }
//     The above plus the display currency and FX rates from useCurrency(), run through portfolioSeries (src/lib/portfolioSeries.ts).
//     series.points / staleSymbols / approximations are ready for the chart. Pass a stable positions array (usePositions does) to keep the memo.
//   useEvolution(positions) -> { range, setRange, series, shownRange, status, refresh }
//     The range selector's state plus usePortfolioSeries, where `series` keeps the last settled data (of `shownRange`) while another range loads,
//     so the chart dims instead of going blank. null until the first data, and again with no positions.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { HistoryError, HistoryRange, HistoryResponse, HistorySeries } from '../../../lib/apiTypes';
import { portfolioSeries } from '../../../lib/portfolioSeries';
import type { PortfolioSeries } from '../../../lib/portfolioSeries';
import type { Position } from '../../../lib/portfolio';
import { DEFAULT_RANGE, historyPath } from '../evolutionMath';
import { apiFetch } from './apiFetch';
import { useCurrency } from './CurrencyContext';
import { chunk, normaliseSymbols } from './useLiveQuotes';

export type HistoryStatus = 'idle' | 'loading' | 'ready' | 'error';

const CHUNK = 25;
const NO_HISTORIES: Record<string, HistorySeries> = {};
const NO_ERRORS: HistoryError[] = [];

type Loaded = { tag: string; histories: Record<string, HistorySeries>; errors: HistoryError[]; status: 'ready' | 'error' };

export const useSymbolHistory = (symbols: string[], range: HistoryRange) => {
  const key = normaliseSymbols(symbols).join(',');
  const tag = `${range}|${key}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!key) return;
    const ctrl = new AbortController();
    const chunks = chunk(key.split(','), CHUNK);
    void Promise.allSettled(
      chunks.map((c) => apiFetch<HistoryResponse>(historyPath(c, range), { signal: ctrl.signal, timeoutMs: 20000 })),
    ).then((results) => {
      if (ctrl.signal.aborted) return;
      const fresh: Record<string, HistorySeries> = {};
      const errors: HistoryError[] = [];
      const failed: string[] = [];
      let succeeded = 0;
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') {
          succeeded += 1;
          r.value.series.forEach((s) => (fresh[s.symbol.toUpperCase()] = s));
          errors.push(...r.value.errors);
        } else {
          const reason = r.reason instanceof Error ? r.reason.message : 'Request failed.';
          chunks[i].forEach((symbol) => {
            failed.push(symbol);
            errors.push({ symbol, reason });
          });
        }
      });
      // a refresh that loses a chunk keeps that chunk's previous closes
      setLoaded((prev) => {
        const histories = { ...fresh };
        if (prev?.tag === tag) failed.forEach((s) => prev.histories[s] && (histories[s] = prev.histories[s]));
        return { tag, histories, errors, status: succeeded > 0 ? 'ready' : 'error' };
      });
    });
    return () => ctrl.abort();
  }, [key, range, nonce, tag]);

  const refresh = useCallback(() => {
    setLoaded((l) => (l?.status === 'error' ? null : l)); // a retry after a failure shows as loading again
    setNonce((n) => n + 1);
  }, []);
  const current = loaded?.tag === tag ? loaded : null;
  const status: HistoryStatus = !key ? 'idle' : (current?.status ?? 'loading');
  return { histories: current?.histories ?? NO_HISTORIES, status, errors: current?.errors ?? NO_ERRORS, refresh };
};

export const usePortfolioHistory = (positions: Position[], range: HistoryRange) => useSymbolHistory(positions.map((p) => p.ticker), range);

export const usePortfolioSeries = (positions: Position[], range: HistoryRange) => {
  const { histories, status, errors, refresh } = usePortfolioHistory(positions, range);
  const { rates, currency, ratesStatus } = useCurrency();
  const series = useMemo(
    () => portfolioSeries({ positions, histories, rates: rates ?? {}, displayCurrency: currency, range }),
    [positions, histories, rates, currency, range],
  );
  return { series, status, errors, refresh, ratesStatus };
};

export const useEvolution = (positions: Position[]) => {
  const [range, setRange] = useState<HistoryRange>(DEFAULT_RANGE);
  const { series, status, refresh, ratesStatus } = usePortfolioSeries(positions, range);
  // until the rates have answered, foreign positions would be left out of the series: that is loading, not data
  const settled = status === 'ready' && ratesStatus !== 'loading';
  const kept = useRef<{ series: PortfolioSeries; range: HistoryRange } | null>(null);
  if (settled && kept.current?.series !== series) kept.current = { series, range };
  else if (status === 'idle') kept.current = null;
  const state: HistoryStatus = settled ? 'ready' : status === 'ready' ? 'loading' : status;
  return { range, setRange, series: kept.current?.series ?? null, shownRange: kept.current?.range ?? range, status: state, refresh };
};

export type Evolution = ReturnType<typeof useEvolution>;
