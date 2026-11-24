// Risk check maths: thresholds at their edges, the score and its re-weighting when a factor has no data, level bands, the summary sentence,
// volatility and drawdown from synthetic series with a known answer, empty and stale portfolios.
import { describe, expect, it } from 'vitest';
import type { PortfolioPoint } from '../src/lib/portfolioSeries';
import type { PortfolioRow, Region } from '../src/lib/portfolio';
import { annualisedVolatility, dailyReturns, levelOf, maxDrawdown, portfolioRisk, RISK_RULES, riskOf, statusOf } from '../src/features/dashboard/riskMath';
import type { Factor, FactorId, Kind, RiskHistory } from '../src/features/dashboard/riskMath';

const row = (ticker: string, value: number, region: Region = 'US', currency = 'USD'): PortfolioRow => ({
  position: { id: ticker, ticker, region, currency, quantity: 1, buy_price: value, buy_date: '2024-01-02', created_at: '2024-01-02T00:00:00Z' },
  valuation: { stale: false, marketValue: value, cost: value, gain: 0, gainPct: 0, dayChange: 0 },
});
const staleRow = (ticker: string): PortfolioRow => ({ ...row(ticker, 1), valuation: { stale: true, reason: 'no-quote' } });

const date = (i: number, step = 1) => new Date(Date.parse('2025-01-01T00:00:00Z') + i * step * 86_400_000).toISOString().slice(0, 10);
// a value path from daily growth rates, nothing bought along the way
const grown = (rates: number[], step = 1): PortfolioPoint[] => {
  let v = 100;
  return [0, ...rates].map((r, i) => ({ t: date(i, step), value: (v *= 1 + r), invested: 100 }));
};
const alternating = (r: number, n: number) => Array.from({ length: n }, (_, i) => (i % 2 === 0 ? r : -r));
const ready = (points: PortfolioPoint[]): RiskHistory => ({ points, status: 'ready' });
const flat: PortfolioPoint[] = grown(Array(40).fill(0));
const by = (factors: Factor[], id: FactorId) => factors.find((f) => f.id === id) as Factor;
const tickers = (list: string[], region: Region = 'US', currency = 'USD') => list.map((t) => row(t, 10, region, currency));
const spread = [...tickers(['A', 'B', 'C']), ...tickers(['D', 'E', 'F'], 'EU', 'EUR')]; // six equal holdings, half in each region

// holdings with these values: the largest weight is values[0] / sum
const concentration = (values: number[]) => by(portfolioRisk({ rows: values.map((v, i) => row(`T${i}`, v, i % 2 ? 'EU' : 'US', i % 2 ? 'EUR' : 'USD')), displayCurrency: 'USD' }).factors, 'concentration');

describe('threshold edges', () => {
  it('concentration: 24.99 ok, 25 watch, 39.99 watch, 40 alert', () => {
    expect(concentration([24.99, 24.99, 24.99, 24.99, 0.04]).status).toBe('ok');
    expect(concentration([25, 25, 25, 24, 1]).status).toBe('watch');
    expect(concentration([39.99, 30, 20, 10, 0.01]).status).toBe('watch');
    expect(concentration([40, 30, 20, 9, 1]).status).toBe('alert');
  });
  it('concentration: one or two holdings are always an alert', () => {
    expect(concentration([100]).status).toBe('alert');
    expect(concentration([50, 50]).status).toBe('alert');
    expect(concentration([34, 33, 33]).status).toBe('watch');
  });
  it('volatility 15 and 25, drawdown 10 and 20, region 85 and 95 (a value at a threshold takes the higher status)', () => {
    expect([14.99, 15, 24.99, 25].map((x) => statusOf(x, RISK_RULES.volatility))).toEqual(['ok', 'watch', 'watch', 'alert']);
    expect([9.99, 10, 19.99, 20].map((x) => statusOf(x, RISK_RULES.drawdown))).toEqual(['ok', 'watch', 'watch', 'alert']);
    expect([84.99, 85, 94.99, 95].map((x) => statusOf(x, RISK_RULES.region))).toEqual(['ok', 'watch', 'watch', 'alert']);
  });
  it('risk runs 0 to 1 along the thresholds and never leaves that range', () => {
    const c = RISK_RULES.concentration;
    expect(riskOf(0, c)).toBe(0);
    expect(riskOf(c.watch, c)).toBeCloseTo(RISK_RULES.riskAtWatch);
    expect(riskOf(c.alert, c)).toBeCloseTo(RISK_RULES.riskAtAlert);
    expect(riskOf(100, c)).toBe(1);
    expect(riskOf(500, c)).toBe(1);
    expect(riskOf(-5, c)).toBe(0);
  });
  it('level bands: under 25 low, 25 moderate, 50 elevated, 75 high', () => {
    expect([0, 24, 25, 49, 50, 74, 75, 100].map(levelOf)).toEqual(['low', 'low', 'moderate', 'moderate', 'elevated', 'elevated', 'high', 'high']);
  });
});

