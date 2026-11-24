// Portfolio value / invested series maths: range start, downsampling, valuation per date, carry-forward, FX, stale handling.
import { describe, expect, it } from 'vitest';
import type { HistoryRange, HistorySeries } from '../src/lib/apiTypes';
import { downsample, portfolioSeries, rangeStart } from '../src/lib/portfolioSeries';
import type { Position } from '../src/lib/portfolio';

const position = (over: Partial<Position> = {}): Position => ({
  id: 'p', ticker: 'AAPL', region: 'US', currency: 'USD', quantity: 2, buy_price: 100, buy_date: '2026-01-05', created_at: '2026-01-05T00:00:00Z', ...over,
});
const hist = (symbol: string, currency: string, closes: [string, number][]): HistorySeries => ({ symbol, currency, points: closes.map(([t, c]) => ({ t, c })) });
const run = (over: Partial<Parameters<typeof portfolioSeries>[0]>) =>
  portfolioSeries({ positions: [], histories: {}, rates: { EUR: 1, USD: 1.25 }, displayCurrency: 'USD', range: '1y' as HistoryRange, ...over });

const AAPL = hist('AAPL', 'USD', [['2026-01-05', 110], ['2026-01-06', 120], ['2026-01-07', 130]]);

describe('rangeStart', () => {
  it('goes back one, three, six, twelve and sixty months', () => {
    expect(rangeStart('1m', '2026-11-24')).toBe('2026-10-24');
    expect(rangeStart('3m', '2026-11-24')).toBe('2026-08-24');
    expect(rangeStart('6m', '2026-11-24')).toBe('2026-05-24');
    expect(rangeStart('1y', '2026-11-24')).toBe('2025-11-24');
    expect(rangeStart('5y', '2026-11-24')).toBe('2021-11-24');
  });
  it('crosses year ends and snaps to the last day of a shorter month', () => {
    expect(rangeStart('3m', '2026-01-15')).toBe('2025-10-15');
    expect(rangeStart('1m', '2026-03-31')).toBe('2026-02-28');
    expect(rangeStart('1y', '2024-02-29')).toBe('2023-02-28');
    expect(rangeStart('6m', '2026-08-31')).toBe('2026-02-28');
  });
});

describe('downsample', () => {
  const pts = Array.from({ length: 100 }, (_, i) => i);
  it('keeps first and last, stays ascending and never exceeds max', () => {
    for (const max of [2, 3, 10, 57, 99]) {
      const out = downsample(pts, max);
      expect(out).toHaveLength(max);
      expect(out[0]).toBe(0);
      expect(out[max - 1]).toBe(99);
      expect(out.every((v, i) => i === 0 || v > out[i - 1])).toBe(true);
    }
  });
  it('returns the input when it already fits, and raises a too-small max to 2', () => {
    expect(downsample(pts.slice(0, 5), 5)).toEqual([0, 1, 2, 3, 4]);
    expect(downsample(pts.slice(0, 5), 50)).toEqual([0, 1, 2, 3, 4]);
    expect(downsample(pts, 0)).toEqual([0, 99]);
    expect(downsample([], 10)).toEqual([]);
  });
  it('preserves the shape of a peak when it is evenly sampled', () => {
    const peak = Array.from({ length: 101 }, (_, i) => 50 - Math.abs(i - 50));
    expect(Math.max(...downsample(peak, 11))).toBe(50);
  });
});

