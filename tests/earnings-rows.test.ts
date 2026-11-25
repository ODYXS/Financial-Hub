// Earnings rows with company names: which rows are on screen (pages of 25, all in "mine"), which tickers are asked for, how a /api/names
// answer is read (malformed values and unasked symbols dropped), and the batching rules of the shared names store (chunks of 25, known skipped).
import { describe, expect, it } from 'vitest';
import type { EarningsEvent } from '../src/lib/apiTypes';
import { countriesToAsk, missingSymbols, readAnswer, readCountries, readCurrencies } from '../src/features/dashboard/data/useNames';
import { chunk } from '../src/features/dashboard/data/useLiveQuotes';
import { PAGE_SIZE, countryName, filterEstimate, rowSymbols, visibleEvents } from '../src/features/newsletter/earningsRows';
import { groupByDate } from '../src/features/newsletter/newsletterMath';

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

describe('day order and paging with day headers', () => {
  const est = (symbol: string, date: string, epsEstimate: number | null): EarningsEvent => ({ symbol, date, epsEstimate });
  it('puts companies with an estimate first inside each day, then by ticker', () => {
    const g = groupByDate([est('AAA', '2026-11-26', null), est('ZZZ', '2026-11-26', 1.2), est('MMM', '2026-11-26', -0.3), est('BBB', '2026-11-25', null)]);
    expect(g.map((d) => d.date)).toEqual(['2026-11-25', '2026-11-26']);
    expect(g[1].events.map((e) => e.symbol)).toEqual(['MMM', 'ZZZ', 'AAA']);
  });
  it('cuts pages in that order, so a day header only ever lists rows of its own day and the names asked for are the rows on screen', () => {
    const events = [...Array.from({ length: 20 }, (_, i) => est(`A${String(i).padStart(2, '0')}`, '2026-11-26', null)), ...Array.from({ length: 10 }, (_, i) => est(`B${String(i).padStart(2, '0')}`, '2026-11-26', 1)), est('C00', '2026-11-27', 2)];
    const first = visibleEvents(events, 'market', 1);
    expect(first.shown).toHaveLength(25);
    expect(first.shown.slice(0, 10).every((e) => e.epsEstimate !== null)).toBe(true); // estimates lead the day
    const groups = groupByDate(first.shown);
    expect(groups).toHaveLength(1); // the second day is entirely on the next page
    expect(first.hidden).toBe(6);
    const all = visibleEvents(events, 'market', 2);
    expect(groupByDate(all.shown).map((g) => [g.date, g.events.length])).toEqual([['2026-11-26', 30], ['2026-11-27', 1]]);
    expect(rowSymbols(first.shown)).toHaveLength(25);
  });
});

describe('filterEstimate', () => {
  const events: EarningsEvent[] = [{ symbol: 'A', date: '2026-11-26', epsEstimate: 1 }, { symbol: 'B', date: '2026-11-26', epsEstimate: null }, { symbol: 'C', date: '2026-11-26', epsEstimate: 0 }, { symbol: 'D', date: '2026-11-26', epsEstimate: -1 }];
  it('keeps rows with an estimate (zero and negative count) and says how many it left out', () => {
    const r = filterEstimate(events, true);
    expect(r.listed.map((e) => e.symbol)).toEqual(['A', 'C', 'D']);
    expect(r.skipped).toBe(1);
  });
  it('off keeps everything and hides nothing', () => {
    expect(filterEstimate(events, false)).toEqual({ listed: events, skipped: 0 });
  });
  it('when nothing has an estimate the list is empty and the count is the whole list', () => {
    expect(filterEstimate([ev('X'), ev('Y')], true)).toEqual({ listed: [], skipped: 2 });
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

describe('readCountries', () => {
  it('keeps two-letter codes of the asked symbols, upper-cased, and drops everything else', () => {
    const res = { status: 'ok' as const, countries: { AAPL: 'us', MSFT: 'USA', KO: '', NVDA: 'US', TSLA: 7 as unknown as string, X: 'U1' }, errors: [], asOf: '' };
    expect(readCountries(res, ['AAPL', 'MSFT', 'KO', 'TSLA', 'X'])).toEqual({ AAPL: 'US' }); // NVDA was not asked
    for (const bad of [null, undefined, {}, { countries: null } as never]) expect(readCountries(bad, ['AAPL'])).toEqual({});
  });
});

describe('readCurrencies', () => {
  it('keeps three-letter codes of the asked symbols, upper-cased, and drops everything else', () => {
    const res = { status: 'ok' as const, countries: {}, currencies: { AAPL: 'usd', KZ: 'CNY', MSFT: 'US', KO: '', NVDA: 'USD', TSLA: 7 as unknown as string, X: 'U5D', Y: 'USDT' }, errors: [], asOf: '' };
    expect(readCurrencies(res, ['AAPL', 'KZ', 'MSFT', 'KO', 'TSLA', 'X', 'Y'])).toEqual({ AAPL: 'USD', KZ: 'CNY' }); // NVDA was not asked
    for (const bad of [null, undefined, {}, { currencies: null } as never]) expect(readCurrencies(bad, ['AAPL'])).toEqual({});
  });
  it('an older answer without currencies leaves every row without a symbol', () => {
    expect(readCurrencies({ status: 'ok', countries: { AAPL: 'US' }, errors: [], asOf: '' } as never, ['AAPL'])).toEqual({});
  });
});

describe('countryName', () => {
  it('writes the English country name, with no flag', () => {
    expect(countryName('US')).toBe('United States');
    expect(countryName('GB')).toBe('United Kingdom');
    expect(countryName('AE')).toBe('United Arab Emirates');
  });
  it('shows the raw code when the platform does not know it or rejects it', () => {
    for (const code of ['XX', 'ZZ', 'USA', '1', '']) expect(countryName(code)).toBe(code);
  });
});

describe('countriesToAsk', () => {
  const names = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);
  it('waits for the names: nothing is asked while they are unanswered or in flight', () => {
    expect(countriesToAsk(names(3), new Set(), new Set(), new Map(), new Set())).toEqual([]);
    expect(countriesToAsk(['A', 'B'], new Set(['A', 'B']), new Set(['B']), new Map(), new Set())).toEqual(['A']);
  });
  it('skips known and already asked countries, keeps row order, and splits into calls of at most 25', () => {
    const wanted = [...names(60), 'KO', 'MSFT'];
    const done = new Set(wanted.map((s) => s.toUpperCase()));
    const todo = countriesToAsk(wanted, done, new Set(), new Map([['KO', 'US']]), new Set(['MSFT']));
    expect(todo).toHaveLength(60);
    expect(todo.slice(0, 2)).toEqual(['T0', 'T1']);
    expect(chunk(todo, 25).map((c) => c.length)).toEqual([25, 25, 10]);
  });
});
