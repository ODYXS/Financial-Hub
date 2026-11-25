// Yahoo Finance search endpoint (ticker and company-name lookup). UNOFFICIAL and undocumented: it may block or change at any time,
// so callers treat a failure as "no suggestions", never as a broken page. Verified live 2026-11-25 with the User-Agent below.
import { fetchJson } from '../backoff';
import { parseYahooSearch } from '../search';
import type { SearchResult } from '../types';
import { HEADERS } from './yahoo';

// Yahoo is asked for 8 quotes and no news or lists; the filter then keeps at most 8 of them. The raw answer feeds /api/names (it needs the sector).
export const fetchYahooSearch = (q: string): Promise<unknown> =>
  fetchJson(`https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=8&newsCount=0&listsCount=0`, { headers: HEADERS });

export const searchYahoo = async (q: string): Promise<SearchResult[]> => parseYahooSearch(await fetchYahooSearch(q));
