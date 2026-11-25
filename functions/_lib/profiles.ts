// Company profile lookups for /api/profiles: the headquarters country of each US symbol, one Finnhub call each, cached 30 days per symbol.
import { ProviderError } from './backoff';
import { cached, TTL } from './cache';
import { finnhubProvider } from './providers/finnhub';
import { regionOf } from './symbols';
import type { Env } from './types';

class NoCountry extends Error {}

export const profileKey = (symbol: string) => `profile:v1:${symbol}`;

// Absent = unknown or failed. A symbol Finnhub has no country for, or a failed call, is not cached. Euro-area symbols are skipped:
// the free plan covers US companies, so a call would only spend quota. Never throws.
export const lookupCountries = async (env: Env, symbols: string[]) => {
  const provider = finnhubProvider(env);
  const wanted = symbols.filter((s) => regionOf(s) === 'US');
  const settled = await Promise.allSettled(
    wanted.map((symbol) =>
      cached<string>(env, profileKey(symbol), TTL.profiles, async () => {
        const country = await provider.getCountry!(symbol);
        if (!country) throw new NoCountry();
        return country;
      }),
    ),
  );
  const countries: Record<string, string> = {};
  const errors: { symbol: string; reason: string }[] = [];
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') countries[wanted[i]] = r.value;
    else if (!(r.reason instanceof NoCountry)) errors.push({ symbol: wanted[i], reason: `finnhub: ${r.reason instanceof ProviderError ? r.reason.message : 'upstream error'}` });
  });
  return { countries, errors, attempted: wanted.length };
};
