// GET /api/profiles?symbols=AAPL,MSFT -> { status, countries: { AAPL: "US" }, currencies: { AAPL: "USD" }, errors: [{ symbol, reason }], asOf }.
// Finnhub /stock/profile2 (free plan), one call per US symbol, at most 25, in parallel (two requests each with the single retry: inside the
// 50-subrequest Worker cap). Kept apart from /api/names, which already spends up to 25 Yahoo calls per request. Country and filing currency
// are cached together for 30 days. A symbol with neither is simply absent; a failed lookup goes to errors (fixed reason). Without
// FINNHUB_API_KEY: 200, status 'unconfigured', nothing else. 400 on bad input, 429 over the profiles limit, 502 only when every lookup failed.
import { errorJson, json } from '../_lib/http';
import { lookupProfiles } from '../_lib/profiles';
import { profilesRateLimited } from '../_lib/ratelimit';
import { parseSymbols } from '../_lib/symbols';
import type { Env } from '../_lib/types';

const BROWSER_TTL = 86400; // a country or filing currency rarely changes; a partial answer is not kept
const SHORT_TTL = 300; // the unconfigured answer: soon right once the key is set

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = profilesRateLimited(request);
  if (limited) return limited;
  const parsed = parseSymbols(new URL(request.url).searchParams.get('symbols'));
  if ('error' in parsed) return errorJson(400, parsed.error);
  const asOf = new Date().toISOString();
  if (!env.FINNHUB_API_KEY) return json({ status: 'unconfigured', countries: {}, currencies: {}, errors: [], asOf }, SHORT_TTL);
  const { countries, currencies, errors, attempted } = await lookupProfiles(env, parsed.symbols);
  if (attempted > 0 && errors.length === attempted) return errorJson(502, 'profiles unavailable');
  return json({ status: 'ok', countries, currencies, errors, asOf }, errors.length === 0 ? BROWSER_TTL : 0);
};
