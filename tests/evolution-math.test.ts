// Evolution card maths: range -> request, downsampling, headline at the active point, agreement with the stats band, last-month trend.
import { describe, expect, it } from 'vitest';
import type { HistorySeries, Quote } from '../src/lib/apiTypes';
import { portfolioSeries } from '../src/lib/portfolioSeries';
import type { PortfolioPoint } from '../src/lib/portfolioSeries';
import { summarise } from '../src/lib/portfolio';
import type { Position } from '../src/lib/portfolio';
import { changeTone, chartPoints, DEFAULT_RANGE, headlineAt, historyPath, lastMonthValues, MAX_POINTS, RANGE_OPTIONS, toLinePoints, trendTone } from '../src/features/dashboard/evolutionMath';

const pt = (t: string, value: number, invested = 100): PortfolioPoint => ({ t, value, invested });
const days = (from: string, n: number, step = 1): PortfolioPoint[] =>
  Array.from({ length: n }, (_, i) => pt(new Date(Date.parse(`${from}T00:00:00Z`) + i * step * 86400000).toISOString().slice(0, 10), 100 + i));

describe('range options and request', () => {
  it('lists 1M 3M 6M 1Y 5Y, default 1Y', () => {
    expect(RANGE_OPTIONS.map((o) => o.label)).toEqual(['1M', '3M', '6M', '1Y', '5Y']);
    expect(RANGE_OPTIONS.map((o) => o.value)).toEqual(['1m', '3m', '6m', '1y', '5y']);
    expect(DEFAULT_RANGE).toBe('1y');
  });
  it('builds the history path with an encoded symbol list and the range', () => {
    expect(historyPath(['AAPL', 'MC.PA', '^GSPC'], '5y')).toBe('/api/history?symbols=AAPL%2CMC.PA%2C%5EGSPC&range=5y');
    expect(historyPath(['MSFT'], '1m')).toBe('/api/history?symbols=MSFT&range=1m');
  });
});

describe('chartPoints', () => {
  it('thins long series to MAX_POINTS keeping both ends, leaves short ones alone', () => {
    const weekly = days('2021-11-29', 261, 7);
    const out = chartPoints(weekly);
    expect(out).toHaveLength(MAX_POINTS);
    expect(out[0]).toBe(weekly[0]);
    expect(out[out.length - 1]).toBe(weekly[260]);
    const month = days('2026-10-26', 22);
    expect(chartPoints(month)).toBe(month);
  });
});

describe('toLinePoints', () => {
  it('maps value and invested, with a stable label per date', () => {
    const [a] = toLinePoints([pt('2026-03-05', 120, 100)], '1m', 'en-GB');
    expect(a).toEqual({ key: '2026-03-05', label: '5 Mar 2026', axisLabel: '5 Mar', values: { value: 120, invested: 100 } });
    expect(toLinePoints([pt('2026-03-05', 1)], '1y', 'en-GB')[0].axisLabel).toBe('Mar 26');
  });
});

describe('headlineAt', () => {
  const pts = [pt('2026-01-01', 200), pt('2026-01-02', 220), pt('2026-01-03', 180)];
  it('is the latest point at rest, against the first point of the range', () => {
    const h = headlineAt(pts, null)!;
    expect(h).toMatchObject({ t: '2026-01-03', value: 180, change: -20, since: '2026-01-01' });
    expect(h.changePct).toBeCloseTo(-10);
  });
  it('follows the active point and clamps a stale index', () => {
    expect(headlineAt(pts, 1)).toMatchObject({ value: 220, change: 20 });
    expect(headlineAt(pts, 0)).toMatchObject({ change: 0, changePct: 0 });
    expect(headlineAt(pts, 99)?.value).toBe(180);
    expect(headlineAt(pts, -3)?.value).toBe(200);
  });
  it('leaves purchases out of the change: buying 100 more is not a gain', () => {
    const bought = [pt('2026-01-01', 200, 200), pt('2026-01-02', 320, 300)];
    const h = headlineAt(bought, null)!;
    expect(h.change).toBeCloseTo(20); // (320 - 300) - (200 - 200)
    expect(h.changePct).toBeCloseTo(20 / 3); // 20 against 300: the 200 at the start plus the 100 bought
  });
  it('has no percent when the range starts at zero, and no headline without points', () => {
    expect(headlineAt([pt('2026-01-01', 0), pt('2026-01-02', 5)], null)).toMatchObject({ change: 5, changePct: null });
    expect(headlineAt([], null)).toBeNull();
  });
});

