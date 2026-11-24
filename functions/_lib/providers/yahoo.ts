// Yahoo Finance chart endpoint. UNOFFICIAL and undocumented: secondary fallback only, may break or block at any time.
import { ProviderError, fetchJson } from '../backoff';
import { currencyOf, regionOf } from '../symbols';
import type { HistoryRange, HistorySeries, MarketDataProvider, Quote } from '../types';
import { isoFromUnix, num, perSymbol } from './util';

// Verified live 2026-11-24: without a User-Agent Yahoo answers 429.
export const HEADERS = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' };

// range=1d makes meta.chartPreviousClose the previous session close (range=5d gives the close before the window).
export const parseYahooChart = (symbol: string, body: unknown): Quote => {
  const meta = (body as { chart?: { result?: { meta?: Record<string, unknown> }[] | null } })?.chart?.result?.[0]?.meta;
  const price = num(meta?.regularMarketPrice);
  const prev = num(meta?.chartPreviousClose);
  const time = num(meta?.regularMarketTime);
  const region = regionOf(symbol);
  if (!region || price === null || prev === null || prev === 0 || time === null) throw new ProviderError('no data');
  const change = price - prev;
  return { symbol, price, change, changePct: (change / prev) * 100, currency: currencyOf(region), asOf: isoFromUnix(time), source: 'yahoo' };
};

export const yahooProvider: MarketDataProvider = {
  id: 'yahoo',
  supports: () => true,
  getQuotes: (symbols) =>
    perSymbol(symbols, async (symbol) =>
      parseYahooChart(symbol, await fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`, { headers: HEADERS })),
    ),
};

// History: one chart request per symbol (the free plan allows 50 subrequests per invocation, so 25 symbols
// with one retry each is the ceiling). Verified live 2026-11-24: weekly bars keep 5y near 260 points.
export const HISTORY_PARAMS: Record<HistoryRange, { range: string; interval: string }> = {
  '1m': { range: '1mo', interval: '1d' },
  '3m': { range: '3mo', interval: '1d' },
  '6m': { range: '6mo', interval: '1d' },
  '1y': { range: '1y', interval: '1d' },
  '5y': { range: '5y', interval: '1wk' },
};

const dayFormats = new Map<string, Intl.DateTimeFormat>();

// The exchange's local calendar date for a bar, DST-correct (meta.gmtoffset is only today's offset).
const localDay = (seconds: number, timeZone: unknown, gmtoffset: number | null): string => {
  try {
    if (typeof timeZone === 'string' && timeZone) {
      let fmt = dayFormats.get(timeZone);
      if (!fmt) dayFormats.set(timeZone, (fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })));
      return fmt.format(new Date(seconds * 1000));
    }
  } catch {
    // unknown zone name: fall back to the fixed offset
  }
  return new Date((seconds + (gmtoffset ?? 0)) * 1000).toISOString().slice(0, 10);
};

const round4 = (n: number) => Math.round(n * 1e4) / 1e4;

// Drops null / NaN / non-positive closes, keeps one point per date (the later bar wins), ascending.
export const parseYahooHistory = (symbol: string, body: unknown): HistorySeries => {
  const result = (body as { chart?: { result?: { meta?: Record<string, unknown>; timestamp?: unknown; indicators?: { quote?: { close?: unknown }[] } }[] | null } })?.chart?.result?.[0];
  const closes = result?.indicators?.quote?.[0]?.close;
  const stamps = result?.timestamp;
  const region = regionOf(symbol);
  if (!result || !region || !Array.isArray(stamps) || !Array.isArray(closes)) throw new ProviderError('no data');
  const gmtoffset = num(result.meta?.gmtoffset);
  const byDay = new Map<string, number>();
  stamps.forEach((ts, i) => {
    const seconds = num(ts);
    const close = num(closes[i]);
    if (seconds !== null && close !== null && close > 0) byDay.set(localDay(seconds, result.meta?.exchangeTimezoneName, gmtoffset), round4(close));
  });
  if (byDay.size === 0) throw new ProviderError('no data');
  const points = [...byDay].map(([t, c]) => ({ t, c })).sort((a, b) => (a.t < b.t ? -1 : 1));
  return { symbol, currency: currencyOf(region), points };
};

export const getYahooHistory = async (symbol: string, range: HistoryRange): Promise<HistorySeries> => {
  const { range: r, interval } = HISTORY_PARAMS[range];
  return parseYahooHistory(symbol, await fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${r}`, { headers: HEADERS }));
};
