// Proves the recommendations screen: volatility maths, 52-week fallback, rule band edges, rationale wording,
// region filter, 400 on a bad region, and no key or upstream text in any response.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet as recommendations } from '../functions/api/recommendations';
import { clearMemoryCache } from '../functions/_lib/cache';
import { clearRateLimit } from '../functions/_lib/ratelimit';
import { extrasFit, parseChart, type Recommendations } from '../functions/_lib/recommendations/screen';
import { applyRules, volBand } from '../functions/_lib/recommendations/rules';
import { annualisedVolPct, range52, rangePositionOf } from '../functions/_lib/recommendations/stats';
import { UNIVERSE } from '../functions/_lib/recommendations/universe';
import { regionOf } from '../functions/_lib/symbols';
import type { Env } from '../functions/_lib/types';
import vooRaw from './fixtures/yahoo-chart-voo-1y.json?raw';

const call = (path: string, env: Env = {}) =>
  recommendations({ request: new Request(`https://hub.test${path}`), env } as unknown as Parameters<typeof recommendations>[0]) as Promise<Response>;

beforeEach(() => {
  clearMemoryCache();
  clearRateLimit();
});
afterEach(() => vi.unstubAllGlobals());

describe('universe', () => {
  it('has unique symbols that the symbol rules accept, matching their declared region', () => {
    expect(new Set(UNIVERSE.map((u) => u.symbol)).size).toBe(UNIVERSE.length);
    for (const u of UNIVERSE) expect(regionOf(u.symbol)).toBe(u.region);
  });
});

describe('stats', () => {
  it('computes annualised volatility from log returns', () => {
    const a = 0.01; // closes 100, up a, back: returns +a and -a, mean 0, sample stdev a*sqrt(2)
    expect(annualisedVolPct([100, 100 * Math.exp(a), 100], 3)).toBeCloseTo(a * Math.sqrt(2) * Math.sqrt(252) * 100, 9);
    expect(annualisedVolPct([100, 110, 121, 133.1], 4)).toBeCloseTo(0, 9);
  });

  it('returns null for too few closes', () => {
    expect(annualisedVolPct([100, 101, 102])).toBeNull();
  });

  it('falls back to min and max of the closes when the provider has no 52-week figures', () => {
    expect(range52(null, 5, [3, 9, 4])).toEqual({ high: 9, low: 3 });
    expect(range52(10, 2, [3, 9])).toEqual({ high: 10, low: 2 });
    expect(range52(null, null, [])).toEqual({ high: null, low: null });
  });

  it('places the price in the range, null when the range is missing or flat', () => {
    expect(rangePositionOf(15, 20, 10)).toBe(0.5);
    expect(rangePositionOf(25, 20, 10)).toBe(1);
    expect(rangePositionOf(5, 20, 10)).toBe(0);
    expect(rangePositionOf(10, 10, 10)).toBeNull();
    expect(rangePositionOf(null, 20, 10)).toBeNull();
  });

  it('parses the live 1y fixture to plausible numbers', () => {
    const chart = parseChart(JSON.parse(vooRaw));
    expect(chart.closes.length).toBeGreaterThan(200);
    const vol = annualisedVolPct(chart.closes);
    expect(vol).toBeGreaterThan(5);
    expect(vol).toBeLessThan(60);
    const { high, low } = range52(null, null, chart.closes);
    expect(high).toBe(Math.max(...chart.closes));
    expect(low).toBe(Math.min(...chart.closes));
  });
});

describe('rules', () => {
  const base = { kind: 'ETF', annualisedVolPct: null, rangePosition: null, beta: null } as const;

  it('bands volatility at 15 and 25', () => {
    expect([14.99, 15, 25, 25.01].map(volBand)).toEqual(['low', 'moderate', 'moderate', 'high']);
    expect(volBand(null)).toBeNull();
    expect(applyRules({ ...base, annualisedVolPct: 14.99 }).rules).toContain('vol:low');
    expect(applyRules({ ...base, annualisedVolPct: 25.01 }).rules).toContain('vol:high');
  });

  it('bands the 52-week position at one third and two thirds', () => {
    const id = (rangePosition: number) => applyRules({ ...base, rangePosition }).rules.find((r) => r.startsWith('range:'));
    expect(id(0.333)).toBe('range:lower-third');
    expect(id(1 / 3)).toBe('range:middle');
    expect(id(2 / 3)).toBe('range:middle');
    expect(id(0.667)).toBe('range:upper-third');
  });

  it('bands beta at 0.8 and 1.2', () => {
    const id = (beta: number) => applyRules({ ...base, beta }).rules.find((r) => r.startsWith('beta:'));
    expect([0.79, 0.8, 1.2, 1.21].map(id)).toEqual(['beta:low', 'beta:market', 'beta:market', 'beta:high']);
  });

  it('tags the kind', () => {
    expect(applyRules(base).rules).toEqual(['kind:broad-etf']);
    expect(applyRules({ ...base, kind: 'Stock' }).rules).toEqual(['kind:single-stock']);
  });

  it('composes the rationale from fired rules only', () => {
    expect(applyRules({ kind: 'ETF', annualisedVolPct: 18.2, rangePosition: 0.8, beta: null }).rationale).toBe(
      'Broad-market ETF with moderate volatility (18%) trading in the upper third of its 52-week range.',
    );
    expect(applyRules({ kind: 'Stock', annualisedVolPct: null, rangePosition: 0.5, beta: null }).rationale).toBe('Single stock trading in the middle of its 52-week range.');
    expect(applyRules({ kind: 'Stock', annualisedVolPct: 30, rangePosition: null, beta: 1.05 }).rationale).toBe(
      'Single stock with high volatility (30%) and a beta of 1.05 (close to the market).',
    );
    expect(applyRules(base).rationale).toBe('Broad-market ETF.');
  });

  it('never uses advice wording', () => {
    const text = applyRules({ kind: 'ETF', annualisedVolPct: 10, rangePosition: 0.1, beta: 0.5 }).rationale;
    expect(text).not.toMatch(/buy|sell|recommend|should/i);
  });
});

