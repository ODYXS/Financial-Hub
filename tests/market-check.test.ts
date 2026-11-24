// Market check on entry, pure rules: quote answers, history range for a buy date, close on or before a date, deviation bands, message texts.
import { describe, expect, it } from 'vitest';
import type { HistoryPoint, QuotesResponse } from '../src/lib/apiTypes';
import { amountText, bandFor, classifyQuote, closeOnOrBefore, deviationPct, previewText, priceWarning, rangeForDate } from '../src/features/dashboard/marketCheck';

const quote = (symbol: string, price: number, currency = 'USD') => ({ symbol, price, change: 0, changePct: 0, currency, asOf: '2026-11-25T00:00:00Z', source: 'test' });

describe('classifyQuote', () => {
  it('found: a quote with a finite price, symbol compared in upper case', () => {
    expect(classifyQuote('AAPL', { quotes: [quote('aapl', 354.07)], errors: [] })).toEqual({ kind: 'found', price: 354.07, currency: 'USD' });
  });
  it('not-found: the API answered without a quote for it', () => {
    expect(classifyQuote('ZZZZ', { quotes: [], errors: [{ symbol: 'ZZZZ', reason: 'no data' }] })).toEqual({ kind: 'not-found' });
    expect(classifyQuote('AAPL', { quotes: [quote('MSFT', 1)], errors: [] })).toEqual({ kind: 'not-found' });
    expect(classifyQuote('AAPL', { quotes: [quote('AAPL', NaN)], errors: [] })).toEqual({ kind: 'not-found' });
  });
  it('failed: no usable answer', () => {
    expect(classifyQuote('AAPL', null)).toEqual({ kind: 'failed' });
    expect(classifyQuote('AAPL', {} as QuotesResponse)).toEqual({ kind: 'failed' });
  });
});

describe('rangeForDate', () => {
  const today = '2026-11-25';
  it('picks the smallest range that reaches back past the buy date', () => {
    expect(rangeForDate('2026-11-20', today)).toBe('1m');
    expect(rangeForDate('2026-10-01', today)).toBe('3m');
    expect(rangeForDate('2026-06-01', today)).toBe('6m');
    expect(rangeForDate('2026-01-15', today)).toBe('1y');
    expect(rangeForDate('2024-03-12', today)).toBe('5y');
  });
  it('keeps a few days of margin so a weekend before the date still has a close', () => {
    expect(rangeForDate('2026-10-25', today)).toBe('3m'); // exactly one month back: 1m would start on the date itself
    expect(rangeForDate('2026-10-31', today)).toBe('1m');
  });
  it('is null when older than the 5 year range', () => {
    expect(rangeForDate('2021-01-04', today)).toBeNull();
  });
});

describe('closeOnOrBefore', () => {
  const pts: HistoryPoint[] = [{ t: '2024-03-08', c: 10 }, { t: '2024-03-11', c: 11 }, { t: '2024-03-12', c: 12 }];
  it('takes the exact day, or the previous close over a weekend or holiday', () => {
    expect(closeOnOrBefore(pts, '2024-03-12')).toEqual({ t: '2024-03-12', c: 12 });
    expect(closeOnOrBefore(pts, '2024-03-10')).toEqual({ t: '2024-03-08', c: 10 });
    expect(closeOnOrBefore(pts, '2025-01-01')).toEqual({ t: '2024-03-12', c: 12 });
  });
  it('is null before the first point (before the listing) or with no points', () => {
    expect(closeOnOrBefore(pts, '2024-03-07')).toBeNull();
    expect(closeOnOrBefore([], '2024-03-07')).toBeNull();
  });
});

describe('bands and warning', () => {
  const pts: HistoryPoint[] = [{ t: '2024-03-11', c: 100 }, { t: '2024-03-12', c: 171.48 }];
  const input = (price: number, range: '1y' | '5y' = '1y') => ({ symbol: 'AAPL', currency: 'USD', points: pts, range, buyDate: '2024-03-12', price });

  it('deviation is a percent of the close; the 5y weekly range gets the wider band', () => {
    expect(deviationPct(125, 100)).toBe(25);
    expect(deviationPct(60, 100)).toBe(40);
    expect(bandFor('1y')).toBe(25);
    expect(bandFor('1m')).toBe(25);
    expect(bandFor('5y')).toBe(40);
  });
  it('warns outside the band with the date, close and entered price', () => {
    expect(priceWarning(input(50))).toBe('On 12 Mar 2024 AAPL closed at 171.48 USD. You entered 50.00 USD. Check the price and date.');
  });
  it('stays quiet at or inside the band, and uses the wider band for 5y', () => {
    expect(priceWarning(input(171.48 * 1.24))).toBeNull();
    expect(priceWarning(input(171.48 * 1.26))).not.toBeNull();
    expect(priceWarning(input(171.48 * 0.7, '5y'))).toBeNull();
    expect(priceWarning(input(171.48 * 0.5, '5y'))).not.toBeNull();
  });
  it('skips when the date is before the first point or the data is unusable', () => {
    expect(priceWarning({ ...input(50), buyDate: '2024-01-01' })).toBeNull();
    expect(priceWarning({ ...input(50), points: [{ t: '2024-03-12', c: 0 }] })).toBeNull();
    expect(priceWarning(input(NaN))).toBeNull();
  });
});

describe('texts', () => {
  it('shows amounts in the currency decimals with its code', () => {
    expect(amountText(354.07, 'USD')).toBe('354.07 USD');
    expect(amountText(1234.5, 'EUR')).toBe('1,234.50 EUR');
    expect(amountText(15000, 'JPY')).toBe('15,000 JPY');
    expect(previewText({ kind: 'found', price: 354.07, currency: 'USD' })).toBe('Now 354.07 USD');
  });
});
