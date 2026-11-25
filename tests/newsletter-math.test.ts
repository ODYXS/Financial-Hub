// Newsletter pure helpers: relative and absolute times (including bad dates), source counts and filter, earnings windows, grouping by day,
// hour labels, EPS text, US-only tickers, and dropping malformed server rows.
import { describe, expect, it } from 'vitest';
import type { DigestCard, DigestSource } from '../src/lib/apiTypes';
import {
  absoluteTime, categoryChips, CATEGORIES, cleanCards, cleanEvents, cleanSources, currencyPrefix, earningsTickers, filterCards, epsVerdict, formatDay, formatEps, formatRevenue, groupByDate, headlineMix, hourLabel, quarterLabel, revenueVerdict, newestFirst, relativeTime, sourceCounts,
  sourceStatusText, visibleSources, windowRange,
} from '../src/features/newsletter/newsletterMath';

const NOW = Date.parse('2026-11-24T12:00:00Z');
const src = (id: string, kind: DigestSource['kind'], status: DigestSource['status'], count: number, name = id.toUpperCase()): DigestSource => ({ id, name, kind, status, count });
const card = (id: string, sourceId: DigestCard['sourceId'], publishedAt = '2026-11-24T10:00:00Z', category?: DigestCard['category']): DigestCard => ({ id, sourceId, source: sourceId.toUpperCase(), title: id, summary: '', url: '', publishedAt, ...(category ? { category } : {}) });

describe('relativeTime / absoluteTime', () => {
  it('reads recent times in plain words', () => {
    expect(relativeTime('2026-11-24T11:59:40Z', NOW)).toBe('just now');
    expect(relativeTime('2026-11-24T11:55:00Z', NOW)).toBe('5 minutes ago');
    expect(relativeTime('2026-11-24T09:00:00Z', NOW)).toBe('3 hours ago');
    expect(relativeTime('2026-11-12T12:00:00Z', NOW)).toBe('12 days ago');
  });
  it('falls back to the date after 30 days', () => {
    expect(relativeTime('2026-09-01T12:00:00Z', NOW)).toMatch(/Sept?\s2026/);
  });
  it('never shows Invalid Date or NaN', () => {
    for (const bad of ['', 'nope', '2026-13-45']) {
      expect(relativeTime(bad, NOW)).toBe('date unknown');
      expect(absoluteTime(bad)).toBe('date unknown');
    }
    expect(absoluteTime('2026-11-24T10:00:00Z')).toMatch(/2026/);
  });
});

