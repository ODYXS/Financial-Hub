// GET /api/names?symbols=AAPL,MC.PA -> { names: { AAPL: "Apple Inc." }, sectors: { AAPL: "Technology" }, errors: [{ symbol, reason }], asOf }.
// One Yahoo search per symbol (at most 25, two requests each with the single retry: inside the 50-subrequest free-plan limit), name and
// sector cached together 7 days. A symbol Yahoo does not know is simply absent, and so is a missing sector (ETFs read "ETF"); a failed
// lookup goes to errors (fixed reason). 400 on bad input, 429 over the search limit, 502 only when every lookup failed.
import { ProviderError } from '../_lib/backoff';
import { cached, TTL } from '../_lib/cache';
import { errorJson, json } from '../_lib/http';
import { fetchYahooSearch } from '../_lib/providers/yahooSearch';
import { searchRateLimited } from '../_lib/ratelimit';
import { lookupSymbol } from '../_lib/search';
import type { SymbolInfo } from '../_lib/search';
import { parseSymbols } from '../_lib/symbols';
import type { Env } from '../_lib/types';

class NoMatch extends Error {}

const BROWSER_TTL = 86400; // the response as a whole stays a day in the browser; a partial answer is not kept

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = searchRateLimited(request);
  if (limited) return limited;
  const parsed = parseSymbols(new URL(request.url).searchParams.get('symbols'));
  if ('error' in parsed) return errorJson(400, parsed.error);
  const settled = await Promise.allSettled(
    parsed.symbols.map((symbol) =>
      // v2: the entry holds name and sector. Old name-only entries (key `name:SYMBOL`) are never read, so they cannot hide a sector.
      cached<SymbolInfo>(env, `name:v2:${symbol}`, TTL.names, async () => {
        const hit = lookupSymbol(await fetchYahooSearch(symbol), symbol);
        if (!hit) throw new NoMatch(); // not cached: a miss may be a ranking glitch
        return hit;
      }),
    ),
  );
  const names: Record<string, string> = {};
  const sectors: Record<string, string> = {};
  const errors: { symbol: string; reason: string }[] = [];
  settled.forEach((r, i) => {
    const symbol = parsed.symbols[i];
    if (r.status === 'fulfilled') {
      names[symbol] = r.value.name;
      if (r.value.sector) sectors[symbol] = r.value.sector;
    } else if (!(r.reason instanceof NoMatch)) errors.push({ symbol, reason: `yahoo: ${r.reason instanceof ProviderError ? r.reason.message : 'upstream error'}` });
  });
  if (errors.length === parsed.symbols.length) return errorJson(502, 'names unavailable');
  return json({ names, sectors, errors, asOf: new Date().toISOString() }, errors.length === 0 ? BROWSER_TTL : 0);
};
