// Stooq daily CSV (EU quotes, keyless). UNVERIFIED LIVE: on 2026-11-24 stooq.com/q/d/l answers server fetches with a
// JavaScript proof-of-work page and /q/l returns 404, so this parser follows the documented CSV (Date,Open,High,Low,Close,Volume)
// and fails safely (ProviderError, chain falls through) on anything else. Not solving the challenge is deliberate.
import { ProviderError, fetchText } from '../backoff';
import { STOOQ_SUFFIX, currencyOf, suffixOf } from '../symbols';
import type { MarketDataProvider, Quote } from '../types';
import { num, perSymbol } from './util';

const HEADER = 'Date,Open,High,Low,Close,Volume';

// Last two daily closes give price and change. Stooq has no currency field, so EUR comes from the region rule.
export const parseStooqCsv = (symbol: string, csv: string): Quote => {
  const lines = csv.trim().split(/\r?\n/);
  if (lines[0] !== HEADER) throw new ProviderError('unexpected response');
  const rows = lines.slice(1).map((l) => l.split(','));
  if (rows.length < 2) throw new ProviderError('no data');
  const price = num(rows[rows.length - 1][4]);
  const prev = num(rows[rows.length - 2][4]);
  const date = rows[rows.length - 1][0];
  if (price === null || prev === null || prev === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ProviderError('unexpected response');
  const change = price - prev;
  return { symbol, price, change, changePct: (change / prev) * 100, currency: currencyOf('EU'), asOf: `${date}T00:00:00.000Z`, source: 'stooq' };
};

const ymd = (d: Date) => d.toISOString().slice(0, 10).replaceAll('-', '');

export const stooqProvider: MarketDataProvider = {
  id: 'stooq',
  supports: (region) => region === 'EU',
  getQuotes: (symbols) =>
    perSymbol(symbols, async (symbol) => {
      const code = STOOQ_SUFFIX[suffixOf(symbol)];
      if (!code) throw new ProviderError('unsupported exchange');
      const now = Date.now();
      const s = `${symbol.split('.')[0].toLowerCase()}.${code}`;
      const url = `https://stooq.com/q/d/l/?s=${encodeURIComponent(s)}&i=d&d1=${ymd(new Date(now - 10 * 864e5))}&d2=${ymd(new Date(now))}`;
      return parseStooqCsv(symbol, await fetchText(url));
    }),
};