describe('digest sources', () => {
  const cards = [card('a', 'imf'), card('b', 'grok'), card('c', 'imf')];
  it('counts cards per source in first-seen order', () => {
    expect(sourceCounts(cards).map((s) => [s.sourceId, s.count])).toEqual([['imf', 2], ['grok', 1]]);
    expect(sourceCounts([])).toEqual([]);
  });
  it('builds category chips: All first, then only categories that have cards, in the fixed order, with counts', () => {
    const list = [card('a', 'bbc', undefined, 'Regulation'), card('b', 'bbc', undefined, 'Markets'), card('c', 'fed', undefined, 'Regulation'), card('d', 'ecb', undefined, 'Central banks'), card('e', 'old')];
    expect(categoryChips(list).map((c) => [c.value, c.label, c.count])).toEqual([['all', 'All', 5], ['Markets', 'Markets', 1], ['Central banks', 'Central banks', 1], ['Regulation', 'Regulation', 2]]);
    expect(categoryChips([])).toEqual([{ value: 'all', label: 'All', count: 0 }]);
    expect(CATEGORIES).toEqual(['Markets', 'Economy', 'Central banks', 'Companies', 'Regulation']);
  });
  it('filters by category, All and an unknown value keep everything, order kept', () => {
    const list = [card('a', 'bbc', undefined, 'Regulation'), card('b', 'bbc', undefined, 'Markets'), card('c', 'fed', undefined, 'Regulation'), card('e', 'old')];
    expect(filterCards(list, 'Regulation').map((c) => c.id)).toEqual(['a', 'c']);
    expect(filterCards(list, 'Economy')).toEqual([]);
    expect(filterCards(list, 'all')).toHaveLength(4);
    expect(filterCards(list, 'institution')).toHaveLength(4);
    expect(filterCards(newestFirst(list), 'Regulation')).toHaveLength(2);
  });
  it('mixes headlines across sources for Ask AI, newest of each source first', () => {
    const many = [...Array.from({ length: 10 }, (_, i) => card(`bbc${i}`, 'bbc')), card('fed0', 'fed'), card('ecb0', 'ecb'), card('fed1', 'fed')];
    expect(headlineMix(many, 8).map((c) => c.id)).toEqual(['bbc0', 'fed0', 'ecb0', 'bbc1', 'fed1', 'bbc2', 'bbc3', 'bbc4']);
    expect(headlineMix(many.slice(0, 3), 8)).toHaveLength(3);
    expect(headlineMix([], 8)).toEqual([]);
  });
  it('sorts newest first and sinks unreadable dates', () => {
    const sorted = newestFirst([card('bad', 'rss', 'junk'), card('old', 'rss', '2026-11-01T00:00:00Z'), card('new', 'rss', '2026-11-24T00:00:00Z')]);
    expect(sorted.map((c) => c.id)).toEqual(['new', 'old', 'bad']);
  });
  it('lists only live and failing sources, never unconfigured ones', () => {
    const all = [src('fed', 'institution', 'ok', 8), src('imf', 'institution', 'skipped', 0), src('sec', 'institution', 'error', 0), src('x', 'news', 'skipped', 0)];
    expect(visibleSources(all).map((s) => s.id)).toEqual(['fed', 'sec']);
    expect(visibleSources([src('grok', 'news', 'skipped', 0)])).toEqual([]);
  });
  it('words each visible status plainly', () => {
    expect(sourceStatusText(src('fed', 'institution', 'ok', 8, 'Federal Reserve'))).toBe('Federal Reserve 8');
    expect(sourceStatusText(src('sec', 'institution', 'error', 0, 'SEC'))).toBe('SEC: temporarily unavailable');
  });
});

describe('windowRange', () => {
  it('this week ends on the coming Sunday (today when it is Sunday)', () => {
    expect(windowRange('week', new Date(2026, 10, 24))).toEqual({ from: '2026-11-24', to: '2026-11-29' });
    expect(windowRange('week', new Date(2026, 10, 29))).toEqual({ from: '2026-11-29', to: '2026-11-29' });
  });
  it('next 2 weeks adds 14 days across a month and year end', () => {
    expect(windowRange('two-weeks', new Date(2026, 10, 24))).toEqual({ from: '2026-11-24', to: '2026-12-08' });
    expect(windowRange('two-weeks', new Date(2026, 11, 25))).toEqual({ from: '2026-12-25', to: '2027-01-08' });
  });
  it('this month ends on its last day, leap February included', () => {
    expect(windowRange('month', new Date(2026, 10, 24)).to).toBe('2026-11-30');
    expect(windowRange('month', new Date(2028, 1, 3)).to).toBe('2028-02-29');
  });
});

