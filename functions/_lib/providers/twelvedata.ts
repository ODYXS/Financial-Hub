// Twelve Data /quote (EU quotes). UNTESTED against the live API: no key was available, shapes follow its documentation.
// The key goes in the Authorization header, never in the URL. Free tier is documented as 8 calls/min, 800/day (unverified).
import { ProviderError, fetchJson } from '../backoff';
import { TWELVE_EXCHANGE, currencyOf, suffixOf } from '../symbols';
import type { Env, MarketDataProvider, Quote } from '../types';
import { isoFromUnix, num, perSymbol } from './util';

export const parseTwelveQuote = (symbol: string, body: unknown): Quote => {
  const q = body as Record<string, unknown>;
  const price = num(q?.close);
  const change = num(q?.change);
  const changePct = num(q?.percent_change);
  const ts = num(q?.timestamp);
  if (q?.status === 'error' || price === null || change === null || changePct === null || ts === null) throw new ProviderError('no data');
  return { symbol, price, change, changePct, currency: currencyOf('EU'), asOf: isoFromUnix(ts), source: 'twelvedata' };
};

export const twelveDataProvider = (env: Env): MarketDataProvider => ({
  id: 'twelvedata',
  supports: (region) => region === 'EU' && !!env.TWELVE_DATA_API_KEY,
  getQuotes: (symbols) =>
    perSymbol(symbols, async (symbol) => {
      const exchange = TWELVE_EXCHANGE[suffixOf(symbol)];
      if (!exchange) throw new ProviderError('unsupported exchange');
      const url = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(symbol.split('.')[0])}&exchange=${exchange}`;
      return parseTwelveQuote(symbol, await fetchJson(url, { headers: { Authorization: `apikey ${env.TWELVE_DATA_API_KEY}` } }));
    }),
});
