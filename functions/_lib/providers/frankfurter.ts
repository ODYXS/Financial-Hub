// Frankfurter (ECB reference rates, keyless). Verified live 2026-11-24:
// GET https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD,GBP -> {amount, base, date, rates:{USD:1.09,...}}.
import { ProviderError, fetchJson } from '../backoff';
import type { FxProvider } from '../types';
import { num } from './util';

export const parseFrankfurter = (body: unknown) => {
  const b = body as { base?: unknown; date?: unknown; rates?: Record<string, unknown> };
  if (typeof b?.base !== 'string' || typeof b.date !== 'string' || !b.rates || typeof b.rates !== 'object') throw new ProviderError('unexpected response');
  const rates: Record<string, number> = {};
  for (const [code, value] of Object.entries(b.rates)) {
    const rate = num(value);
    if (rate === null || rate <= 0) throw new ProviderError('unexpected response');
    rates[code] = rate;
  }
  return { base: b.base, rates, asOf: b.date, source: 'frankfurter' };
};

export const frankfurterProvider: FxProvider = {
  id: 'frankfurter',
  getRates: async (base, symbols) =>
    parseFrankfurter(await fetchJson(`https://api.frankfurter.dev/v1/latest?${new URLSearchParams({ base, symbols: symbols.join(',') })}`)),
};
