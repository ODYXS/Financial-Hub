// Portfolio maths (gain, conversion, stale handling, totals) and position / watchlist validation.
import { describe, expect, it } from 'vitest';
import type { Quote } from '../src/lib/apiTypes';
import { regionOfTicker, summarise, validatePosition, validateWatchlistTicker, valuePosition } from '../src/lib/portfolio';
import type { Position, PositionInput } from '../src/lib/portfolio';

const rates = { EUR: 1, USD: 1.25, GBP: 0.8, JPY: 160, KRW: 1500 };

const pos = (over: Partial<Position> = {}): Position => ({
  id: 'p1', ticker: 'AAPL', region: 'US', currency: 'USD', quantity: 10, buy_price: 100, buy_date: '2024-01-02', created_at: '2024-01-02T00:00:00Z', ...over,
});
const quote = (over: Partial<Quote> = {}): Quote => ({
  symbol: 'AAPL', price: 120, change: 2, changePct: 1.7, currency: 'USD', asOf: '2025-01-01T00:00:00Z', source: 'test', ...over,
});

describe('valuePosition', () => {
  it('computes gain, pct and day change in the position currency', () => {
    const v = valuePosition(pos(), quote(), rates, 'USD');
    expect(v).toEqual({ stale: false, marketValue: 1200, cost: 1000, gain: 200, gainPct: 20, dayChange: 20 });
  });
  it('handles a loss', () => {
    const v = valuePosition(pos(), quote({ price: 80 }), rates, 'USD');
    expect(v).toMatchObject({ stale: false, gain: -200, gainPct: -20 });
  });
  it('converts every money field into the display currency', () => {
    const v = valuePosition(pos(), quote(), rates, 'EUR'); // 1 USD = 0.8 EUR
    expect(v).toMatchObject({ stale: false, marketValue: 960, cost: 800, gain: 160, dayChange: 16 });
    expect(v.stale ? 0 : v.gainPct).toBeCloseTo(20);
  });
  it('gives a null pct, not zero, when the cost basis is 0', () => {
    expect(valuePosition(pos({ buy_price: 0 }), quote(), rates, 'USD')).toMatchObject({ stale: false, gain: 1200, gainPct: null });
  });
  it('flags a missing quote', () => {
    expect(valuePosition(pos(), undefined, rates, 'USD')).toEqual({ stale: true, reason: 'no-quote' });
  });
  it('flags a missing rate instead of using 0', () => {
    expect(valuePosition(pos(), quote(), { USD: 1.25 }, 'EUR')).toEqual({ stale: true, reason: 'no-rate' });
  });
  it('flags a quote currency that differs from the position currency', () => {
    expect(valuePosition(pos(), quote({ currency: 'EUR' }), rates, 'USD')).toEqual({ stale: true, reason: 'currency-mismatch' });
    expect(valuePosition(pos({ ticker: 'X.LS', currency: 'GBP' }), quote({ currency: 'GBp' }), rates, 'GBP')).toEqual({ stale: true, reason: 'currency-mismatch' });
  });
});

describe('summarise', () => {
  const eu = pos({ id: 'p2', ticker: 'MC.PA', region: 'EU', currency: 'EUR', quantity: 2, buy_price: 500 });
  const quotes = { AAPL: quote(), 'MC.PA': quote({ symbol: 'MC.PA', price: 600, change: -10, currency: 'EUR' }) };

  it('sums converted positions into the display currency', () => {
    const s = summarise([pos(), eu], quotes, rates, 'EUR');
    expect(s.netWorth).toBeCloseTo(960 + 1200);
    expect(s.totalCost).toBeCloseTo(800 + 1000);
    expect(s.totalGain).toBeCloseTo(160 + 200);
    expect(s.totalGainPct).toBeCloseTo((360 / 1800) * 100);
    expect(s.dayChange).toBeCloseTo(16 - 20);
    expect(s.staleCount).toBe(0);
    expect(s.rows).toHaveLength(2);
  });
  it('excludes stale positions from totals and counts them', () => {
    const s = summarise([pos(), eu, pos({ id: 'p3', ticker: 'NVDA' })], quotes, rates, 'USD');
    expect(s.staleCount).toBe(1);
    expect(s.rows[2].valuation).toEqual({ stale: true, reason: 'no-quote' });
    expect(s.totalCost).toBeCloseTo(1000 + 1250);
  });
  it('returns zeroed totals and a null pct for an empty portfolio', () => {
    expect(summarise([], {}, rates, 'EUR')).toEqual({ netWorth: 0, totalCost: 0, totalGain: 0, totalGainPct: null, dayChange: 0, staleCount: 0, rows: [] });
  });
});

