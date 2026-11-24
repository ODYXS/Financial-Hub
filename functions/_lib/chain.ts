// Runs quote providers in order per region; symbols a provider did not answer go to the next one.
import { ProviderError } from './backoff';
import { finnhubProvider } from './providers/finnhub';
import { stooqProvider } from './providers/stooq';
import { twelveDataProvider } from './providers/twelvedata';
import { yahooProvider } from './providers/yahoo';
import { regionOf } from './symbols';
import type { Env, MarketDataProvider, Quote, Region } from './types';

export type QuoteError = { symbol: string; reason: string };

// Note: Cloudflare's free plan allows 50 subrequests per invocation; 25 symbols falling through three
// per-symbol providers can exceed that. shortcut: raise the plan or batch, if long fallback chains show up.
export const providersFor = (env: Env): Record<Region, MarketDataProvider[]> => ({
  US: [finnhubProvider(env), yahooProvider],
  // Stooq last: its quote CSV answered 404 and its daily CSV sits behind a challenge when checked (2026-11-24), so it only costs a request if it goes first.
  EU: [twelveDataProvider(env), yahooProvider, stooqProvider],
});

export const runChain = async (
  symbols: string[],
  providers: Record<Region, MarketDataProvider[]>,
): Promise<{ quotes: Quote[]; errors: QuoteError[] }> => {
  const quotes: Quote[] = [];
  const errors: QuoteError[] = [];
  for (const region of ['US', 'EU'] as const) {
    let remaining = symbols.filter((s) => regionOf(s) === region);
    const notes = new Map<string, string[]>(remaining.map((s) => [s, []]));
    for (const provider of providers[region]) {
      if (remaining.length === 0) break;
      if (!provider.supports(region)) continue;
      let answered: Quote[] = [];
      try {
        answered = await provider.getQuotes(remaining);
      } catch (err) {
        const reason = `${provider.id}: ${err instanceof ProviderError ? err.message : 'upstream error'}`;
        remaining.forEach((s) => notes.get(s)?.push(reason));
        continue;
      }
      const got = new Set(answered.map((q) => q.symbol));
      quotes.push(...answered);
      remaining.filter((s) => !got.has(s)).forEach((s) => notes.get(s)?.push(`${provider.id}: no data`));
      remaining = remaining.filter((s) => !got.has(s));
    }
    for (const symbol of remaining) errors.push({ symbol, reason: notes.get(symbol)?.join('; ') || 'no provider available' });
  }
  return { quotes, errors };
};
