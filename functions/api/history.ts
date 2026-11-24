// GET /api/history?symbols=AAPL,MC.PA&range=1m|3m|6m|1y|5y (default 1y) -> { series, errors, range, asOf }.
// Daily closes (weekly for 5y) from Yahoo's keyless chart endpoint, one request per symbol. Each symbol+range is cached
// 6 h on its own. Partial success is normal; 400 on bad input, 502 only when no symbol answered.
import { ProviderError } from '../_lib/backoff';
import { cached, TTL } from '../_lib/cache';
import { errorJson, json } from '../_lib/http';
import { getYahooHistory } from '../_lib/providers/yahoo';
import { rateLimited } from '../_lib/ratelimit';
import { parseSymbols } from '../_lib/symbols';
import type { Env, HistoryRange, HistorySeries } from '../_lib/types';

const RANGES: HistoryRange[] = ['1m', '3m', '6m', '1y', '5y'];

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = rateLimited(request);
  if (limited) return limited;
  const params = new URL(request.url).searchParams;
  const range = (params.get('range') ?? '1y').toLowerCase();
  if (!(RANGES as string[]).includes(range)) return errorJson(400, `range must be one of ${RANGES.join(', ')}`);
  const parsed = parseSymbols(params.get('symbols'));
  if ('error' in parsed) return errorJson(400, parsed.error);
  // <= 25 symbols, one upstream request each (two with the single retry in backoff.ts): inside the 50-subrequest free-plan limit.
  const settled = await Promise.allSettled(
    parsed.symbols.map((symbol) => cached<HistorySeries>(env, `history:${symbol}:${range}`, TTL.history, () => getYahooHistory(symbol, range as HistoryRange))),
  );
  const series: HistorySeries[] = [];
  const errors: { symbol: string; reason: string }[] = [];
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') series.push(r.value);
    else errors.push({ symbol: parsed.symbols[i], reason: `yahoo: ${r.reason instanceof ProviderError ? r.reason.message : 'upstream error'}` });
  });
  if (series.length === 0) return errorJson(502, 'history unavailable');
  return json({ series, errors, range, asOf: new Date().toISOString() }, errors.length === 0 ? TTL.history : 0);
};
