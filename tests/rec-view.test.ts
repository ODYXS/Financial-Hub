// recView: the plain-English summary line, swing and beta wording, and the region x type filter with its count.
import { describe, expect, it } from 'vitest';
import type { Recommendation } from '../src/lib/apiTypes';
import { betaText, countLabel, filterRecs, rangeThird, summaryLine, swingLabel, swingText } from '../src/features/dashboard/recView';

const rec = (symbol: string, kind: 'ETF' | 'Stock', region: 'US' | 'EU'): Recommendation => ({
  symbol, name: symbol, kind, region, price: 1, currency: 'USD', beta: null, volatility: null, annualisedVolPct: null,
  week52Low: null, week52High: null, rangePosition: null, rationale: '', rules: [], news: [],
});

const JARGON = /beta|volatil|52|annualis|stdev|rule/i;

describe('summaryLine', () => {
  it('reads like everyday speech for the documented examples', () => {
    expect(summaryLine({ kind: 'ETF', volatility: 'low', rangePosition: 0.5 })).toBe('Steady fund: swings little, trades in the middle of its yearly range');
    expect(summaryLine({ kind: 'Stock', volatility: 'high', rangePosition: 0.9 })).toBe('Bumpy stock: swings a lot, near the top of its yearly range');
  });

  it('covers every kind x volatility x range third x missing data, with no jargon', () => {
    for (const kind of ['ETF', 'Stock'] as const)
      for (const volatility of [null, 'low', 'moderate', 'high'] as const)
        for (const rangePosition of [null, 0.1, 0.5, 0.9]) {
          const line = summaryLine({ kind, volatility, rangePosition });
          expect(line).not.toMatch(JARGON);
          expect(line.toLowerCase()).toContain(kind === 'ETF' ? 'fund' : 'stock');
          expect(line.startsWith(line[0].toUpperCase())).toBe(true);
          if (volatility === null && rangePosition === null) expect(line).toMatch(/not enough data/);
          if (volatility !== null) expect(line).toMatch(/swings/);
          if (rangePosition !== null) expect(line).toMatch(/yearly range/);
        }
  });

  it('leaves out a missing clause', () => {
    expect(summaryLine({ kind: 'ETF', volatility: null, rangePosition: 0.1 })).toBe('Fund: near the bottom of its yearly range');
    expect(summaryLine({ kind: 'Stock', volatility: 'moderate', rangePosition: null })).toBe('Stock: swings a fair amount');
  });

  it('cuts the range at the thirds, like the server rule', () => {
    expect(rangeThird(1 / 3)).toBe('middle');
    expect(rangeThird(2 / 3)).toBe('middle');
    expect(rangeThird(0.33)).toBe('lower');
    expect(rangeThird(0.67)).toBe('upper');
    expect(rangeThird(null)).toBeNull();
    expect(rangeThird(Number.NaN)).toBeNull();
  });
});

describe('swing and beta wording', () => {
  it('labels the swing band with a word', () => {
    expect(['low', 'moderate', 'high', null].map((v) => swingLabel(v as never))).toEqual(['Low swings', 'Moderate swings', 'High swings', null]);
  });

  it('says the yearly swing in words, rounded', () => {
    expect(swingText(18.4)).toBe('Swings about 18% a year');
    expect(swingText(null)).toBeNull();
  });

  it('turns beta into a sentence and keeps the number apart', () => {
    expect(betaText(0.5)).toEqual({ text: 'Moves less than the market', value: '0.50' });
    expect(betaText(0.8)?.text).toBe('Moves about as much as the market');
    expect(betaText(1.2)?.text).toBe('Moves about as much as the market');
    expect(betaText(1.35)).toEqual({ text: 'Moves more than the market', value: '1.35' });
    expect(betaText(null)).toBeNull();
    expect(betaText(0.5)?.text).not.toMatch(/beta/i);
  });
});

describe('filterRecs', () => {
  const items = [rec('VOO', 'ETF', 'US'), rec('MSFT', 'Stock', 'US'), rec('CW8.PA', 'ETF', 'EU'), rec('MC.PA', 'Stock', 'EU'), rec('ASML.AS', 'Stock', 'EU')];
  const symbols = (region: 'all' | 'US' | 'EU', type: 'all' | 'ETF' | 'Stock') => filterRecs(items, region, type).map((r) => r.symbol);

  it('filters by region and type and keeps the curated order', () => {
    expect(symbols('all', 'all')).toEqual(['VOO', 'MSFT', 'CW8.PA', 'MC.PA', 'ASML.AS']);
    expect(symbols('US', 'all')).toEqual(['VOO', 'MSFT']);
    expect(symbols('EU', 'Stock')).toEqual(['MC.PA', 'ASML.AS']);
    expect(symbols('US', 'ETF')).toEqual(['VOO']);
    expect(symbols('all', 'ETF')).toEqual(['VOO', 'CW8.PA']);
  });

  it('can come back empty, and the count reads "shown of total"', () => {
    expect(filterRecs(items.slice(0, 2), 'EU', 'ETF')).toEqual([]);
    expect(countLabel(symbols('EU', 'Stock').length, items.length)).toBe('2 of 5');
  });
});