describe('regionOfTicker', () => {
  it('derives the region from the suffix', () => {
    expect(regionOfTicker('AAPL')).toBe('US');
    expect(regionOfTicker('BRK-B')).toBe('US');
    expect(regionOfTicker('mc.pa')).toBe('EU');
    for (const s of ['PA', 'DE', 'AS', 'MI', 'MC', 'BR', 'LS', 'HE', 'VI', 'IR']) expect(regionOfTicker(`X.${s}`)).toBe('EU');
  });
  it('rejects other suffixes and malformed dots', () => {
    for (const t of ['VOD.L', 'BRK.B', 'A.B.PA', '.PA', 'AAPL.']) expect(regionOfTicker(t)).toBeNull();
  });
});

describe('validatePosition', () => {
  const now = new Date(2025, 5, 15, 12);
  const valid: PositionInput = { ticker: ' aapl ', quantity: '5', buy_price: '10.5', buy_date: '2025-06-15' };
  const errorsOf = (input: PositionInput) => {
    const r = validatePosition(input, now);
    return r.ok ? {} : r.errors;
  };

  it('normalises a valid US position and derives region and currency', () => {
    expect(validatePosition(valid, now)).toEqual({ ok: true, value: { ticker: 'AAPL', region: 'US', currency: 'USD', quantity: 5, buy_price: 10.5, buy_date: '2025-06-15' } });
  });
  it('derives EUR for an EU ticker and honours a valid explicit currency', () => {
    expect(validatePosition({ ...valid, ticker: 'mc.pa', region: 'EU' }, now)).toMatchObject({ ok: true, value: { ticker: 'MC.PA', region: 'EU', currency: 'EUR' } });
    expect(validatePosition({ ...valid, currency: 'GBP' }, now)).toMatchObject({ ok: true, value: { currency: 'GBP' } });
  });
  it('rejects a bad ticker, unsupported suffix and bad currency', () => {
    expect(errorsOf({ ...valid, ticker: '' })).toHaveProperty('ticker');
    expect(errorsOf({ ...valid, ticker: 'AB CD' })).toHaveProperty('ticker');
    expect(errorsOf({ ...valid, ticker: 'ABCDEFGHIJKLM' })).toHaveProperty('ticker');
    expect(errorsOf({ ...valid, ticker: 'VOD.L' })).toHaveProperty('ticker');
    expect(errorsOf({ ...valid, currency: 'RUB' })).toHaveProperty('currency');
  });
  it('rejects a region that does not match the ticker', () => {
    expect(errorsOf({ ...valid, region: 'EU' })).toHaveProperty('region');
    expect(errorsOf({ ...valid, ticker: 'MC.PA', region: 'US' })).toHaveProperty('region');
    expect(errorsOf({ ...valid, region: 'XX' })).toHaveProperty('region');
  });
  it('requires quantity > 0 and buy_price >= 0', () => {
    for (const quantity of [0, -1, '', 'abc', Number.NaN, Infinity]) expect(errorsOf({ ...valid, quantity })).toHaveProperty('quantity');
    for (const buy_price of [-0.01, '', 'x']) expect(errorsOf({ ...valid, buy_price })).toHaveProperty('buy_price');
    expect(validatePosition({ ...valid, buy_price: 0 }, now).ok).toBe(true);
  });
  it('checks the buy date: format, real calendar day, not in the future', () => {
    expect(validatePosition({ ...valid, buy_date: '2025-06-15' }, now).ok).toBe(true);
    for (const buy_date of ['', '15/06/2025', '2025-6-15', '2025-02-30', '2025-13-01', '2025-06-16']) expect(errorsOf({ ...valid, buy_date })).toHaveProperty('buy_date');
    expect(validatePosition({ ...valid, buy_date: '2024-02-29' }, now).ok).toBe(true); // leap day
  });
  it('reports every bad field at once', () => {
    expect(Object.keys(errorsOf({ ticker: '', quantity: 0, buy_price: -1, buy_date: 'x' })).sort()).toEqual(['buy_date', 'buy_price', 'quantity', 'ticker']);
  });
});

describe('validateWatchlistTicker', () => {
  it('uppercases and derives the region', () => {
    expect(validateWatchlistTicker(' mc.pa ')).toEqual({ ok: true, value: { ticker: 'MC.PA', region: 'EU' } });
    expect(validateWatchlistTicker('msft')).toEqual({ ok: true, value: { ticker: 'MSFT', region: 'US' } });
  });
  it('rejects invalid tickers', () => {
    for (const t of ['', 'a b', 'VOD.L', 'x'.repeat(13)]) expect(validateWatchlistTicker(t).ok).toBe(false);
  });
});
