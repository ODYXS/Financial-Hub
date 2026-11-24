// GET /api/fx?base=EUR -> FxRates for every currency in FX_CURRENCIES. Frankfurter only: no fallback, no invented rates.
import { cached, TTL } from '../_lib/cache';
import { FX_CURRENCIES, isFxCurrency } from '../_lib/currencies';
import { errorJson, json } from '../_lib/http';
import { frankfurterProvider } from '../_lib/providers/frankfurter';
import { rateLimited } from '../_lib/ratelimit';
import type { Env, FxRates } from '../_lib/types';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = rateLimited(request);
  if (limited) return limited;
  const base = (new URL(request.url).searchParams.get('base') ?? '').toUpperCase();
  if (!isFxCurrency(base)) return errorJson(400, `base must be one of ${FX_CURRENCIES.join(', ')}`);
  try {
    const fx = await cached<FxRates>(env, `fx:${base}`, TTL.fx, async () => {
      const wanted = FX_CURRENCIES.filter((c) => c !== base);
      const got = await frankfurterProvider.getRates(base, wanted);
      if (got.base !== base || wanted.some((c) => !(c in got.rates))) throw new Error('incomplete rates');
      return { ...got, rates: { [base]: 1, ...got.rates } }; // the base against itself is 1 by definition
    });
    return json(fx, TTL.fx);
  } catch {
    return errorJson(502, 'fx provider unavailable');
  }
};
