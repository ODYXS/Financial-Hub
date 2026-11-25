// Pure rules for ticker search: query validation, text cleaning, and the parser/filter of Yahoo's search answer. No fetch here.
import { regionOf } from './symbols';
import type { SearchResult } from './types';

export const SEARCH_MAX_RESULTS = 8;
export const QUERY_MIN = 2;
export const QUERY_MAX = 40;
export const QUERY_ERROR = `q must be ${QUERY_MIN} to ${QUERY_MAX} characters`;
const NAME_MAX = 100;

// C0 and C1 control characters, DEL included
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;

// Trims and strips control characters. Whatever the caller sends goes into the upstream URL (encoded) and the cache key, so it is bounded here.
export const parseQuery = (raw: string | null): { q: string } | { error: string } => {
  const q = (raw ?? '').replace(CONTROL, '').trim();
  return q.length >= QUERY_MIN && q.length <= QUERY_MAX ? { q } : { error: QUERY_ERROR };
};

const clean = (value: unknown, max: number): string => (typeof value === 'string' ? value.replace(CONTROL, '').trim().slice(0, max).trim() : '');

// Yahoo's OTC venues: US-looking symbols (no dot) that trade over the counter, which this app does not offer.
const OTC_EXCHANGES = new Set(['PNK', 'OQB', 'OQX', 'OEM', 'OBB']);

// One Yahoo quote row as a result, or null when the app cannot use it (not a stock or ETF, unsupported symbol, no name, OTC).
const toResult = (item: Record<string, unknown>): SearchResult | null => {
  const symbol = clean(item?.symbol, 12).toUpperCase();
  const region = regionOf(symbol);
  const type = item?.quoteType === 'EQUITY' ? 'Equity' : item?.quoteType === 'ETF' ? 'ETF' : null;
  const exchange = clean(item?.exchDisp, 40) || clean(item?.exchange, 40);
  const name = clean(item?.longname, NAME_MAX) || clean(item?.shortname, NAME_MAX);
  if (!region || !type || !name) return null;
  if (OTC_EXCHANGES.has(clean(item?.exchange, 10)) || /otc/i.test(exchange)) return null;
  return { symbol, name, exchange, type, region };
};

// Keeps stocks and ETFs the app can value (regionOf non-null: US without a dot, euro-area suffixes). Futures, indices, funds, other
// countries' listings and OTC symbols are dropped. Yahoo's order (relevance) is kept; a repeated symbol is kept once.
export const parseYahooSearch = (body: unknown, limit = SEARCH_MAX_RESULTS): SearchResult[] => {
  const quotes = (body as { quotes?: unknown })?.quotes;
  if (!Array.isArray(quotes)) return [];
  const out: SearchResult[] = [];
  const seen = new Set<string>();
  for (const item of quotes as Record<string, unknown>[]) {
    if (out.length >= limit) break;
    const result = toResult(item);
    if (!result || seen.has(result.symbol)) continue;
    seen.add(result.symbol);
    out.push(result);
  }
  return out;
};

// Names lookup: the result for exactly the requested symbol (case-insensitive), or undefined.
export const matchSymbol = (results: SearchResult[], symbol: string): SearchResult | undefined =>
  results.find((r) => r.symbol === symbol.toUpperCase());

export const SECTOR_MAX = 40;

// What /api/names keeps per symbol: the company name and a short English sector label (absent when Yahoo gives none).
export type SymbolInfo = { name: string; sector?: string };

// ETFs have no sector on Yahoo's side: they are labelled "ETF". Otherwise the display sector, else the plain one.
const sectorOf = (item: Record<string, unknown>): string | undefined =>
  item?.quoteType === 'ETF' ? 'ETF' : clean(item?.sectorDisp, SECTOR_MAX) || clean(item?.sector, SECTOR_MAX) || undefined;

// Names lookup on the raw answer: name and sector of exactly the requested symbol, or undefined. Same filter as the suggestions.
export const lookupSymbol = (body: unknown, symbol: string): SymbolInfo | undefined => {
  const quotes = (body as { quotes?: unknown })?.quotes;
  if (!Array.isArray(quotes)) return undefined;
  for (const item of quotes as Record<string, unknown>[]) {
    const result = toResult(item);
    if (result?.symbol !== symbol.toUpperCase()) continue;
    const sector = sectorOf(item);
    return { name: result.name, ...(sector ? { sector } : {}) };
  }
  return undefined;
};
