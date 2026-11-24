// Ticker suggestions on the client, pure parts: query rules (minimum length, debounce delay, stale answers), the small answer cache, the
// combobox key rules, which names are worth asking for, and the preview line with a company name.
import { describe, expect, it } from 'vitest';
import type { SearchResult } from '../src/lib/apiTypes';
import { comboKey } from '../src/features/dashboard/comboKeys';
import type { ComboState } from '../src/features/dashboard/comboKeys';
import { missingSymbols } from '../src/features/dashboard/data/useNames';
import { isSearchable, normaliseQuery, remember, SEARCH_DEBOUNCE_MS, searchPath, viewOf } from '../src/features/dashboard/data/useSymbolSearch';
import type { SearchState } from '../src/features/dashboard/data/useSymbolSearch';
import { previewText } from '../src/features/dashboard/marketCheck';

const nvda: SearchResult = { symbol: 'NVDA', name: 'NVIDIA Corporation', exchange: 'NASDAQ', type: 'Equity', region: 'US' };

describe('query rules', () => {
  it('trims and strips control characters', () => {
    expect(normaliseQuery('  nv\u0000idia\t ')).toBe('nvidia');
  });
  it('searches from 2 characters up to the server limit of 40', () => {
    expect(isSearchable('')).toBe(false);
    expect(isSearchable('n')).toBe(false);
    expect(isSearchable('nv')).toBe(true);
    expect(isSearchable('x'.repeat(40))).toBe(true);
    expect(isSearchable('x'.repeat(41))).toBe(false);
  });
  it('waits about 250 ms after the last keystroke and encodes the query', () => {
    expect(SEARCH_DEBOUNCE_MS).toBe(250);
    expect(searchPath('lvmh moet&x=1')).toBe('/api/search?q=lvmh%20moet%26x%3D1');
  });
});

describe('viewOf (stale answers are ignored)', () => {
  const ready: SearchState = { key: 'nv', status: 'ready', results: [nvda] };
  it('shows the state only for the query it belongs to, case-insensitive', () => {
    expect(viewOf(ready, 'NV', true)).toBe(ready);
    expect(viewOf(ready, 'nvd', true)).toEqual({ status: 'loading', results: [] });
  });
  it('shows nothing when the query is too short, whatever the state says', () => {
    expect(viewOf(ready, 'n', false)).toEqual({ status: 'idle', results: [] });
  });
  it('shows an error only for its own query', () => {
    const err: SearchState = { key: 'nv', status: 'error', results: [] };
    expect(viewOf(err, 'nv', true).status).toBe('error');
    expect(viewOf(err, 'nvi', true).status).toBe('loading');
  });
});

describe('remember', () => {
  it('drops the oldest entry when full and refreshes a repeated key', () => {
    const cache = new Map<string, number>();
    remember(cache, 'a', 1, 2);
    remember(cache, 'b', 2, 2);
    remember(cache, 'a', 3, 2);
    remember(cache, 'c', 4, 2);
    expect([...cache]).toEqual([['a', 3], ['c', 4]]);
  });
});

describe('comboKey', () => {
  const shut: ComboState = { open: false, active: -1 };
  const open = (active = -1): ComboState => ({ open: true, active });

  it('ArrowDown opens the list on the first row, ArrowUp on the last', () => {
    expect(comboKey(shut, 'ArrowDown', 3)).toEqual({ state: open(0), pick: null, consume: true });
    expect(comboKey(shut, 'ArrowUp', 3)).toEqual({ state: open(2), pick: null, consume: true });
  });
  it('arrows move the highlight and wrap', () => {
    expect(comboKey(open(), 'ArrowDown', 3).state.active).toBe(0);
    expect(comboKey(open(0), 'ArrowDown', 3).state.active).toBe(1);
    expect(comboKey(open(2), 'ArrowDown', 3).state.active).toBe(0);
    expect(comboKey(open(), 'ArrowUp', 3).state.active).toBe(2);
    expect(comboKey(open(0), 'ArrowUp', 3).state.active).toBe(2);
    expect(comboKey(open(2), 'ArrowUp', 3).state.active).toBe(1);
  });
  it('with no rows (searching, empty, error) an arrow opens a closed list and leaves an open one alone', () => {
    expect(comboKey(shut, 'ArrowDown', 0)).toEqual({ state: open(-1), pick: null, consume: true });
    expect(comboKey(open(), 'ArrowDown', 0).consume).toBe(false);
  });
  it('Enter picks the highlighted row and closes; with none highlighted it is left to the form', () => {
    expect(comboKey(open(1), 'Enter', 3)).toEqual({ state: shut, pick: 1, consume: true });
    expect(comboKey(open(), 'Enter', 3)).toEqual({ state: open(), pick: null, consume: false });
    expect(comboKey(shut, 'Enter', 3).consume).toBe(false);
    expect(comboKey(open(5), 'Enter', 3).pick).toBeNull(); // a highlight past the end (the list shrank) picks nothing
  });
  it('Escape closes only an open list; a second one is left to the dialog', () => {
    const first = comboKey(open(1), 'Escape', 3);
    expect(first).toEqual({ state: shut, pick: null, consume: true });
    expect(comboKey(first.state, 'Escape', 3).consume).toBe(false);
  });
  it('Tab closes the list and lets focus move on', () => {
    expect(comboKey(open(1), 'Tab', 3)).toEqual({ state: shut, pick: null, consume: false });
    expect(comboKey(shut, 'Tab', 3).consume).toBe(false);
  });
  it('ignores every other key', () => {
    for (const key of ['a', 'Home', 'End', 'Backspace', ' ']) expect(comboKey(open(1), key, 3)).toEqual({ state: open(1), pick: null, consume: false });
  });
});

describe('missingSymbols', () => {
  it('asks only for valid symbols that are not known, answered or in flight', () => {
    const have = new Map([['AAPL', 'Apple Inc.']]);
    const done = new Set(['ZZZZ']);
    const flying = new Set(['MSFT']);
    expect(missingSymbols(['aapl', 'ZZZZ', 'MSFT', 'nvda', 'NVDA', 'MC.PA', 'VOD.L', 'not a ticker', ''], have, done, flying)).toEqual(['NVDA', 'MC.PA']);
  });
});

describe('previewText with a name', () => {
  const found = { kind: 'found', price: 354.07, currency: 'USD' } as const;
  it('leads with the name and a middle dot when known, and is unchanged without it', () => {
    expect(previewText(found, 'NVIDIA Corporation')).toBe('NVIDIA Corporation · Now 354.07 USD');
    expect(previewText(found)).toBe('Now 354.07 USD');
    expect(previewText(found, '')).toBe('Now 354.07 USD');
  });
});
