// GET /api/search?q=nvidia -> { results: [{ symbol, name, exchange, type, region }], asOf }. At most 8 US or euro-area stocks and ETFs, in
// Yahoo's relevance order. 400 on a q outside 2 to 40 characters, 429 over the search limit, 502 (fixed text) when Yahoo fails.
import { ProviderError } from '../_lib/backoff';
import { cached, TTL } from '../_lib/cache';
import { errorJson, json } from '../_lib/http';
import { searchYahoo } from '../_lib/providers/yahooSearch';
import { searchRateLimited } from '../_lib/ratelimit';
import { parseQuery } from '../_lib/search';
import type { Env, SearchResult } from '../_lib/types';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = searchRateLimited(request);
  if (limited) return limited;
  const parsed = parseQuery(new URL(request.url).searchParams.get('q'));
  if ('error' in parsed) return errorJson(400, parsed.error);
  try {
    // memory only (no KV): every typed prefix is its own key, and KV allows about 1000 writes a day
    const body = await cached<{ results: SearchResult[]; asOf: string }>({ ...env, MARKET_CACHE: undefined }, `search:${parsed.q.toLowerCase()}`, TTL.search, async () => ({
      results: await searchYahoo(parsed.q),
      asOf: new Date().toISOString(),
    }));
    return json(body, TTL.search);
  } catch (err) {
    if (!(err instanceof ProviderError)) throw err;
    return errorJson(502, 'search unavailable');
  }
};
