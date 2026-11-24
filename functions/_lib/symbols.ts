// Ticker rules: canonical symbols are Yahoo-style (MC.PA, BRK-B). Region comes from the suffix.
import type { Region } from './types';

const SYMBOL_RE = /^[A-Za-z0-9.-]{1,12}$/;
export const MAX_SYMBOLS = 25;

// Euro-area exchange suffixes we accept.
export const EURO_SUFFIXES = ['PA', 'DE', 'AS', 'MI', 'MC', 'BR', 'LS', 'HE', 'VI', 'IR'] as const;

// unverified: Stooq blocks server fetches with a proof-of-work page (checked 2026-11-24), so none of these answered live.
export const STOOQ_SUFFIX: Record<string, string> = {
  PA: 'fr', DE: 'de', AS: 'nl', MI: 'it', MC: 'es', BR: 'be', LS: 'pt', HE: 'fi', VI: 'at', IR: 'ie',
};

// unverified: Twelve Data exchange codes (MICs) from its documentation, no key to test with.
export const TWELVE_EXCHANGE: Record<string, string> = {
  PA: 'XPAR', DE: 'XETR', AS: 'XAMS', MI: 'XMIL', MC: 'XMAD', BR: 'XBRU', LS: 'XLIS', HE: 'XHEL', VI: 'XWBO', IR: 'XDUB',
};

export const isValidSymbol = (symbol: string): boolean => SYMBOL_RE.test(symbol);

export const suffixOf = (symbol: string): string => symbol.toUpperCase().split('.')[1] ?? '';

// null = invalid or unsupported (reject).
export const regionOf = (symbol: string): Region | null => {
  if (!isValidSymbol(symbol)) return null;
  const parts = symbol.toUpperCase().split('.');
  if (parts.length === 1) return 'US';
  if (parts.length === 2 && parts[0] !== '' && (EURO_SUFFIXES as readonly string[]).includes(parts[1])) return 'EU';
  return null;
};

export const currencyOf = (region: Region): string => (region === 'US' ? 'USD' : 'EUR');

// Parses ?symbols=a,b: uppercases, dedupes; rejects bad, unsupported, empty or more than 25.
export const parseSymbols = (raw: string | null): { symbols: string[] } | { error: string } => {
  const symbols = [...new Set((raw ?? '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean))];
  if (symbols.length === 0) return { error: 'symbols is required' };
  if (symbols.length > MAX_SYMBOLS) return { error: `at most ${MAX_SYMBOLS} symbols` };
  if (symbols.some((s) => regionOf(s) === null)) return { error: 'invalid or unsupported symbol' };
  return { symbols };
};