describe('groupByDate / formatDay', () => {
  it('groups by day ascending, estimates first then symbol, unreadable dates last', () => {
    const g = groupByDate([
      { symbol: 'MSFT', date: '2026-11-26', epsEstimate: 1 },
      { symbol: 'ZZ', date: 'soon', epsEstimate: null },
      { symbol: 'NVDA', date: '2026-11-25', epsEstimate: 2 },
      { symbol: 'AAPL', date: '2026-11-26', epsEstimate: null },
      { symbol: 'BAD', date: '2026-02-30', epsEstimate: null },
    ]);
    expect(g.map((d) => d.date)).toEqual(['2026-11-25', '2026-11-26', '']);
    expect(g[1].events.map((e) => e.symbol)).toEqual(['MSFT', 'AAPL']); // MSFT has an estimate, AAPL has none
    expect(g[2].events.map((e) => e.symbol)).toEqual(['BAD', 'ZZ']);
    expect(groupByDate([])).toEqual([]);
  });
  it('formats the weekday and date, says Today and Tomorrow, and flags a bad date', () => {
    expect(formatDay('2026-11-25')).toBe('Wed 25 Nov');
    expect(formatDay('2026-11-25', '2026-11-25')).toBe('Today · Wed 25 Nov');
    expect(formatDay('2026-11-26', '2026-11-25')).toBe('Tomorrow · Thu 26 Nov');
    expect(formatDay('2026-11-28', '2026-11-25')).toBe('Sat 28 Nov');
    expect(formatDay('2026-01-01', '2025-12-31')).toBe('Tomorrow · Thu 1 Jan'); // across a year end
    expect(formatDay('2026-11-25', 'garbage')).toBe('Wed 25 Nov');
    expect(formatDay('2026-02-30')).toBe('Date unknown');
    expect(formatDay('x')).toBe('Date unknown');
  });
});

describe('hourLabel / quarterLabel', () => {
  it('maps the three codes to words and everything else to "Time not given"', () => {
    expect(hourLabel('bmo')).toBe('Before market opens');
    expect(hourLabel('amc')).toBe('After market closes');
    expect(hourLabel('dmh')).toBe('During market hours');
    for (const odd of ['<b>x</b>', '', 'constructor', undefined]) expect(hourLabel(odd)).toBe('Time not given');
  });
  it('needs both the quarter and the year', () => {
    expect(quarterLabel({ quarter: 3, year: 2026 })).toBe('Q3 2026');
    expect(quarterLabel({ quarter: 3 })).toBeNull();
    expect(quarterLabel({ year: 2026 })).toBeNull();
  });
});

const TS = String.fromCharCode(0x2009); // the thin space between a currency code and the number

describe('currencyPrefix', () => {
  it('is $ for USD, the code and a thin space for any other three-letter code, and nothing when unknown or odd', () => {
    expect(currencyPrefix('USD')).toBe('$');
    expect(currencyPrefix('CNY')).toBe('CNY' + TS);
    expect(currencyPrefix('ZZZ')).toBe('ZZZ' + TS); // a code the platform may not know is still shown, never dropped or turned into a dollar
    for (const odd of [undefined, '', 'usd', 'US', 'USDT', 'U$D', ' USD']) expect(currencyPrefix(odd)).toBe('');
  });
});

