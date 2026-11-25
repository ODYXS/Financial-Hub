// Finnhub (US). UNTESTED against the live API: no key was available, shapes follow its documentation.
// The key goes in the X-Finnhub-Token header, never in the URL. Free tier is documented as 60 calls/min, US stocks (unverified).
import { ProviderError, fetchJson } from '../backoff';
import type { BasicFinancials, EarningsEvent, EarningsHour, Env, MarketDataProvider, NewsItem, Quote } from '../types';
import { isoFromUnix, num, perSymbol } from './util';

const BASE = 'https://finnhub.io/api/v1';

// Finnhub writes class shares with a dot (BRK.B), the canonical form uses a dash.
const toFinnhub = (symbol: string) => symbol.replaceAll('-', '.');

export const parseFinnhubQuote = (symbol: string, body: unknown): Quote => {
  const q = body as Record<string, unknown>;
  const price = num(q?.c);
  const prev = num(q?.pc);
  const t = num(q?.t);
  // Unknown symbols come back as all zeros.
  if (price === null || !price || t === null || !t) throw new ProviderError('no data');
  const change = num(q.d) ?? (prev === null ? 0 : price - prev);
  const changePct = num(q.dp) ?? (prev ? (change / prev) * 100 : 0);
  return { symbol, price, change, changePct, currency: 'USD', asOf: isoFromUnix(t), source: 'finnhub' };
};

// Finnhub documents `country` as the headquarters country without stating the format; in practice an ISO 3166 two-letter code. Anything else is ignored.
export const parseFinnhubCountry = (body: unknown): string | null => {
  const country = (body as { country?: unknown } | null)?.country;
  const code = typeof country === 'string' ? country.trim().toUpperCase() : '';
  return /^[A-Z]{2}$/.test(code) ? code : null;
};

// `currency` is documented as "Currency used in company filings", format not guaranteed. Exactly three ASCII letters (upper-cased) or ignored.
export const parseFinnhubCurrency = (body: unknown): string | null => {
  const currency = (body as { currency?: unknown } | null)?.currency;
  const code = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
  return /^[A-Z]{3}$/.test(code) ? code : null;
};

const HOURS: readonly string[] = ['bmo', 'amc', 'dmh'];
const intIn = (v: unknown, min: number, max: number): number | undefined => {
  const n = num(v);
  return n !== null && Number.isInteger(n) && n >= min && n <= max ? n : undefined;
};

// One row of the calendar. A missing symbol or date drops the row; every other field is optional and a null, NaN or odd value is left out.
export const parseEarningsRow = (e: Record<string, unknown>): EarningsEvent[] => {
  if (typeof e?.symbol !== 'string' || typeof e.date !== 'string') return [];
  const hour = typeof e.hour === 'string' ? e.hour.trim().toLowerCase() : '';
  const [epsActual, revenueEstimate, revenueActual] = [num(e.epsActual), num(e.revenueEstimate), num(e.revenueActual)];
  const [quarter, year] = [intIn(e.quarter, 1, 4), intIn(e.year, 1900, 2200)];
  return [{
    symbol: e.symbol, date: e.date, epsEstimate: num(e.epsEstimate),
    ...(HOURS.includes(hour) ? { hour: hour as EarningsHour } : {}),
    ...(quarter !== undefined ? { quarter } : {}),
    ...(year !== undefined ? { year } : {}),
    ...(epsActual !== null ? { epsActual } : {}),
    ...(revenueEstimate !== null ? { revenueEstimate } : {}),
    ...(revenueActual !== null ? { revenueActual } : {}),
  }];
};

export const finnhubProvider = (env: Env): MarketDataProvider => {
  const headers = { 'X-Finnhub-Token': env.FINNHUB_API_KEY ?? '' };
  const get = (path: string, params: Record<string, string>) => fetchJson(`${BASE}${path}?${new URLSearchParams(params)}`, { headers });

  return {
    id: 'finnhub',
    supports: (region) => region === 'US' && !!env.FINNHUB_API_KEY,
    getQuotes: (symbols) => perSymbol(symbols, async (symbol) => parseFinnhubQuote(symbol, await get('/quote', { symbol: toFinnhub(symbol) }))),
    getBasicFinancials: async (symbol): Promise<BasicFinancials> => {
      const m = ((await get('/stock/metric', { symbol: toFinnhub(symbol), metric: 'all' })) as { metric?: Record<string, unknown> })?.metric ?? {};
      return { beta: num(m.beta), week52High: num(m['52WeekHigh']), week52Low: num(m['52WeekLow']) };
    },
    getCompanyNews: async (symbol, from, to): Promise<NewsItem[]> => {
      const items = (await get('/company-news', { symbol: toFinnhub(symbol), from, to })) as Record<string, unknown>[];
      if (!Array.isArray(items)) throw new ProviderError('unexpected response');
      return items.flatMap((n) => {
        const ts = num(n.datetime);
        if (typeof n.headline !== 'string' || typeof n.url !== 'string' || ts === null) return [];
        return [{ headline: n.headline, url: n.url, source: typeof n.source === 'string' ? n.source : 'finnhub', datetime: isoFromUnix(ts), summary: typeof n.summary === 'string' && n.summary ? n.summary : undefined }];
      });
    },
    getProfile: async (symbol) => {
      const body = await get('/stock/profile2', { symbol: toFinnhub(symbol) });
      return { country: parseFinnhubCountry(body), currency: parseFinnhubCurrency(body) };
    },
    getEarnings: async (from, to, symbols): Promise<EarningsEvent[]> => {
      const calls = symbols?.length ? symbols.map((s) => ({ from, to, symbol: toFinnhub(s) })) : [{ from, to }];
      const pages = await Promise.all(calls.map((p) => get('/calendar/earnings', p)));
      return pages.flatMap((page) =>
        ((page as { earningsCalendar?: Record<string, unknown>[] })?.earningsCalendar ?? []).flatMap(parseEarningsRow),
      );
    },
  };
};
