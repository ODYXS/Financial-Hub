// Earnings rows with company names: which rows are on screen (pages of 25, all in "mine"), which tickers are asked for, how a /api/names
// answer is read (malformed values and unasked symbols dropped), and the batching rules of the shared names store (chunks of 25, known skipped).
import { describe, expect, it } from 'vitest';
import type { EarningsEvent } from '../src/lib/apiTypes';
import { missingSymbols, readAnswer } from '../src/features/dashboard/data/useNames';
import { chunk } from '../src/features/dashboard/data/useLiveQuotes';
import { PAGE_SIZE, rowSymbols, visibleEvents } from '../src/features/newsletter/earningsRows';

const ev = (symbol: string, date = '2026-11-30'): EarningsEvent => ({ symbol, date, epsEstimate: null });
const many = (n: number): EarningsEvent[] => Array.from({ length: n }, (_, i) => ev(`T${String(i).padStart(3, '0')}`));

describe('visibleEvents', () => {
  it('shows 25 rows of the market list, then 25 more per page, and counts what is hidden', () => {
    expect(PAGE_SIZE).toBe(25);
    const events = many(60);
    expect(visibleEvents(events, 'market', 1)).toMatchObject({ hidden: 35 });
    expect(visibleEvents(events, 'market', 1).shown).toHaveLength(25);
    expect(visibleEvents(events, 'market', 2).shown).toHaveLength(50);
    expect(visibleEvents(events, 'market', 3)).toMatchObject({ hidden: 0 });
    expect(visibleEvents(events, 'market', 3).shown).toHaveLength(60);
  });
  it('shows the whole short "mine" list at once', () => {
    expect(visibleEvents(many(40), 'mine', 1)).toMatchObject({ hidden: 0 });
  });
  it('pages in day order, so a page is never a random slice, and a bad page count still shows one page', () => {
    const events = [ev('ZZ', '2026-12-02'), ev('BB', '2026-11-30'), ev('AA', '2026-11-30'), ...many(30)];
    expect(visibleEvents(events, 'market', 0).shown.slice(0, 2).map((e) => e.symbol)).toEqual(['AA', 'BB']);
    expect(visibleEvents(events, 'market', 0).shown).toHaveLength(25);
  });
});

describe('rowSymbols', () => {
  it('lists each ticker once, in row order', () => {
    expect(rowSymbols([ev('AAPL'), ev('MSFT'), ev('AAPL', '2026-12-01')])).toEqual(['AAPL', 'MSFT']);
    expect(rowSymbols([])).toEqual([]);
  });
});

describe('readAnswer', () => {
  it('reads names and sectors by upper-case ticker and the failed lookups', () => {
    const res = { names: { AAPL: ' Apple Inc. ' }, sectors: { AAPL: 'Technology' }, errors: [{ symbol: 'msft', reason: 'yahoo: HTTP 403' }], asOf: '' };
    const a = readAnswer(res, ['AAPL', 'MSFT']);
    expect(a.names).toEqual({ AAPL: 'Apple Inc.' });
    expect(a.sectors).toEqual({ AAPL: 'Technology' });
    expect([...a.failed]).toEqual(['MSFT']);
  });
  it('ignores symbols nobody asked for, empty or non-text values, and a missing or broken body', () => {
    const a = readAnswer({ names: { AAPL: 'Apple', NVDA: 'Other', KO: '', MSFT: 7 as unknown as string }, sectors: { AAPL: '  ' } }, ['AAPL', 'KO', 'MSFT']);
    expect(a.names).toEqual({ AAPL: 'Apple' });
    expect(a.sectors).toEqual({});
    for (const bad of [null, undefined, {}, { names: null, errors: 'x' } as never]) expect(readAnswer(bad, ['AAPL'])).toMatchObject({ names: {}, sectors: {} });
  });
});

describe('batching', () => {
  it('splits 60 unknown tickers into calls of at most 25 and skips known, answered, in-flight and invalid ones', () => {
    const wanted = [...Array.from({ length: 60 }, (_, i) => `a${i}`), 'KO', 'AAPL', 'MSFT', 'BRK.B', 'VOD.L'];
    const todo = missingSymbols(wanted, new Map([['KO', 'Coca-Cola']]), new Set(['AAPL']), new Set(['MSFT']));
    expect(todo).toHaveLength(60); // upper-cased, KO / AAPL / MSFT skipped, BRK.B and VOD.L not valid tickers for the app
    expect(todo[0]).toBe('A0');
    expect(chunk(todo, 25).map((c) => c.length)).toEqual([25, 25, 10]);
  });
});
