// Quote-fetching helpers: symbol de-duplication, 25-symbol chunking, and apiFetch error handling.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../src/features/dashboard/data/apiFetch';
import { chunk, normaliseSymbols } from '../src/features/dashboard/data/useLiveQuotes';

afterEach(() => vi.unstubAllGlobals());

describe('normaliseSymbols / chunk', () => {
  it('trims, uppercases, de-duplicates and drops empties', () => {
    expect(normaliseSymbols([' aapl', 'AAPL', '', 'mc.pa', '  '])).toEqual(['AAPL', 'MC.PA']);
  });
  it('splits into chunks of at most 25', () => {
    const sizes = chunk(Array.from({ length: 60 }, (_, i) => `S${i}`), 25).map((c) => c.length);
    expect(sizes).toEqual([25, 25, 10]);
    expect(chunk([], 25)).toEqual([]);
  });
});

describe('apiFetch', () => {
  it('returns parsed JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ a: 1 }), { status: 200 })));
    expect(await apiFetch<{ a: number }>('/api/x')).toEqual({ a: 1 });
  });
  it('throws a plain message on a non-2xx response', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 502 })));
    await expect(apiFetch('/api/x')).rejects.toThrow('Request failed (502).');
  });
});