describe('concentration numbers', () => {
  it('top 3 and the normalised HHI: 0 when even, 1 for one holding', () => {
    const even = concentration([20, 20, 20, 20, 20]);
    expect(even.numbers.top).toBeCloseTo(20);
    expect(even.numbers.top3).toBeCloseTo(60);
    expect(even.numbers.normHhi).toBeCloseTo(0);
    expect(concentration([100]).numbers.normHhi).toBe(1);
  });
  it('merges lots of one ticker into one holding (as the donut does)', () => {
    const f = by(portfolioRisk({ rows: [row('AAPL', 30), row('AAPL', 30), row('MSFT', 20), row('VOO', 20)], displayCurrency: 'USD' }).factors, 'concentration');
    expect(f.numbers.top).toBeCloseTo(60);
    expect(f.numbers.holdings).toBe(3);
  });
});

describe('region and currency', () => {
  it('region: the share of the biggest region, by value', () => {
    const f = by(portfolioRisk({ rows: spread, displayCurrency: 'USD' }).factors, 'region');
    expect(f.numbers.share).toBeCloseTo(50);
    expect(f.status).toBe('ok');
    const one = by(portfolioRisk({ rows: tickers(['A', 'B', 'C']), displayCurrency: 'USD' }).factors, 'region');
    expect(one.status).toBe('alert');
    expect(one.tag).toBe('US');
  });
  it('currency: the share of value not in the display currency', () => {
    const share = (code: string) => by(portfolioRisk({ rows: spread, displayCurrency: code }).factors, 'currency');
    expect(share('USD').numbers.share).toBeCloseTo(50);
    expect(share('EUR').numbers.share).toBeCloseTo(50);
    expect(share('JPY').status).toBe('alert');
    expect(share('usd').numbers.share).toBeCloseTo(50);
  });
});

describe('diversification and kinds', () => {
  const six = tickers(['A', 'B', 'C', 'D', 'E', 'F']);
  const kinds = (k: Kind, list: string[]): Record<string, Kind> => Object.fromEntries(list.map((t) => [t, k]));
  const div = (kindMap: Record<string, Kind>) => by(portfolioRisk({ rows: six, displayCurrency: 'USD', kinds: kindMap }).factors, 'diversification');
  it('count: under 3 alert, 3 and 4 watch, 5 ok', () => {
    const n = (k: number) => by(portfolioRisk({ rows: tickers(['A', 'B', 'C', 'D', 'E'].slice(0, k)), displayCurrency: 'USD' }).factors, 'diversification').status;
    expect([2, 3, 4, 5].map(n)).toEqual(['alert', 'watch', 'watch', 'ok']);
  });
  it('all single stocks is a watch; a broad fund share of 20% or more is fine', () => {
    expect(div(kinds('Stock', ['A', 'B', 'C', 'D', 'E', 'F'])).status).toBe('watch');
    expect(div({ ...kinds('Stock', ['A', 'B', 'C', 'D']), E: 'ETF', F: 'ETF' }).status).toBe('ok'); // 2 of 6 is 33%
    expect(div({ ...kinds('Stock', ['A', 'B', 'C', 'D', 'E']), F: 'ETF' }).status).toBe('watch'); // 1 of 6 is 16.7%
  });
  it('tickers outside the curated list are unclassified, never guessed, and not judged when most of the value is unclassified', () => {
    const f = div(kinds('Stock', ['A', 'B']));
    expect(f.status).toBe('ok');
    expect(f.numbers.unclassified).toBe(4);
    expect(f.numbers.fundSharePct).toBeUndefined();
  });
});

