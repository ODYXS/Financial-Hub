// Small helpers shared by the quote providers.
import { ProviderError } from '../backoff';
import type { Quote } from '../types';

export const isoFromUnix = (seconds: number): string => new Date(seconds * 1000).toISOString();

export const num = (value: unknown): number | null => {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

// Runs one request per symbol. Failed symbols are left out; if all fail, the first failure is rethrown.
export const perSymbol = async (symbols: string[], fn: (symbol: string) => Promise<Quote>): Promise<Quote[]> => {
  const results = await Promise.allSettled(symbols.map(fn));
  const quotes = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (quotes.length === 0 && results.length > 0) {
    const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    throw failed?.reason instanceof ProviderError ? failed.reason : new ProviderError('upstream error');
  }
  return quotes;
};