describe('formatEps / formatRevenue', () => {
  it('shows dollars with two decimals and a minus sign for a loss', () => {
    expect(formatEps(1.93, 'USD')).toBe('$1.93');
    expect(formatEps(1.5, 'USD')).toBe('$1.50');
    expect(formatEps(-0.35, 'USD')).toBe('-$0.35');
    expect(formatEps(-0.001, 'USD')).toBe('$0.00');
    expect(formatEps(0, 'USD')).toBe('$0.00');
    expect(formatEps(1234.5, 'USD')).toBe('$1,234.50');
  });
  it('shows another currency as its code, after the minus sign of a loss', () => {
    expect(formatEps(1.93, 'CNY')).toBe('CNY' + TS + '1.93');
    expect(formatEps(-0.35, 'CNY')).toBe('-CNY' + TS + '0.35');
    expect(formatEps(-0.001, 'EUR')).toBe('EUR' + TS + '0.00');
    expect(formatEps(150.2, 'JPY')).toBe('JPY' + TS + '150.20'); // always two decimals
    expect(formatEps(1234.5, 'GBP')).toBe('GBP' + TS + '1,234.50');
    expect(formatEps(1.5, 'ZZZ')).toBe('ZZZ' + TS + '1.50'); // unknown to Intl: the code, no error
  });
  it('shows a bare number, never a dollar sign, while the currency is unknown', () => {
    expect(formatEps(1.93)).toBe('1.93');
    expect(formatEps(-0.35)).toBe('-0.35');
    expect(formatEps(1.93, '')).toBe('1.93');
    expect(formatEps(1.93, 'not a code')).toBe('1.93');
    expect(formatRevenue(2_529_260_099)).toBe('2.5B');
    expect(formatRevenue(-800)).toBe('-800');
  });
  it('shortens revenue to B, M and K', () => {
    expect(formatRevenue(12_400_000_000, 'USD')).toBe('$12.4B');
    expect(formatRevenue(394_000_000_000, 'USD')).toBe('$394B');
    expect(formatRevenue(124_500_000_000, 'USD')).toBe('$124.5B');
    expect(formatRevenue(2_000_000_000, 'USD')).toBe('$2B');
    expect(formatRevenue(41_200_000, 'USD')).toBe('$41.2M');
    expect(formatRevenue(950_000, 'USD')).toBe('$950K');
    expect(formatRevenue(800, 'USD')).toBe('$800');
    expect(formatRevenue(0, 'USD')).toBe('$0');
    expect(formatRevenue(-2_500_000_000, 'USD')).toBe('-$2.5B');
  });
  it('keeps B, M and K for every currency (the live Kanzhun, Didi and Deere sizes)', () => {
    expect(formatRevenue(2_529_260_099, 'CNY')).toBe('CNY' + TS + '2.5B');
    expect(formatRevenue(66_724_743_120, 'CNY')).toBe('CNY' + TS + '66.7B');
    expect(formatRevenue(10_677_445_374, 'USD')).toBe('$10.7B');
    expect(formatRevenue(1_200_000_000, 'EUR')).toBe('EUR' + TS + '1.2B');
    expect(formatRevenue(41_200_000, 'GBP')).toBe('GBP' + TS + '41.2M');
    expect(formatRevenue(950_000, 'JPY')).toBe('JPY' + TS + '950K');
    expect(formatRevenue(-2_500_000_000, 'CNY')).toBe('-CNY' + TS + '2.5B');
  });
});

describe('epsVerdict / revenueVerdict', () => {
  it('Beat or Missed by the gap, and In line within one cent either way', () => {
    expect(epsVerdict(2.0, 1.93, 'USD')).toEqual({ kind: 'beat', label: 'Beat by $0.07' });
    expect(epsVerdict(1.86, 1.93, 'USD')).toEqual({ kind: 'miss', label: 'Missed by $0.07' });
    expect(epsVerdict(1.93, 1.93, 'USD')).toEqual({ kind: 'inline', label: 'In line' });
    expect(epsVerdict(1.93, 1.92).kind).toBe('inline'); // exactly one cent: float noise must not tip it
    expect(epsVerdict(1.92, 1.93).kind).toBe('inline');
    expect(epsVerdict(1.94, 1.92, 'USD')).toEqual({ kind: 'beat', label: 'Beat by $0.02' });
    expect(epsVerdict(1.91, 1.93, 'USD')).toEqual({ kind: 'miss', label: 'Missed by $0.02' });
  });
  it('treats a smaller loss as a beat and a bigger one as a miss', () => {
    expect(epsVerdict(-0.05, -0.14, 'USD')).toEqual({ kind: 'beat', label: 'Beat by $0.09' });
    expect(epsVerdict(-0.2, -0.14, 'USD')).toEqual({ kind: 'miss', label: 'Missed by $0.06' });
    expect(epsVerdict(0.05, -0.2, 'USD')).toEqual({ kind: 'beat', label: 'Beat by $0.25' });
  });
  it('compares revenue with a half percent band', () => {
    expect(revenueVerdict(35_100_000_000, 32_000_000_000, 'USD')).toEqual({ kind: 'beat', label: 'Beat by $3.1B' });
    expect(revenueVerdict(30_000_000_000, 32_000_000_000, 'USD')).toEqual({ kind: 'miss', label: 'Missed by $2B' });
    expect(revenueVerdict(11_920_000_000, 11_900_000_000).kind).toBe('inline');
  });
  it('writes the gap in the same currency as the amounts, and with no symbol when the currency is unknown', () => {
    expect(epsVerdict(2.1, 2.4, 'CNY')).toEqual({ kind: 'miss', label: 'Missed by CNY' + TS + '0.30' });
    expect(revenueVerdict(2_380_000_000, 2_529_260_099, 'CNY')).toEqual({ kind: 'miss', label: 'Missed by CNY' + TS + '149.3M' });
    expect(epsVerdict(2.0, 1.93)).toEqual({ kind: 'beat', label: 'Beat by 0.07' });
    expect(revenueVerdict(35_100_000_000, 32_000_000_000)).toEqual({ kind: 'beat', label: 'Beat by 3.1B' });
    expect(epsVerdict(1.93, 1.93)).toEqual({ kind: 'inline', label: 'In line' });
  });
});

