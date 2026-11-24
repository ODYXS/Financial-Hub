// Pure rules for the market check on entry: what a quote answer means, which history range covers a buy date, whether a buy price is
// plausible against the close of that day, and the texts shown. No DOM, no fetch (data/useMarketCheck.ts does the requests).
// A convenience for the person typing, not a security control: the database is written straight from the browser.
import type { HistoryPoint, HistoryRange, QuotesResponse } from '../../lib/apiTypes';
import { CURRENCIES } from '../../lib/currency';
import { rangeStart } from '../../lib/portfolioSeries';
import { fullDate } from './evolutionMath';

export const NOT_FOUND_MESSAGE = 'We could not find this ticker on the market. Check the symbol.';
export const OFFLINE_MESSAGE = 'Could not check the market right now. Try again in a moment.';
export const PRICE_NOTE = 'Closing prices only. Intraday prices, splits and dividend adjustments can legitimately differ.';

// found: a quote with a finite price; not-found: the API answered without one; failed: no usable answer (network, 429, 5xx, bad body)
export type QuoteLookup = { kind: 'found'; price: number; currency: string } | { kind: 'not-found' } | { kind: 'failed' };

// res is null when the request itself failed
export const classifyQuote = (symbol: string, res: QuotesResponse | null): QuoteLookup => {
  if (!res || !Array.isArray(res.quotes)) return { kind: 'failed' };
  const q = res.quotes.find((x) => x.symbol.toUpperCase() === symbol.toUpperCase());
  return q && Number.isFinite(q.price) ? { kind: 'found', price: q.price, currency: q.currency } : { kind: 'not-found' };
};

// "1,234.50 USD": the amount in the currency's own decimals, then its code
export const amountText = (amount: number, currency: string): string => {
  const digits = CURRENCIES.find((c) => c.code === currency)?.fractionDigits ?? 2;
  return `${new Intl.NumberFormat('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount)} ${currency}`;
};

// "NVIDIA Corporation · Now 354.07 USD"; the name is left out until it is known
export const previewText = (lookup: Extract<QuoteLookup, { kind: 'found' }>, name?: string): string =>
  `${name ? `${name} · ` : ''}Now ${amountText(lookup.price, lookup.currency)}`;

const RANGES: HistoryRange[] = ['1m', '3m', '6m', '1y', '5y'];
const MARGIN_DAYS = 5; // a weekend or a long holiday before the buy date must still leave a close inside the range

const shiftDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

// the smallest /api/history range that reaches back past the buy date (with the margin); null when older than the 5 year range
export const rangeForDate = (buyDate: string, today: string): HistoryRange | null => RANGES.find((r) => rangeStart(r, today) <= shiftDays(buyDate, -MARGIN_DAYS)) ?? null;

// the last point on or before the date (weekends and holidays carry the previous close); null when the date is before the first point
export const closeOnOrBefore = (points: HistoryPoint[], date: string): HistoryPoint | null => {
  for (let i = points.length - 1; i >= 0; i--) if (points[i].t <= date) return points[i];
  return null;
};

// the 5y range is weekly closes, so it gets the wider band
export const bandFor = (range: HistoryRange): number => (range === '5y' ? 40 : 25);

export const deviationPct = (entered: number, close: number): number => (Math.abs(entered - close) / close) * 100;

type PriceInput = { symbol: string; currency: string; points: HistoryPoint[]; range: HistoryRange; buyDate: string; price: number };

// the soft warning text, or null when the price is within the band or the check cannot be made (date before the listing, unusable data)
export const priceWarning = ({ symbol, currency, points, range, buyDate, price }: PriceInput): string | null => {
  const hit = closeOnOrBefore(points, buyDate);
  if (!hit || !(hit.c > 0) || !Number.isFinite(price)) return null;
  if (!(deviationPct(price, hit.c) > bandFor(range))) return null;
  return `On ${fullDate(buyDate, 'en-GB')} ${symbol} closed at ${amountText(hit.c, currency)}. You entered ${amountText(price, currency)}. Check the price and date.`;
};
