// Grouping of positions by ticker: a group equals the sum of its lots, with the same valuation the summary uses.
import { describe, expect, it } from 'vitest';
import type { Quote } from '../src/lib/apiTypes';
import { formatMoney } from '../src/lib/currency';
import { summarise } from '../src/lib/portfolio';
import type { Position } from '../src/lib/portfolio';
import { formatBuyDate, groupPositions } from '../src/features/dashboard/positionGroups';

const rates = { EUR: 1, USD: 1.25, GBP: 0.8 };
let n = 0;
const pos = (over: Partial<Position> = {}): Position => ({
  id: `p${++n}`, ticker: 'SPCX', region: 'US', currency: 'USD', quantity: 10, buy_price: 100, buy_date: '2024-01-02', created_at: '2024-01-02T00:00:00Z', ...over,
});
const quote = (symbol: string, price: number, over: Partial<Quote> = {}): Quote => ({ symbol, price, change: 1, changePct: 1, currency: 'USD', asOf: '2025-01-01T00:00:00Z', source: 'test', ...over });
const rowsOf = (positions: Position[], quotes: Record<string, Quote>, display = 'USD') => summarise(positions, quotes, rates, display).rows;

describe('groupPositions', () => {
  it('sums lots into the group, equal to the summary totals', () => {
    const positions = [pos({ quantity: 2, buy_price: 100 }), pos({ quantity: 3, buy_price: 140 }), pos({ quantity: 5, buy_price: 90 })];
    const quotes = { SPCX: quote('SPCX', 120) };
    const s = summarise(positions, quotes, rates, 'EUR');
    const [g, ...rest] = groupPositions(s.rows, quotes);
    expect(rest).toEqual([]);
    expect(g.lots).toHaveLength(3);
    expect(g.quantity).toBe(10);
    expect(g.buyCost).toBe(200 + 420 + 450);
    expect(g.valuation).toMatchObject({ stale: false });
    if (g.valuation.stale) return;
    expect(g.valuation.marketValue).toBeCloseTo(s.netWorth, 9);
    expect(g.valuation.cost).toBeCloseTo(s.totalCost, 9);
    expect(g.valuation.gain).toBeCloseTo(s.totalGain, 9);
    expect(g.valuation.dayChange).toBeCloseTo(s.dayChange, 9);
  });

  it('weights the average buy price by quantity', () => {
    const [g] = groupPositions(rowsOf([pos({ quantity: 1, buy_price: 100 }), pos({ quantity: 3, buy_price: 200 })], { SPCX: quote('SPCX', 150) }), { SPCX: quote('SPCX', 150) });
    expect(g.avgBuyPrice).toBe(175); // (100 + 600) / 4, not the plain mean 150
  });

  it('keeps the average unrounded; the display rounds it', () => {
    const quotes = { SPCX: quote('SPCX', 10) };
    const [g] = groupPositions(rowsOf([pos({ quantity: 1, buy_price: 10 }), pos({ quantity: 2, buy_price: 10.01 })], quotes), quotes);
    expect(g.avgBuyPrice).toBeCloseTo(10.00666667, 8);
    expect(formatMoney(g.avgBuyPrice, 'USD', 'en-US')).toBe('$10.01');
  });

  it('adds gains and losses; the percent is on the total cost', () => {
    const quotes = { SPCX: quote('SPCX', 100) };
    const [g] = groupPositions(rowsOf([pos({ quantity: 10, buy_price: 50 }), pos({ quantity: 10, buy_price: 130 })], quotes), quotes);
    if (g.valuation.stale) throw new Error('should be priced');
    expect(g.valuation.gain).toBe(500 - 300); // +500 on one lot, -300 on the other
    expect(g.valuation.cost).toBe(1800);
    expect(g.valuation.gainPct).toBeCloseTo((200 / 1800) * 100, 10);
  });

  it('converts to the display currency at the same rate as a single position', () => {
    const quotes = { SPCX: quote('SPCX', 120) };
    const positions = [pos({ quantity: 4, buy_price: 100 }), pos({ quantity: 6, buy_price: 110 })];
    const [g] = groupPositions(rowsOf(positions, quotes, 'EUR'), quotes);
    if (g.valuation.stale) throw new Error('should be priced');
    const fx = 1 / 1.25; // 1 USD = 0.8 EUR
    expect(g.valuation.marketValue).toBeCloseTo(10 * 120 * fx, 9);
    expect(g.valuation.cost).toBeCloseTo((400 + 660) * fx, 9);
    expect(g.currency).toBe('USD'); // the group keeps the lots' currency; the money fields are display currency
  });

  it('is stale, never zero, when the quote is missing, in another currency or without a rate', () => {
    const positions = [pos(), pos({ buy_price: 90 })];
    expect(groupPositions(rowsOf(positions, {}), {})[0].valuation).toEqual({ stale: true, reason: 'no-quote' });
    const eur = { SPCX: quote('SPCX', 100, { currency: 'EUR' }) };
    expect(groupPositions(rowsOf(positions, eur), eur)[0].valuation).toEqual({ stale: true, reason: 'currency-mismatch' });
    const q = { SPCX: quote('SPCX', 100) };
    expect(groupPositions(summarise(positions, q, { USD: 1.25 }, 'EUR').rows, q)[0].valuation).toEqual({ stale: true, reason: 'no-rate' });
  });

  it('gives no percent when the total cost is zero', () => {
    const quotes = { SPCX: quote('SPCX', 100) };
    const [g] = groupPositions(rowsOf([pos({ buy_price: 0 }), pos({ buy_price: 0 })], quotes), quotes);
    expect(g.valuation).toMatchObject({ stale: false, gainPct: null });
    expect(g.avgBuyPrice).toBe(0);
  });

  it('keeps first-appearance order and never mixes currencies', () => {
    const positions = [pos({ ticker: 'NVDA' }), pos({ ticker: 'SPCX' }), pos({ ticker: 'NVDA', buy_price: 5 }), pos({ ticker: 'MC.PA', region: 'EU', currency: 'EUR' }), pos({ ticker: 'SPCX', currency: 'EUR' })];
    const groups = groupPositions(rowsOf(positions, {}), {});
    expect(groups.map((g) => [g.ticker, g.currency, g.lots.length])).toEqual([['NVDA', 'USD', 2], ['SPCX', 'USD', 1], ['MC.PA', 'EUR', 1], ['SPCX', 'EUR', 1]]);
    expect(new Set(groups.map((g) => g.key)).size).toBe(4);
  });

  it('passes a single lot straight through', () => {
    const p = pos({ ticker: 'TSLA', quantity: 3, buy_price: 200, buy_date: '2024-05-05' });
    const quotes = { TSLA: quote('TSLA', 250) };
    const rows = rowsOf([p], quotes);
    const [g] = groupPositions(rows, quotes, { TSLA: 'Tesla, Inc.' });
    expect(g).toMatchObject({ ticker: 'TSLA', name: 'Tesla, Inc.', quantity: 3, avgBuyPrice: 200, earliestBuyDate: '2024-05-05', quote: quotes.TSLA });
    expect(g.valuation).toBe(rows[0].valuation);
    expect(g.lots).toEqual(rows);
  });

  it('reports the earliest buy date of the lots', () => {
    const [g] = groupPositions(rowsOf([pos({ buy_date: '2024-06-01' }), pos({ buy_date: '2023-12-31' }), pos({ buy_date: '2025-01-01' })], {}), {});
    expect(g.earliestBuyDate).toBe('2023-12-31');
  });
});

describe('formatBuyDate', () => {
  it('reads the calendar date without a time zone shift', () => {
    expect(formatBuyDate('2025-03-12')).toBe('12 Mar 2025');
    expect(formatBuyDate('2024-01-01')).toBe('1 Jan 2024');
  });
  it('shows odd input as it came', () => {
    expect(formatBuyDate('soon')).toBe('soon');
  });
});
