// GET /api/names?symbols=AAPL,MC.PA -> { names: { AAPL: "Apple Inc." }, errors: [{ symbol, reason }], asOf }. One Yahoo search per symbol (at most 25,
// two requests each with the single retry: inside the 50-subrequest free-plan limit), each name cached 7 days. A symbol Yahoo does not know is
// simply absent; a failed lookup goes to errors (fixed reason). 400 on bad input, 429 over the search limit, 502 only when every lookup failed.
import { ProviderError } from '../_lib/backoff';
import { cached, TTL } from '../_lib/cache';
import { errorJson, json } from '../_lib/http';
import { searchYahoo } from '../_lib/providers/yahooSearch';
import { searchRateLimited } from '../_lib/ratelimit';
import { matchSymbol } from '../_lib/search';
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
      cached<string>(env, `name:${symbol}`, TTL.names, async () => {
        const hit = matchSymbol(await searchYahoo(symbol), symbol);
        if (!hit) throw new NoMatch(); // not cached: a miss may be a ranking glitch
        return hit.name;
      }),
    ),
  );
  const names: Record<string, string> = {};
  const errors: { symbol: string; reason: string }[] = [];
  settled.forEach((r, i) => {
    const symbol = parsed.symbols[i];
    if (r.status === 'fulfilled') names[symbol] = r.value;
    else if (!(r.reason instanceof NoMatch)) errors.push({ symbol, reason: `yahoo: ${r.reason instanceof ProviderError ? r.reason.message : 'upstream error'}` });
  });
  if (errors.length === parsed.symbols.length) return errorJson(502, 'names unavailable');
  return json({ names, errors, asOf: new Date().toISOString() }, errors.length === 0 ? BROWSER_TTL : 0);
};
