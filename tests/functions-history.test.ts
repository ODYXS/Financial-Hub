// Proves /api/history: Yahoo bars parsed into local-date closes, ranges mapped to the right Yahoo params, 400s, partial failure, cache and no leakage.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet as history } from '../functions/api/history';
import { clearMemoryCache } from '../functions/_lib/cache';
import { parseYahooHistory } from '../functions/_lib/providers/yahoo';
import { clearRateLimit } from '../functions/_lib/ratelimit';
import type { Env, HistorySeries } from '../functions/_lib/types';
import aaplRaw from './fixtures/yahoo-history-aapl-1mo.json?raw';
import mcRaw from './fixtures/yahoo-history-mc-pa-1mo.json?raw';

type Body = { series: HistorySeries[]; errors: { symbol: string; reason: string }[]; range: string; asOf: string };

const call = (path: string, env: Env = {}) =>
  history({ request: new Request(`https://hub.test${path}`), env } as unknown as Parameters<typeof history>[0]) as Promise<Response>;

const yahooMock = () =>
  vi.fn(async (url: string, _init?: RequestInit) => (url.includes('/AAPL?') ? new Response(aaplRaw) : url.includes('/MC.PA?') ? new Response(mcRaw) : new Response('{"chart":{"result":null}}', { status: 404 })));

beforeEach(() => {
  clearMemoryCache();
  clearRateLimit();
});
afterEach(() => vi.unstubAllGlobals());

describe('parseYahooHistory', () => {
  it('turns the real AAPL fixture into ascending New York dates', () => {
    const s = parseYahooHistory('AAPL', JSON.parse(aaplRaw));
    expect(s).toMatchObject({ symbol: 'AAPL', currency: 'USD' });
    expect(s.points).toHaveLength(22);
    expect(s.points[0]).toEqual({ t: '2026-10-26', c: 343.91 }); // 13:30Z open is still the 26th in New York
    expect(s.points.at(-1)).toEqual({ t: '2026-11-24', c: 352.75 });
    expect(s.points.map((p) => p.t)).toEqual([...s.points.map((p) => p.t)].sort());
    expect(s.points.every((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.t) && p.c > 0)).toBe(true);
  });

  it('uses the exchange local date: Paris bars keep their own day, rounded to 4 decimals', () => {
    const s = parseYahooHistory('MC.PA', JSON.parse(mcRaw));
    expect(s.currency).toBe('EUR');
    expect(s.points[0]).toEqual({ t: '2026-10-26', c: 385.4 });
    expect(s.points.at(-1)).toEqual({ t: '2026-11-24', c: 391.15 });
  });

  it('is DST-correct: a weekly Paris bar at local midnight lands on Monday in summer and winter', () => {
    const ts = [Date.UTC(2026, 0, 4, 23) / 1000, Date.UTC(2026, 6, 5, 22) / 1000]; // Mon 00:00 in CET, then in CEST
    const body = { chart: { result: [{ meta: { exchangeTimezoneName: 'Europe/Paris', gmtoffset: 3600 }, timestamp: ts, indicators: { quote: [{ close: [10, 11] }] } }] } };
    expect(parseYahooHistory('MC.PA', body).points.map((p) => p.t)).toEqual(['2026-01-05', '2026-07-06']);
  });

  it('drops null, NaN and non-positive closes and keeps one point per date', () => {
    const day = 1793001600;
    const stamps = [day, day + 86400, day + 2 * 86400, day + 3 * 86400, day + 3 * 86400 + 60, day + 4 * 86400];
    const body = { chart: { result: [{ meta: { exchangeTimezoneName: 'Europe/Paris' }, timestamp: stamps, indicators: { quote: [{ close: [1, null, 'x', 4, 5, 0] }] } }] } };
    expect(parseYahooHistory('MC.PA', body).points).toEqual([{ t: '2026-10-26', c: 1 }, { t: '2026-10-29', c: 5 }]);
  });

  it('throws a plain error when nothing usable is in the body', () => {
    for (const body of [null, {}, { chart: { result: null } }, { chart: { result: [{ timestamp: [1], indicators: { quote: [{ close: [null] }] } }] } }]) {
      expect(() => parseYahooHistory('AAPL', body)).toThrow('no data');
    }
  });
});

