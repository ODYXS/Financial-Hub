// Proves GET /api/earnings: strict validation, unconfigured mode, scope filtering, window clamp, shared cache and no leaks.
// The Finnhub calendar payload is hand-written from its documented shape (no key was available to record a real one).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sample from './fixtures/finnhub-earnings-sample.json?raw';
import { onRequestGet as earnings } from '../functions/api/earnings';
import { clearMemoryCache } from '../functions/_lib/cache';
import { clearRateLimit } from '../functions/_lib/ratelimit';
import type { EarningsEvent, Env } from '../functions/_lib/types';

const KEY = 'sekret-finnhub-key';
const env: Env = { FINNHUB_API_KEY: KEY };
const call = (path: string, e: Env = env) => earnings({ request: new Request(`https://hub.test${path}`), env: e } as unknown as Parameters<typeof earnings>[0]) as Promise<Response>;
const calendar = (rows: Record<string, unknown>[]) => new Response(JSON.stringify({ earningsCalendar: rows }));
type Body = { status: string; events: EarningsEvent[]; from: string; to: string; asOf: string };

beforeEach(() => {
  clearMemoryCache();
  clearRateLimit();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-24T10:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('GET /api/earnings validation', () => {
  it('answers 400 on bad scope, symbols and dates', async () => {
    const tooMany = Array.from({ length: 51 }, (_, i) => `S${i}`).join(',');
    for (const q of [
      '?scope=all',
      '?scope=mine',
      '?scope=mine&symbols=',
      '?scope=mine&symbols=%3Cscript%3E',
      '?scope=mine&symbols=TOOLONGSYMBOL1',
      `?scope=mine&symbols=${tooMany}`,
      '?scope=market&from=2026-13-01',
      '?scope=market&from=2026-02-30',
      '?scope=market&from=20261101',
      '?scope=market&from=tomorrow',
      '?scope=market&to=2026-11-1',
      '?scope=market&from=2026-11-10&to=2026-11-01',
    ]) {
      const res = await call(`/api/earnings${q}`);
      expect(res.status, q).toBe(400);
      expect(await res.json()).toHaveProperty('error');
    }
  });
});

describe('GET /api/earnings', () => {
  it('without a key answers 200 unconfigured with the default window and never fetches', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = await call('/api/earnings?scope=market', {});
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'unconfigured', events: [], from: '2026-11-24', to: '2026-12-08' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('market scope returns the sorted calendar capped at 200 and keeps the key out of URL and body', async () => {
    const rows = Array.from({ length: 250 }, (_, i) => ({ symbol: `S${String(i).padStart(3, '0')}`, date: i % 2 ? '2026-11-30' : '2026-11-26', epsEstimate: i === 0 ? 1.25 : null, hour: 'amc' }));
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => calendar([{ symbol: 'ZZZ', date: '2026-11-24', epsEstimate: '2.5' }, { date: '2026-11-25' }, ...rows]));
    vi.stubGlobal('fetch', fetchMock);
    const res = await call('/api/earnings?scope=market');
    const text = await res.text();
    const body = JSON.parse(text) as Body;
    expect(res.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.events).toHaveLength(200);
    expect(body.events[0]).toMatchObject({ symbol: 'ZZZ', epsEstimate: 2.5 });
    expect(body.events.map((e) => e.date)).toEqual([...body.events.map((e) => e.date)].sort());
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/calendar/earnings?from=2026-11-24&to=2026-12-08');
    expect(String(fetchMock.mock.calls[0]?.[0])).not.toContain(KEY);
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('X-Finnhub-Token')).toBe(KEY);
    expect(text).not.toContain(KEY);
  });

  it('mine scope filters to the requested symbols (dot and dash forms match) and shares one cached calendar', async () => {
    const fetchMock = vi.fn(async (_url: string) => calendar([
      { symbol: 'MSFT', date: '2026-11-27', epsEstimate: 3.1 },
      { symbol: 'AAPL', date: '2026-11-25', epsEstimate: 1.5, hour: 'bmo' },
      { symbol: 'BRK.B', date: '2026-11-26', epsEstimate: null },
      { symbol: 'TSLA', date: '2026-11-25', epsEstimate: 0.7 },
    ]));
    vi.stubGlobal('fetch', fetchMock);
    const mine = (await (await call('/api/earnings?scope=mine&symbols=msft,aapl,brk-b')).json()) as Body;
    expect(mine.events.map((e) => e.symbol)).toEqual(['AAPL', 'BRK.B', 'MSFT']);
    expect(mine.events[0]).toEqual({ symbol: 'AAPL', date: '2026-11-25', epsEstimate: 1.5, hour: 'bmo' });
    const other = (await (await call('/api/earnings?scope=mine&symbols=TSLA')).json()) as Body;
    expect(other.events.map((e) => e.symbol)).toEqual(['TSLA']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('clamps a window over 31 days and honours explicit dates', async () => {
    const fetchMock = vi.fn(async (_url: string) => calendar([]));
    vi.stubGlobal('fetch', fetchMock);
    const wide = (await (await call('/api/earnings?scope=market&from=2026-11-01&to=2027-03-01')).json()) as Body;
    expect(wide).toMatchObject({ from: '2026-11-01', to: '2026-12-02', events: [] });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('from=2026-11-01&to=2026-12-02');
    const onlyFrom = (await (await call('/api/earnings?scope=market&from=2026-12-20')).json()) as Body;
    expect(onlyFrom).toMatchObject({ from: '2026-12-20', to: '2027-01-03' });
  });

  it('answers 502 with a fixed message when Finnhub fails', async () => {
    vi.stubGlobal('fetch', async () => new Response(`upstream says ${KEY} https://finnhub.io/x`, { status: 403 }));
    const res = await call('/api/earnings?scope=market');
    const text = await res.text();
    expect(res.status).toBe(502);
    for (const bad of [KEY, 'finnhub.io', 'upstream says', 'https://']) expect(text).not.toContain(bad);
  });
});

describe('GET /api/earnings fields (hand-written fixture from the Finnhub schema)', () => {
  const run = async () => {
    vi.stubGlobal('fetch', async () => new Response(sample));
    return ((await (await call('/api/earnings?scope=market&from=2026-11-25&to=2026-11-30')).json()) as Body).events;
  };
  const by = (events: EarningsEvent[], symbol: string) => events.find((e) => e.symbol === symbol);

  it('keeps quarter, year, actuals and revenue as finite numbers and drops the rest', async () => {
    const events = await run();
    expect(events).toHaveLength(7); // the row without a symbol is dropped
    expect(by(events, 'NVDA')).toEqual({ symbol: 'NVDA', date: '2026-11-25', epsEstimate: 0.89, hour: 'bmo', quarter: 3, year: 2026, epsActual: 0.96, revenueEstimate: 32000000000, revenueActual: 35100000000 });
    expect(by(events, 'AAPL')).toEqual({ symbol: 'AAPL', date: '2026-11-25', epsEstimate: 1.93, hour: 'amc', quarter: 4, year: 2026, revenueEstimate: 124500000000 });
    expect(by(events, 'WMT')).toMatchObject({ epsEstimate: -0.35, hour: 'dmh' });
    expect(by(events, 'SMLC')).toEqual({ symbol: 'SMLC', date: '2026-11-26', epsEstimate: null, quarter: 3, year: 2026, revenueEstimate: 41200000 }); // only a revenue estimate, no hour
  });

  it('normalises hour and never emits null, NaN or out-of-range values', async () => {
    const events = await run();
    expect(by(events, 'ODD1')).toEqual({ symbol: 'ODD1', date: '2026-11-26', epsEstimate: null }); // empty hour, null year and quarter
    expect(by(events, 'ODD2')).toEqual({ symbol: 'ODD2', date: '2026-11-27', epsEstimate: 0.1, epsActual: 0.1, year: 2026, revenueActual: 0 }); // unknown hour, quarter 7 and "n/a" dropped; a real 0 kept
    expect(by(events, 'BAD1')).toEqual({ symbol: 'BAD1', date: '2026-11-27', epsEstimate: 0.5, hour: 'amc' }); // " AMC " trimmed and lowered; year 20260, quarter 2.5 and "x" dropped
    for (const e of events) for (const k of ['quarter', 'year', 'epsActual', 'revenueEstimate', 'revenueActual'] as const) expect(e[k] === undefined || Number.isFinite(e[k])).toBe(true);
  });
});