describe('extras budget', () => {
  it('fits the current universe and skips when the worst case would reach 50 subrequests', () => {
    expect(extrasFit(UNIVERSE)).toBe(true);
    expect(extrasFit(Array.from({ length: 15 }, () => UNIVERSE[0]))).toBe(false);
  });
});

describe('GET /api/recommendations', () => {
  const yahoo = (failing: string[] = []) => async (url: string) =>
    failing.some((s) => url.includes(`/chart/${s}?`)) ? new Response('upstream says sekret https://x', { status: 404 }) : new Response(vooRaw);

  it('answers 400 for a bad region', async () => {
    for (const q of ['?region=ASIA', '?region=', '?region=us', '?region=US,EU']) {
      const res = await call(`/api/recommendations${q}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toHaveProperty('error');
    }
  });

  it('returns the whole universe in curated order by default, with the disclaimer', async () => {
    vi.stubGlobal('fetch', yahoo());
    const res = await call('/api/recommendations');
    const body = (await res.json()) as Recommendations;
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=21600');
    expect(body.items.map((i) => i.symbol)).toEqual(UNIVERSE.map((u) => u.symbol));
    expect(body.disclaimer).toBe('Informational only. Not financial advice.');
    expect(new Date(body.asOf).toISOString()).toBe(body.asOf);
    const first = body.items[0];
    expect(first.beta).toBeNull();
    expect(first.news).toEqual([]);
    expect(first.rules).toContain('kind:broad-etf');
    expect(first.week52High).toBeGreaterThan(first.week52Low ?? Infinity);
    expect(first.rangePosition).toBeGreaterThanOrEqual(0);
    expect(first.rationale).toMatch(/^Broad-market ETF with /);
  });

  it('filters by region and shares one cached build', async () => {
    const fetchMock = vi.fn(yahoo());
    vi.stubGlobal('fetch', fetchMock);
    const eu = (await (await call('/api/recommendations?region=EU')).json()) as Recommendations;
    const us = (await (await call('/api/recommendations?region=US')).json()) as Recommendations;
    expect(eu.items.length).toBeGreaterThan(0);
    expect(eu.items.every((i) => i.region === 'EU' && i.currency === 'EUR')).toBe(true);
    expect(us.items.every((i) => i.region === 'US' && i.currency === 'USD')).toBe(true);
    expect(eu.items.length + us.items.length).toBe(UNIVERSE.length);
    expect(fetchMock).toHaveBeenCalledTimes(UNIVERSE.length);
  });

  it('skips failing symbols and returns the rest', async () => {
    vi.stubGlobal('fetch', yahoo(['ASML.AS']));
    const body = (await (await call('/api/recommendations')).json()) as Recommendations;
    expect(body.items.map((i) => i.symbol)).not.toContain('ASML.AS');
    expect(body.items).toHaveLength(UNIVERSE.length - 1);
  });

  it('uses Finnhub beta and the two newest news items from the last 7 days when a key is set', async () => {
    const now = Date.now() / 1000;
    const article = (n: number, ageDays: number) => ({ headline: `h${n}`, url: `https://news.test/${n}`, source: 's', datetime: Math.floor(now - ageDays * 86400), summary: 'long text' });
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('/stock/metric')) return new Response('{"metric":{"beta":1.3}}');
      if (url.includes('/company-news')) return new Response(JSON.stringify([article(1, 5), article(2, 1), article(3, 3), article(4, 9)]));
      return new Response(vooRaw);
    });
    const body = (await (await call('/api/recommendations?region=US', { FINNHUB_API_KEY: 'k' })).json()) as Recommendations;
    const us = body.items[0];
    expect(us.beta).toBe(1.3);
    expect(us.rules).toContain('beta:high');
    expect(us.news.map((n) => n.headline)).toEqual(['h2', 'h3']);
    expect(us.news[0]).not.toHaveProperty('summary');
    const eu = ((await (await call('/api/recommendations?region=EU', { FINNHUB_API_KEY: 'k' })).json()) as Recommendations).items[0];
    expect(eu.beta).toBeNull();
    expect(eu.news).toEqual([]);
  });

  it('answers 502 with a fixed message and no leaks when nothing answers', async () => {
    const env: Env = { FINNHUB_API_KEY: 'sekret-finnhub-key' };
    vi.stubGlobal('fetch', async () => new Response('upstream says sekret-finnhub-key https://finnhub.io/x', { status: 403 }));
    const res = await call('/api/recommendations', env);
    const text = await res.text();
    expect(res.status).toBe(502);
    expect(JSON.parse(text)).toEqual({ error: 'recommendations unavailable' });
    for (const bad of ['sekret', 'finnhub.io', 'upstream says', 'https://']) expect(text).not.toContain(bad);
  });

  it('keeps keys and upstream text out of a successful body when Finnhub fails', async () => {
    vi.stubGlobal('fetch', async (url: string) => (url.includes('finnhub') ? new Response('upstream says sekret-finnhub-key', { status: 403 }) : new Response(vooRaw)));
    const text = await (await call('/api/recommendations', { FINNHUB_API_KEY: 'sekret-finnhub-key' })).text();
    for (const bad of ['sekret', 'finnhub.io', 'upstream says']) expect(text).not.toContain(bad);
    expect(JSON.parse(text).items[0].beta).toBeNull();
  });
});
