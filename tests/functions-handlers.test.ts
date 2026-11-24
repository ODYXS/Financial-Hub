// Proves the endpoints: 400 on bad input, fixed-shape success, and no key or upstream body in any response.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet as fx } from '../functions/api/fx';
import { onRequestGet as quotes } from '../functions/api/quotes';
import { clearMemoryCache } from '../functions/_lib/cache';
import { FX_CURRENCIES } from '../functions/_lib/currencies';
import { clearRateLimit } from '../functions/_lib/ratelimit';
import type { Env } from '../functions/_lib/types';
import frankfurterRaw from './fixtures/frankfurter-latest-eur.json?raw';
import yahooRaw from './fixtures/yahoo-chart-mc-pa.json?raw';

const call = (handler: typeof quotes, path: string, env: Env = {}) =>
  handler({ request: new Request(`https://hub.test${path}`), env } as unknown as Parameters<typeof quotes>[0]) as Promise<Response>;

beforeEach(() => {
  clearMemoryCache();
  clearRateLimit();
});
afterEach(() => vi.unstubAllGlobals());

describe('GET /api/quotes', () => {
  it('answers 400 on missing, unsupported and oversized input', async () => {
    for (const q of ['', '?symbols=', '?symbols=VOD.L', '?symbols=%3Cscript%3E', `?symbols=${Array.from({ length: 26 }, (_, i) => `S${i}`).join(',')}`]) {
      const res = await call(quotes, `/api/quotes${q}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toHaveProperty('error');
    }
  });

  it('returns quotes plus per-symbol errors with a TTL cache header', async () => {
    vi.stubGlobal('fetch', async (url: string) => (url.includes('MC.PA') ? new Response(yahooRaw) : new Response('{"chart":{"result":null}}', { status: 404 })));
    const res = await call(quotes, '/api/quotes?symbols=mc.pa,ZZZZ.PA');
    const body = (await res.json()) as { quotes: { symbol: string }[]; errors: { symbol: string }[] };
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=60');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(body.quotes.map((q) => q.symbol)).toEqual(['MC.PA']);
    expect(body.errors.map((e) => e.symbol)).toEqual(['ZZZZ.PA']);
  });

  it('never leaks keys, URLs or upstream bodies in errors', async () => {
    const env: Env = { FINNHUB_API_KEY: 'sekret-finnhub-key', TWELVE_DATA_API_KEY: 'sekret-twelve-key' };
    vi.stubGlobal('fetch', async () => new Response('upstream says sekret-finnhub-key https://finnhub.io/x', { status: 403 }));
    const res = await call(quotes, '/api/quotes?symbols=AAPL,MC.PA', env);
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).toContain('"errors"');
    for (const bad of ['sekret', 'finnhub.io', 'upstream says', 'https://']) expect(text).not.toContain(bad);
  });
});

describe('GET /api/fx', () => {
  it('answers 400 for a base outside the supported currencies, or an injected list', async () => {
    for (const q of ['', '?base=', '?base=RUB', '?base=EUR,USD', '?base=%3Cscript%3E', `?base=${'E'.repeat(500)}`]) {
      const res = await call(fx, `/api/fx${q}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toHaveProperty('error');
    }
  });

  it('returns all fifteen currencies from Frankfurter with a long cache header', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(frankfurterRaw));
    vi.stubGlobal('fetch', fetchMock);
    const res = await call(fx, '/api/fx?base=eur');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=21600');
    const body = (await res.json()) as { base: string; asOf: string; source: string; rates: Record<string, number> };
    expect(body).toMatchObject({ base: 'EUR', asOf: '2026-11-23', source: 'frankfurter' });
    expect(Object.keys(body.rates).sort()).toEqual([...FX_CURRENCIES].sort());
    expect(body.rates).toMatchObject({ EUR: 1, USD: 1.0939, JPY: 174.01, CHF: 0.9186, HKD: 8.5772 });
    expect(fetchMock.mock.calls[0][0]).toContain('base=EUR&symbols=USD%2CGBP%2CJPY%2CKRW%2CCHF%2CCAD%2CAUD%2CCNY%2CINR%2CSEK%2CNOK%2CDKK%2CSGD%2CHKD');
  });

  it('accepts every listed currency as the base and asks for the other fourteen', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response('x', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    for (const code of FX_CURRENCIES) {
      clearMemoryCache();
      expect((await call(fx, `/api/fx?base=${code}`)).status).toBe(502); // reached the provider, so the base was accepted
    }
    expect(decodeURIComponent(fetchMock.mock.calls[3][0]).split('symbols=')[1].split(',')).toHaveLength(14);
  });

  it('answers 502 instead of inventing a rate when one currency is missing', async () => {
    const { HKD: _dropped, ...rates } = (JSON.parse(frankfurterRaw) as { rates: Record<string, number> }).rates;
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ base: 'EUR', date: '2026-11-23', rates })));
    const res = await call(fx, '/api/fx?base=EUR');
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'fx provider unavailable' });
  });

  it('answers 502 without inventing rates when Frankfurter is down', async () => {
    vi.stubGlobal('fetch', async () => new Response('x', { status: 404 }));
    const res = await call(fx, '/api/fx?base=USD');
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'fx provider unavailable' });
  });
});
