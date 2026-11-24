// Newsletter pure helpers: relative and absolute times (including bad dates), source counts and filter, earnings windows, grouping by day,
// hour labels, EPS text, US-only tickers, and dropping malformed server rows.
import { describe, expect, it } from 'vitest';
import type { DigestCard } from '../src/lib/apiTypes';
import {
  absoluteTime, cleanCards, cleanEvents, earningsTickers, filterCards, formatDay, formatEps, groupByDate, hourLabel, newestFirst, relativeTime, sourceCounts,
  sourceStatusText, windowRange,
} from '../src/features/newsletter/newsletterMath';

const NOW = Date.parse('2026-11-24T12:00:00Z');
const card = (id: string, sourceId: DigestCard['sourceId'], publishedAt = '2026-11-24T10:00:00Z'): DigestCard => ({ id, sourceId, source: sourceId.toUpperCase(), title: id, summary: '', url: '', publishedAt });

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
  it('filters by source, all keeps everything', () => {
    expect(filterCards(cards, 'imf').map((c) => c.id)).toEqual(['a', 'c']);
    expect(filterCards(cards, 'all')).toHaveLength(3);
    expect(filterCards(cards, 'x')).toEqual([]);
  });
  it('sorts newest first and sinks unreadable dates', () => {
    const sorted = newestFirst([card('bad', 'rss', 'junk'), card('old', 'rss', '2026-11-01T00:00:00Z'), card('new', 'rss', '2026-11-24T00:00:00Z')]);
    expect(sorted.map((c) => c.id)).toEqual(['new', 'old', 'bad']);
  });
  it('words each status plainly', () => {
    expect(sourceStatusText({ id: 'grok', name: 'Grok News Advisor', status: 'skipped', count: 0 })).toBe('Grok News Advisor: not connected yet');
    expect(sourceStatusText({ id: 'imf', name: 'IMF', status: 'ok', count: 1 })).toBe('IMF: live, 1 item');
    expect(sourceStatusText({ id: 'rss', name: 'RSS', status: 'error', count: 0 })).toBe('RSS: temporarily unavailable');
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
  it('groups by day ascending, symbols sorted, unreadable dates last', () => {
    const g = groupByDate([
      { symbol: 'MSFT', date: '2026-11-26', epsEstimate: 1 },
      { symbol: 'ZZ', date: 'soon', epsEstimate: null },
      { symbol: 'NVDA', date: '2026-11-25', epsEstimate: 2 },
      { symbol: 'AAPL', date: '2026-11-26', epsEstimate: null },
      { symbol: 'BAD', date: '2026-02-30', epsEstimate: null },
    ]);
    expect(g.map((d) => d.date)).toEqual(['2026-11-25', '2026-11-26', '']);
    expect(g[1].events.map((e) => e.symbol)).toEqual(['AAPL', 'MSFT']);
    expect(g[2].events.map((e) => e.symbol)).toEqual(['BAD', 'ZZ']);
    expect(groupByDate([])).toEqual([]);
  });
  it('formats the weekday and date, and flags a bad date', () => {
    expect(formatDay('2026-11-25')).toMatch(/Wednesday.*25.*November/);
    expect(formatDay('2026-02-30')).toBe('Date unknown');
    expect(formatDay('x')).toBe('Date unknown');
  });
});

describe('hourLabel / formatEps', () => {
  it('maps known codes, keeps unknown text as sent, and hides empty', () => {
    expect(hourLabel('bmo')).toBe('Before market open');
    expect(hourLabel(' AMC ')).toBe('After market close');
    expect(hourLabel('dmh')).toBe('During market hours');
    expect(hourLabel('<b>x</b>')).toBe('<b>x</b>');
    expect(hourLabel('')).toBeNull();
    expect(hourLabel(undefined)).toBeNull();
  });
  it('shows two decimals, n/a for null or non-finite', () => {
    expect(formatEps(1.5)).toBe('1.50');
    expect(formatEps(-0.141)).toBe('-0.14');
    expect(formatEps(null)).toBe('n/a');
    expect(formatEps(NaN)).toBe('n/a');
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
      { id: '2', sourceId: 'evil', title: 't' },
      null,
      'str',
      { id: '3', sourceId: 'x', title: '' },
    ]);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ title: 'T', summary: '', url: '' });
    expect(cleanCards({})).toEqual([]);
    const events = cleanEvents([{ symbol: ' aapl ', date: '2026-11-25', epsEstimate: 'bad', hour: 7 }, { symbol: '', date: '2026-11-25' }, { symbol: 'X' }, null]);
    expect(events).toEqual([{ symbol: 'AAPL', date: '2026-11-25', epsEstimate: null }]);
  });
});