describe('portfolioSeries', () => {
  it('values a single position per date and keeps invested at the cost basis', () => {
    const s = run({ positions: [position()], histories: { AAPL } });
    expect(s.points).toEqual([
      { t: '2026-01-05', value: 220, invested: 200 },
      { t: '2026-01-06', value: 240, invested: 200 },
      { t: '2026-01-07', value: 260, invested: 200 },
    ]);
    expect(s.firstDate).toBe('2026-01-05');
    expect(s.staleSymbols).toEqual([]);
    expect(s.approximations).toEqual(['Prices are daily closes.']);
  });

  it('converts two currencies with the current rates (EUR display, USD at 1.25 per EUR)', () => {
    const mc = hist('MC.PA', 'EUR', [['2026-01-05', 400], ['2026-01-06', 410], ['2026-01-07', 420]]);
    const s = run({
      displayCurrency: 'EUR',
      positions: [position(), position({ ticker: 'MC.PA', region: 'EU', currency: 'EUR', quantity: 1, buy_price: 380 })],
      histories: { AAPL, 'MC.PA': mc },
    });
    // AAPL: 2 x 110 / 1.25 = 176 ; MC.PA: 400
    expect(s.points[0].value).toBeCloseTo(576);
    expect(s.points[0].invested).toBeCloseTo((200 / 1.25) + 380);
    expect(s.points[2].value).toBeCloseTo(2 * 130 / 1.25 + 420);
    expect(s.approximations).toContain("Values and costs use today's exchange rates, not the rate on each past day.");
  });

  it('starts at the buy date when it is inside the range and steps invested up on each buy', () => {
    const s = run({
      positions: [position({ buy_date: '2026-01-06', quantity: 1, buy_price: 100 }), position({ id: 'q', buy_date: '2026-01-07', quantity: 1, buy_price: 50 })],
      histories: { AAPL },
    });
    expect(s.firstDate).toBe('2026-01-06');
    expect(s.points).toEqual([
      { t: '2026-01-06', value: 120, invested: 100 },
      { t: '2026-01-07', value: 260, invested: 150 },
    ]);
  });

  it('with a buy date before the range start, values from the range start and already counts the cost', () => {
    const long = hist('AAPL', 'USD', [['2026-10-20', 100], ['2026-10-23', 101], ['2026-10-24', 102], ['2026-11-03', 110], ['2026-11-24', 120]]);
    const s = run({ range: '1m', positions: [position({ buy_date: '2025-01-01' })], histories: { AAPL: long } });
    expect(s.firstDate).toBe('2026-10-24'); // rangeStart('1m', last date)
    expect(s.points[0]).toEqual({ t: '2026-10-24', value: 204, invested: 200 });
    expect(s.points.at(-1)).toEqual({ t: '2026-11-24', value: 240, invested: 200 });
  });

  it('counts a position from its first close when the buy date has no price yet (no value dip)', () => {
    const s = run({ positions: [position({ buy_date: '2025-12-01' })], histories: { AAPL }, range: '5y' });
    expect(s.points[0]).toEqual({ t: '2026-01-05', value: 220, invested: 200 });
  });

  it('carries the last close over days one exchange is closed, and never before the first close', () => {
    const mc = hist('MC.PA', 'EUR', [['2026-01-06', 400], ['2026-01-08', 410]]);
    const us = hist('AAPL', 'USD', [['2026-01-05', 110], ['2026-01-06', 120], ['2026-01-07', 130], ['2026-01-08', 140]]);
    const s = run({
      displayCurrency: 'EUR',
      rates: { EUR: 1, USD: 1 },
      positions: [position({ quantity: 1 }), position({ ticker: 'MC.PA', region: 'EU', currency: 'EUR', quantity: 1, buy_price: 390, buy_date: '2026-01-01' })],
      histories: { AAPL: us, 'MC.PA': mc },
    });
    expect(s.points.map((p) => [p.t, p.value, p.invested])).toEqual([
      ['2026-01-05', 110, 100], // MC.PA has no close yet: not back-filled, and not in invested either
      ['2026-01-06', 520, 490],
      ['2026-01-07', 530, 490], // MC.PA carried from the 6th
      ['2026-01-08', 550, 490],
    ]);
    expect(s.approximations).toContain('Days without a price (holidays, other exchanges) show the last known close.');
  });

  it('uses the weekly wording on 5y and no carry or FX note when nothing needs one', () => {
    const s = run({ range: '5y', positions: [position()], histories: { AAPL } });
    expect(s.approximations).toEqual(['Prices are weekly closes.']);
  });

  it('lists positions without history, in another currency, or without a rate as stale, never as zero', () => {
    const s = run({
      displayCurrency: 'EUR',
      rates: { EUR: 1, USD: 1.25 },
      positions: [
        position(), // fine
        position({ id: 'b', ticker: 'MSFT' }), // no history
        position({ id: 'c', ticker: 'MC.PA', region: 'EU', currency: 'EUR' }), // history says USD: mismatch
        position({ id: 'd', ticker: 'NVDA', currency: 'JPY' }), // no JPY rate
        position({ id: 'e', ticker: 'MSFT' }), // a second lot of a stale symbol is listed once
      ],
      histories: { AAPL, 'MC.PA': hist('MC.PA', 'USD', [['2026-01-05', 1]]), NVDA: hist('NVDA', 'JPY', [['2026-01-05', 1]]) },
    });
    expect(s.staleSymbols).toEqual(['MSFT', 'MC.PA', 'NVDA']);
    expect(s.points[0]).toEqual({ t: '2026-01-05', value: 176, invested: 160 });
  });

  it('answers an empty series for no positions, no histories, or only stale positions', () => {
    const empty = { points: [], staleSymbols: [], firstDate: null, approximations: [] };
    expect(run({})).toEqual(empty);
    expect(run({ positions: [position()] })).toEqual({ ...empty, staleSymbols: ['AAPL'] });
    expect(run({ positions: [position()], histories: { AAPL: hist('AAPL', 'USD', []) } })).toEqual({ ...empty, staleSymbols: ['AAPL'] });
  });

  it('matches histories case-insensitively on the ticker and does not mutate its input', () => {
    const histories = { AAPL };
    const before = JSON.stringify(histories);
    expect(run({ positions: [position({ ticker: 'aapl' })], histories }).points).toHaveLength(3);
    expect(JSON.stringify(histories)).toBe(before);
  });
});