describe('earningsTickers', () => {
  it('keeps unique upper-case US tickers and flags euro-area ones', () => {
    expect(earningsTickers(['msft', 'AAPL', 'MSFT', 'MC.PA', ' ', 'BRK.B'])).toEqual({ us: ['AAPL', 'MSFT'], hasEu: true });
    expect(earningsTickers([])).toEqual({ us: [], hasEu: false });
  });
});

describe('cleaning server rows', () => {
  it('drops malformed cards and events, tolerates missing fields', () => {
    const cards = cleanCards([
      { id: '1', sourceId: 'imf', source: 'IMF', title: ' T ', summary: 5, url: null, publishedAt: 'x' },
      { id: '2', sourceId: 'Evil <b>', title: 't' },
      null,
      'str',
      { id: '3', sourceId: 'x', title: '' },
    ]);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ title: 'T', summary: '', url: '' });
    expect(cards[0]).not.toHaveProperty('category');
    expect(cleanCards([{ id: '1', sourceId: 'bbc', title: 't', category: 'Economy' }, { id: '2', sourceId: 'bbc', title: 't', category: 'Evil' }]).map((c) => c.category)).toEqual(['Economy', undefined]);
    expect(cleanCards({})).toEqual([]);
    expect(cleanSources([{ id: 'fed', name: 'Federal Reserve', kind: 'institution', status: 'ok', count: 3 }, { id: 'old', name: 'Old', status: 'error' }, { id: 'bad', name: 'Bad', status: 'weird' }])).toEqual([{ id: 'fed', name: 'Federal Reserve', kind: 'institution', status: 'ok', count: 3 }, { id: 'old', name: 'Old', kind: 'news', status: 'error', count: 0 }]);
    const events = cleanEvents([{ symbol: ' aapl ', date: '2026-11-25', epsEstimate: 'bad', hour: 7 }, { symbol: '', date: '2026-11-25' }, { symbol: 'X' }, null]);
    expect(events).toEqual([{ symbol: 'AAPL', date: '2026-11-25', epsEstimate: null }]);
    const full = cleanEvents([
      { symbol: 'nvda', date: '2026-11-25', epsEstimate: 0.89, hour: ' AMC ', quarter: 3, year: 2026, epsActual: 0.96, revenueEstimate: 32e9, revenueActual: 35.1e9 },
      { symbol: 'B', date: '2026-11-25', epsEstimate: null, hour: 'later', quarter: 9, year: 'x', epsActual: null, revenueEstimate: NaN, revenueActual: Infinity },
    ]);
    expect(full[0]).toEqual({ symbol: 'NVDA', date: '2026-11-25', epsEstimate: 0.89, hour: 'amc', quarter: 3, year: 2026, epsActual: 0.96, revenueEstimate: 32e9, revenueActual: 35.1e9 });
    expect(full[1]).toEqual({ symbol: 'B', date: '2026-11-25', epsEstimate: null });
  });
});
