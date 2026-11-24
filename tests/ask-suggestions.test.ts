// Ask AI preview pure logic: the client-side suggestion filter and the wrap-around highlight index.
import { describe, expect, it } from 'vitest';
import { filterSuggestions, SUGGESTIONS, wrapIndex } from '../src/features/newsletter/askSuggestions';

describe('filterSuggestions', () => {
  it('lists everything for an empty or blank query', () => {
    expect(filterSuggestions(SUGGESTIONS, '')).toHaveLength(SUGGESTIONS.length);
    expect(filterSuggestions(SUGGESTIONS, '   ')).toHaveLength(SUGGESTIONS.length);
  });
  it('matches the title, case-insensitively', () => {
    expect(filterSuggestions(SUGGESTIONS, 'OECD').map((s) => s.id)).toContain('oecd');
  });
  it('matches a keyword that is not in the title', () => {
    expect(filterSuggestions(SUGGESTIONS, 'calendar').map((s) => s.id)).toEqual(['earnings-when']);
  });
  it('needs every word to match', () => {
    expect(filterSuggestions(SUGGESTIONS, 'earnings dates').map((s) => s.id)).toEqual(['earnings-when']);
    expect(filterSuggestions(SUGGESTIONS, 'earnings oecd')).toEqual([]);
  });
  it('returns nothing for free text that matches no suggestion', () => {
    expect(filterSuggestions(SUGGESTIONS, 'zzzz')).toEqual([]);
  });
});

describe('wrapIndex', () => {
  it('moves down and wraps to the first', () => {
    expect(wrapIndex(0, 1, 3)).toBe(1);
    expect(wrapIndex(2, 1, 3)).toBe(0);
  });
  it('moves up and wraps to the last', () => {
    expect(wrapIndex(2, -1, 3)).toBe(1);
    expect(wrapIndex(0, -1, 3)).toBe(2);
  });
  it('starts from nothing highlighted: down is the first, up is the last', () => {
    expect(wrapIndex(-1, 1, 4)).toBe(0);
    expect(wrapIndex(-1, -1, 4)).toBe(3);
  });
  it('has no index in an empty list', () => {
    expect(wrapIndex(-1, 1, 0)).toBe(-1);
  });
});