describe('volatility and drawdown from a series', () => {
  it('stdev of known returns, annualised by sqrt(252)', () => {
    const returns = dailyReturns(grown(alternating(0.01, 60)));
    expect(returns).toHaveLength(60);
    expect(annualisedVolatility(returns, 252)).toBeCloseTo(0.01 * Math.sqrt(60 / 59) * Math.sqrt(252) * 100, 6);
  });
  it('portfolioRisk reports that figure and its status', () => {
    const vol = (r: number) => by(portfolioRisk({ rows: [row('A', 1)], displayCurrency: 'USD', history: ready(grown(alternating(r, 60))) }).factors, 'volatility');
    expect(vol(0.01).numbers.volatilityPct).toBeCloseTo(15.99, 1);
    expect(vol(0.01).status).toBe('watch');
    expect(vol(0.02).status).toBe('alert');
    expect(vol(0.005).status).toBe('ok');
  });
  it('weekly points are annualised by sqrt(52)', () => {
    const f = by(portfolioRisk({ rows: [row('A', 1)], displayCurrency: 'USD', history: ready(grown(alternating(0.01, 60), 7)) }).factors, 'volatility');
    expect(f.numbers.volatilityPct).toBeCloseTo(0.01 * Math.sqrt(60 / 59) * Math.sqrt(52) * 100, 6);
  });
  it('money added along the way is not a gain: a flat price with purchases has zero volatility and drawdown', () => {
    const bought = Array.from({ length: 40 }, (_, i) => ({ t: date(i), value: 100 + 10 * i, invested: 100 + 10 * i }));
    expect(dailyReturns(bought).every((r) => Math.abs(r) < 1e-12)).toBe(true);
    const risk = portfolioRisk({ rows: [row('A', 1)], displayCurrency: 'USD', history: ready(bought) });
    expect(by(risk.factors, 'volatility').numbers.volatilityPct).toBeCloseTo(0);
    expect(by(risk.factors, 'drawdown').numbers.drawdownPct).toBeCloseTo(0);
  });
  it('drawdown is the largest peak to trough fall: 120 down to 80 is 33.3%', () => {
    const values = [100, 120, 90, 100, 110, 80, 95];
    const returns = dailyReturns(values.map((value, i) => ({ t: date(i), value, invested: 100 })));
    expect(maxDrawdown(returns)).toBeCloseTo(33.333, 2);
    expect(maxDrawdown([0.1, 0.1])).toBe(0);
  });
  it('needs 30 price days: 29 says not enough history and is left out of the score', () => {
    const short = by(portfolioRisk({ rows: [row('A', 1)], displayCurrency: 'USD', history: ready(flat.slice(0, 29)) }).factors, 'volatility');
    expect(short.status).toBe('unknown');
    expect(short.value).toBe('Not enough history');
    expect(short.risk).toBeNull();
    expect(by(portfolioRisk({ rows: [row('A', 1)], displayCurrency: 'USD', history: ready(flat.slice(0, 30)) }).factors, 'volatility').status).toBe('ok');
  });
  it('says why history is missing: loading, error, none', () => {
    const value = (history?: RiskHistory) => by(portfolioRisk({ rows: [row('A', 1)], displayCurrency: 'USD', history }).factors, 'volatility').value;
    expect(value({ points: [], status: 'loading' })).toBe('Loading price history');
    expect(value({ points: [], status: 'error' })).toBe('Needs price history: not available right now');
    expect(value()).toBe('Not enough history');
  });
});