describe('the last point agrees with the stats band', () => {
  it('equals net worth when every position has history (two currencies, two calendars)', () => {
    const positions: Position[] = [
      { id: 'a', ticker: 'AAPL', region: 'US', currency: 'USD', quantity: 12, buy_price: 150, buy_date: '2025-03-04', created_at: '' },
      { id: 'm', ticker: 'MC.PA', region: 'EU', currency: 'EUR', quantity: 4, buy_price: 820, buy_date: '2025-06-10', created_at: '' },
    ];
    const quote = (symbol: string, price: number, currency: string): Quote => ({ symbol, price, change: 1, changePct: 0.1, currency, asOf: '', source: 'test' });
    const quotes = { AAPL: quote('AAPL', 231.4, 'USD'), 'MC.PA': quote('MC.PA', 612.8, 'EUR') };
    const hist = (symbol: string, currency: string, closes: [string, number][]): HistorySeries => ({ symbol, currency, points: closes.map(([t, c]) => ({ t, c })) });
    const histories = {
      AAPL: hist('AAPL', 'USD', [['2026-11-20', 228], ['2026-11-23', 230], ['2026-11-24', 231.4]]),
      'MC.PA': hist('MC.PA', 'EUR', [['2026-11-20', 600], ['2026-11-21', 610], ['2026-11-23', 612.8]]), // no close on the 24th: carried
    };
    const rates = { EUR: 1, USD: 1.08 };
    const summary = summarise(positions, quotes, rates, 'EUR');
    const series = portfolioSeries({ positions, histories, rates, displayCurrency: 'EUR', range: '1y' });
    expect(series.staleSymbols).toEqual([]);
    expect(headlineAt(series.points, null)!.value).toBeCloseTo(summary.netWorth, 6);
    expect(headlineAt(series.points, null)!.invested).toBeCloseTo(summary.totalCost, 6);
  });
});

describe('lastMonthValues', () => {
  it('keeps the calendar month before the latest point from a longer range', () => {
    const pts = days('2026-08-24', 93); // to 2026-11-24
    const v = lastMonthValues(pts)!;
    expect(v).toHaveLength(32); // 2026-10-24 .. 2026-11-24
    expect(v[v.length - 1]).toBe(pts[pts.length - 1].value);
  });
  it('is the whole series for a 1M range, and null below two points', () => {
    const month = days('2026-10-24', 32);
    expect(lastMonthValues(month)).toHaveLength(32);
    expect(lastMonthValues([pt('2026-11-24', 1)])).toBeNull();
    expect(lastMonthValues([])).toBeNull();
    expect(lastMonthValues(days('2021-11-01', 5, 365))).toBeNull(); // yearly gaps: one point in the month
  });
});

describe('trendTone', () => {
  it('is success up, danger down, accent level', () => {
    expect(trendTone([1, 2, 3])).toBe('success');
    expect(trendTone([3, 5, 2])).toBe('danger');
    expect(trendTone([4, 9, 4])).toBe('accent');
  });
});

describe('changeTone', () => {
  it('follows the sign of the percent next to the line, so they never disagree', () => {
    expect(changeTone(1.41)).toBe('success');
    expect(changeTone(-5.01)).toBe('danger');
    expect(changeTone(0)).toBe('accent');
  });
});
