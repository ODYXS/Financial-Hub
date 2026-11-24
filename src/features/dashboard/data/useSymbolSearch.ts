// Ticker suggestions from /api/search while the user types. Waits 250 ms after the last keystroke, asks for 2 or more characters only,
// cancels the request of an older query, never shows an answer for a query that is no longer the one typed, and remembers answers
// (a small memory cache shared by every field). The rules are pure functions so tests can reach them without a browser.
import { useEffect, useState } from 'react';
import type { SearchResponse, SearchResult } from '../../../lib/apiTypes';
import { apiFetch } from './apiFetch';

export const SEARCH_DEBOUNCE_MS = 250;
export const SEARCH_MIN = 2;
export const SEARCH_MAX = 40; // the server's limit
const TIMEOUT_MS = 6000;
const REMEMBER_MAX = 50;

// trimmed, control characters dropped (the server does the same)
export const normaliseQuery = (raw: string): string => raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim();

export const isSearchable = (q: string): boolean => q.length >= SEARCH_MIN && q.length <= SEARCH_MAX;

export const searchPath = (q: string): string => `/api/search?q=${encodeURIComponent(q)}`;

// Map insertion order = age: when full, the oldest entry goes.
export const remember = <T,>(cache: Map<string, T>, key: string, value: T, max = REMEMBER_MAX): void => {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > max) cache.delete(cache.keys().next().value as string);
};

export type SearchStatus = 'idle' | 'loading' | 'ready' | 'error';
export type SearchState = { key: string; status: SearchStatus; results: SearchResult[] };
const START: SearchState = { key: '', status: 'idle', results: [] };

// What to show for the query now: nothing when it is too short, "loading" while the state belongs to an older query (a stale answer is ignored).
export const viewOf = (state: SearchState, q: string, searchable: boolean): { status: SearchStatus; results: SearchResult[] } => {
  if (!searchable) return { status: 'idle', results: [] };
  return state.key === q.toLowerCase() ? state : { status: 'loading', results: [] };
};

const answers = new Map<string, SearchResult[]>();

// enabled=false (the list is closed) stops new requests and keeps what was found
export const useSymbolSearch = (query: string, enabled: boolean) => {
  const q = normaliseQuery(query);
  const key = q.toLowerCase();
  const searchable = isSearchable(q);
  const [state, setState] = useState<SearchState>(START);

  useEffect(() => {
    if (!enabled || !searchable) return;
    const hit = answers.get(key);
    if (hit) return setState({ key, status: 'ready', results: hit });
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      apiFetch<SearchResponse>(searchPath(q), { signal: ctrl.signal, timeoutMs: TIMEOUT_MS }).then(
        (res) => {
          const results = Array.isArray(res.results) ? res.results : [];
          remember(answers, key, results);
          setState({ key, status: 'ready', results });
        },
        () => !ctrl.signal.aborted && setState({ key, status: 'error', results: [] }),
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [q, key, enabled, searchable]);

  return viewOf(state, q, searchable);
};