describe('GET /api/history', () => {
  it('answers 400 on a bad range, a bad symbol, no symbols and more than 25', async () => {
    const many = Array.from({ length: 26 }, (_, i) => `S${i}`).join(',');
    for (const q of ['?symbols=AAPL&range=2y', '?symbols=AAPL&range=1mo', '?symbols=AAPL&range=%3Cscript%3E', '?symbols=VOD.L', '?symbols=%3Cscript%3E', '?symbols=', '', `?symbols=${many}`]) {
      const res = await call(`/api/history${q}`);
      expect(res.status, q).toBe(400);
      expect(await res.json()).toHaveProperty('error');
    }
  });

  it('returns series with currency from the region rule and a 6 hour cache header', async () => {
    vi.stubGlobal('fetch', yahooMock());
    const res = await call('/api/history?symbols=aapl,mc.pa');
    const body = (await res.json()) as Body;
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=21600');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(body.range).toBe('1y');
    expect(Date.parse(body.asOf)).not.toBeNaN();
    expect(body.errors).toEqual([]);
    expect(body.series.map((s) => [s.symbol, s.currency, s.points.length])).toEqual([['AAPL', 'USD', 22], ['MC.PA', 'EUR', 22]]);
  });

  it('maps each range to the right Yahoo range and interval (weekly only for 5y)', async () => {
    const fetchMock = yahooMock();
    vi.stubGlobal('fetch', fetchMock);
    const expected: Record<string, string> = { '1m': 'interval=1d&range=1mo', '3m': 'interval=1d&range=3mo', '6m': 'interval=1d&range=6mo', '1y': 'interval=1d&range=1y', '5y': 'interval=1wk&range=5y' };
    for (const [range, params] of Object.entries(expected)) {
      const res = await call(`/api/history?symbols=AAPL&range=${range}`);
      expect(((await res.json()) as Body).range).toBe(range);
      expect(fetchMock.mock.calls.at(-1)?.[0]).toBe(`https://query1.finance.yahoo.com/v8/finance/chart/AAPL?${params}`);
    }
    expect(fetchMock.mock.calls.at(-1)?.[1]).toMatchObject({ headers: { 'User-Agent': 'Mozilla/5.0' } });
  });

  it('keeps going when one symbol fails: error listed, no-store header', async () => {
    vi.stubGlobal('fetch', yahooMock());
    const res = await call('/api/history?symbols=AAPL,ZZZZ.PA');
    const body = (await res.json()) as Body;
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(body.series.map((s) => s.symbol)).toEqual(['AAPL']);
    expect(body.errors).toEqual([{ symbol: 'ZZZZ.PA', reason: 'yahoo: HTTP 404' }]);
  });

  it('answers 502 only when nothing came back', async () => {
    vi.stubGlobal('fetch', async () => new Response('x', { status: 404 }));
    const res = await call('/api/history?symbols=AAPL,MC.PA');
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'history unavailable' });
  });

  it('caches per symbol and range: a repeat or reordered call does not refetch', async () => {
    const fetchMock = yahooMock();
    vi.stubGlobal('fetch', fetchMock);
    await call('/api/history?symbols=AAPL,MC.PA&range=3m');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await call('/api/history?symbols=MC.PA,AAPL&range=3m');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await call('/api/history?symbols=AAPL&range=1m'); // another range is a new entry
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await call('/api/history?symbols=AAPL,MC.PA&range=3m');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('never leaks keys, URLs or upstream bodies in errors', async () => {
    vi.stubGlobal('fetch', async (url: string) => (url.includes('AAPL') ? new Response('upstream says sekret https://yahoo.example/x', { status: 403 }) : new Response(mcRaw)));
    const text = await (await call('/api/history?symbols=AAPL,MC.PA')).text();
    expect(text).toContain('"errors"');
    for (const bad of ['sekret', 'upstream says', 'yahoo.example', 'query1.finance', 'https://']) expect(text).not.toContain(bad);
  });
});