describe('score', () => {
  const one = [row('AAPL', 100)];
  it('without history the unknown factors are re-weighted out: 55 of 60 weight points', () => {
    // concentration 35 x 1, diversification 10 x 1, region 10 x 1, currency 5 x 0, over the 60 that have data
    const r = portfolioRisk({ rows: one, displayCurrency: 'USD' });
    expect(r.score).toBe(Math.round((55 / 60) * 100));
    expect(r.level).toBe('high');
  });
  it('with a flat history the same portfolio is scored over all 100: 55', () => {
    const r = portfolioRisk({ rows: one, displayCurrency: 'USD', history: ready(flat) });
    expect(r.score).toBe(55);
    expect(r.level).toBe('elevated');
  });
  it('weights are the documented ones and sum to 100', () => {
    const w = RISK_RULES;
    expect(w.concentration.weight + w.volatility.weight + w.drawdown.weight + w.region.weight + w.currency.weight + w.diversification.weight).toBe(100);
  });
  it('a spread portfolio with a calm history is low', () => {
    const r = portfolioRisk({ rows: spread, displayCurrency: 'USD', history: ready(flat) });
    expect(r.level).toBe('low');
    expect(r.score).toBeLessThan(25);
  });
});

describe('summary sentence', () => {
  const rows = [row('AAPL', 46), row('MSFT', 30), row('MC.PA', 24, 'EU', 'EUR')];
  it('names the triggered factors with real numbers, alerts first, at most three', () => {
    expect(portfolioRisk({ rows, displayCurrency: 'USD' }).summary).toBe('Your portfolio is concentrated: AAPL is 46% of its value, and it holds only 3 holdings.');
    const withVol = portfolioRisk({ rows, displayCurrency: 'USD', history: ready(grown(alternating(0.016, 60))) }).summary;
    expect(withVol).toBe('Your portfolio is concentrated: AAPL is 46% of its value, it moved 26% a year, and it holds only 3 holdings.');
  });
  it('says plainly when nothing is triggered', () => {
    expect(portfolioRisk({ rows: spread, displayCurrency: 'USD' }).summary).toBe('No risk flag is raised: your largest holding is 17% of its value.');
    expect(portfolioRisk({ rows: spread, displayCurrency: 'USD', history: ready(flat) }).summary).toBe('No risk flag is raised: your largest holding is 17% of its value, and it moved 0% a year.');
  });
  it('has no advice wording and no dashes in the copy', () => {
    const text = [portfolioRisk({ rows, displayCurrency: 'USD' }), portfolioRisk({ rows: [row('A', 1)], displayCurrency: 'USD' })].flatMap((r) => [r.summary, ...r.factors.flatMap((f) => [f.rule, f.value])]).join(' ');
    expect(text).not.toMatch(/\b(buy|sell|should|must)\b/i);
    expect(text).not.toMatch(/--|—/);
  });
});

describe('empty, stale and tiny', () => {
  it('no positions: unknown, no score, no factors', () => {
    const r = portfolioRisk({ rows: [], displayCurrency: 'USD' });
    expect(r).toMatchObject({ score: null, level: 'unknown', factors: [], summary: 'Add a position to see your risk check.' });
    expect(r.coverage.holdings).toBe(0);
  });
  it('only stale rows: unknown, counted as left out', () => {
    const r = portfolioRisk({ rows: [staleRow('A'), staleRow('B')], displayCurrency: 'USD' });
    expect(r.level).toBe('unknown');
    expect(r.coverage.stale).toBe(2);
    expect(r.summary).toBe('No position has a live price yet, so there is nothing to check.');
  });
  it('stale rows are left out of the weights and counted', () => {
    const r = portfolioRisk({ rows: [row('A', 50), row('B', 50), row('C', 50), staleRow('Z')], displayCurrency: 'USD' });
    expect(r.coverage).toMatchObject({ holdings: 3, stale: 1 });
    expect(by(r.factors, 'concentration').numbers.top).toBeCloseTo(100 / 3);
  });
  it('zero and tiny values give finite numbers', () => {
    const r = portfolioRisk({ rows: [row('A', 1e-9), row('B', 1e-9), row('C', 0), row('D', 2e-9)], displayCurrency: 'USD' });
    expect(r.coverage.holdings).toBe(3);
    expect(Number.isFinite(r.score)).toBe(true);
    expect(r.factors.every((f) => Object.values(f.numbers).every(Number.isFinite))).toBe(true);
  });
});
