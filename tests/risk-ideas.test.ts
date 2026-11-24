// Ideas for the Risk check: one card per factor on watch or alert, the user's own number in the reason, curated examples only from the screen,
// never a symbol the user already holds, generic options alone while the screen is not loaded, no buy or sell wording.
import { describe, expect, it } from 'vitest';
import type { Recommendation } from '../src/lib/apiTypes';
import type { PortfolioRow, Region } from '../src/lib/portfolio';
import { ideasFor, kindsOf, MAX_EXAMPLES } from '../src/features/dashboard/ideas';
import { portfolioRisk } from '../src/features/dashboard/riskMath';

const row = (ticker: string, value: number, region: Region = 'US', currency = 'USD'): PortfolioRow => ({
  position: { id: ticker, ticker, region, currency, quantity: 1, buy_price: value, buy_date: '2024-01-02', created_at: '2024-01-02T00:00:00Z' },
  valuation: { stale: false, marketValue: value, cost: value, gain: 0, gainPct: 0, dayChange: 0 },
});
const rec = (symbol: string, kind: 'ETF' | 'Stock', region: 'US' | 'EU', vol: number | null, currency = region === 'US' ? 'USD' : 'EUR'): Recommendation => ({
  symbol, name: `${symbol} name`, kind, region, price: 100, currency, beta: null, volatility: null, annualisedVolPct: vol, week52Low: null, week52High: null, rangePosition: null, rationale: '', rules: [], news: [],
});
const SCREEN = [rec('VOO', 'ETF', 'US', 12), rec('QQQ', 'ETF', 'US', 20), rec('VT', 'ETF', 'US', 11), rec('AAPL', 'Stock', 'US', 28), rec('CW8.PA', 'ETF', 'EU', 11.5), rec('EUNL.DE', 'ETF', 'EU', 11.8), rec('MC.PA', 'Stock', 'EU', 30)];

const concentrated = [row('AAPL', 60), row('MSFT', 25), row('MC.PA', 15, 'EU', 'EUR')];
const factorsOf = (rows: PortfolioRow[], displayCurrency = 'USD') => portfolioRisk({ rows, displayCurrency, kinds: kindsOf(SCREEN) }).factors;

describe('ideasFor', () => {
  it('one idea per factor on watch or alert, alerts first, with the user number in the reason', () => {
    const ideas = ideasFor(factorsOf(concentrated), SCREEN, ['AAPL', 'MSFT', 'MC.PA']);
    expect(ideas.map((i) => i.factorId)).toEqual(['concentration', 'diversification', 'region']);
    expect(ideas[0].status).toBe('alert');
    expect(ideas[0].why).toBe('AAPL is 60% of your portfolio value, so one holding drives much of your result.');
    expect(ideas[2].why).toContain('85%');
  });
  it('a calm portfolio has no ideas', () => {
    const calm = [...['A', 'B', 'C'].map((t) => row(t, 10)), ...['D', 'E', 'F'].map((t) => row(t, 10, 'EU', 'EUR'))];
    expect(ideasFor(factorsOf(calm), SCREEN, ['A'])).toEqual([]);
  });
  it('never suggests a symbol the user already holds, in any case', () => {
    const held = ['voo', 'AAPL', 'MSFT', 'MC.PA'];
    const ideas = ideasFor(factorsOf(concentrated), SCREEN, held);
    const symbols = ideas.flatMap((i) => i.examples.map((x) => x.symbol));
    expect(symbols.length).toBeGreaterThan(0);
    expect(symbols).not.toContain('VOO');
    expect(symbols.every((s) => !held.map((h) => h.toUpperCase()).includes(s))).toBe(true);
  });
  it('examples come only from the screen, are broad funds for concentration, at most three, with their real numbers', () => {
    const [first] = ideasFor(factorsOf(concentrated), SCREEN, ['AAPL', 'MSFT', 'MC.PA']);
    expect(first.examples.length).toBeLessThanOrEqual(MAX_EXAMPLES);
    expect(first.examples.map((x) => x.symbol)).toEqual(['VOO', 'QQQ', 'VT']);
    expect(first.examples[0].detail).toBe('ETF · US · 12.0% annual volatility, 12 months');
    expect(first.examples.every((x) => SCREEN.some((r) => r.symbol === x.symbol))).toBe(true);
  });
  it('region: the funds of the other region; currency: items priced in the display currency', () => {
    const us = [row('A', 10), row('B', 10), row('C', 10), row('D', 10), row('E', 10), row('F', 10)];
    const ideas = ideasFor(factorsOf(us, 'EUR'), SCREEN, ['A']);
    const region = ideas.find((i) => i.factorId === 'region');
    expect(region?.examples.map((x) => x.symbol)).toEqual(['CW8.PA', 'EUNL.DE']);
    const currency = ideas.find((i) => i.factorId === 'currency');
    expect(currency?.examples.every((x) => x.detail.includes('EU'))).toBe(true);
  });
  it('volatility: the lowest volatility first', () => {
    const history = { points: Array.from({ length: 61 }, (_, i) => ({ t: new Date(Date.parse('2025-01-01T00:00:00Z') + i * 86400000).toISOString().slice(0, 10), value: 100 * (i % 2 ? 0.97 : 1), invested: 100 })), status: 'ready' as const };
    const factors = portfolioRisk({ rows: [row('NVDA', 10)], displayCurrency: 'USD', history }).factors;
    const vol = ideasFor(factors, SCREEN, ['NVDA']).find((i) => i.factorId === 'volatility');
    expect(vol?.examples.map((x) => x.symbol)).toEqual(['VT', 'CW8.PA', 'EUNL.DE']);
  });
  it('without a screen only the generic options show', () => {
    const ideas = ideasFor(factorsOf(concentrated), null, ['AAPL']);
    expect(ideas.length).toBeGreaterThan(0);
    expect(ideas.every((i) => i.examples.length === 0 && i.options.length >= 2)).toBe(true);
    expect(ideas[0].options).toContain('Broad-market index funds that hold hundreds of companies');
  });
  it('keeps to options to look into: no buy or sell wording, no dashes', () => {
    const ideas = ideasFor(factorsOf(concentrated), SCREEN, ['AAPL']);
    const text = ideas.flatMap((i) => [i.title, i.why, ...i.options, ...i.examples.flatMap((x) => [x.name, x.detail])]).join(' ');
    expect(text).not.toMatch(/\b(buy|sell|should|must|recommend)\b/i);
    expect(text).not.toMatch(/--|—/);
  });
});

describe('kindsOf', () => {
  it('maps upper-case symbols to their kind, nothing for no screen', () => {
    expect(kindsOf(SCREEN)).toMatchObject({ VOO: 'ETF', AAPL: 'Stock', 'CW8.PA': 'ETF' });
    expect(kindsOf(null)).toEqual({});
  });
});
