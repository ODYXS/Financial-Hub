// Company profile lookups for /api/profiles: the headquarters country and the filing currency of each US symbol, one Finnhub call each, cached 30 days per symbol.
import { ProviderError } from './backoff';
import { cached, TTL } from './cache';
import { finnhubProvider } from './providers/finnhub';
import { regionOf } from './symbols';
import type { Env } from './types';

class NoProfile extends Error {}

// v2 holds { country?, currency? }; the v1 entries (a bare country string) are never read.
export const profileKey = (symbol: string) => `profile:v2:${symbol}`;

type Stored = { country?: string; currency?: string };

// Absent = unknown or failed. A symbol Finnhub has neither a country nor a currency for, or a failed call, is not cached. Euro-area symbols are skipped:
// the free plan covers US companies, so a call would only spend quota. Never throws.
export const lookupProfiles = async (env: Env, symbols: string[]) => {
  const provider = finnhubProvider(env);
  const wanted = symbols.filter((s) => regionOf(s) === 'US');
  const settled = await Promise.allSettled(
    wanted.map((symbol) =>
      cached<Stored>(env, profileKey(symbol), TTL.profiles, async () => {
        const { country, currency } = await provider.getProfile!(symbol);
        if (!country && !currency) throw new NoProfile();
        return { ...(country ? { country } : {}), ...(currency ? { currency } : {}) };
      }),
    ),
  );
  const countries: Record<string, string> = {};
  const currencies: Record<string, string> = {};
  const errors: { symbol: string; reason: string }[] = [];
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      if (r.value.country) countries[wanted[i]] = r.value.country;
      if (r.value.currency) currencies[wanted[i]] = r.value.currency;
    } else if (!(r.reason instanceof NoProfile)) errors.push({ symbol: wanted[i], reason: `finnhub: ${r.reason instanceof ProviderError ? r.reason.message : 'upstream error'}` });
  });
  return { countries, currencies, errors, attempted: wanted.length };
};
