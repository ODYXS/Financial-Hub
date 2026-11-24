// Company names for the tickers on screen, from /api/names. One store for the whole page: a name is asked once per session, components
// that need the same ticker share the answer, and nothing waits for it (no name yet = the ticker is shown alone).
import { useEffect, useSyncExternalStore } from 'react';
import type { NamesResponse } from '../../../lib/apiTypes';
import { validateWatchlistTicker } from '../../../lib/portfolio';
import { apiFetch } from './apiFetch';
import { chunk, normaliseSymbols } from './useLiveQuotes';

const CHUNK = 25; // the server's limit per call

const known = new Map<string, string>();
const settled = new Set<string>(); // answered once (with a name or without): not asked again
const asking = new Set<string>();
const listeners = new Set<() => void>();
let snapshot: Record<string, string> = {};

const publish = () => {
  snapshot = Object.fromEntries(known);
  listeners.forEach((l) => l());
};

// symbols still worth asking: valid for the app, not known, not already answered, not in flight
export const missingSymbols = (wanted: string[], have: ReadonlyMap<string, string>, done: ReadonlySet<string>, inFlight: ReadonlySet<string>): string[] =>
  normaliseSymbols(wanted).filter((s) => validateWatchlistTicker(s).ok && !have.has(s) && !done.has(s) && !inFlight.has(s));

// a name the user just picked from the suggestions: lists show it without another request
export const seedName = (symbol: string, name: string): void => {
  const s = symbol.trim().toUpperCase();
  if (!s || !name || known.get(s) === name) return;
  known.set(s, name);
  settled.add(s);
  publish();
};

const ask = (symbols: string[]) => {
  for (const list of chunk(symbols, CHUNK)) {
    list.forEach((s) => asking.add(s));
    apiFetch<NamesResponse>(`/api/names?symbols=${encodeURIComponent(list.join(','))}`).then(
      (res) => {
        const failed = new Set((res.errors ?? []).map((e) => e.symbol.toUpperCase()));
        Object.entries(res.names ?? {}).forEach(([s, n]) => typeof n === 'string' && n && known.set(s.toUpperCase(), n));
        list.filter((s) => !failed.has(s)).forEach((s) => settled.add(s));
        list.forEach((s) => asking.delete(s));
        publish();
      },
      () => list.forEach((s) => asking.delete(s)), // a failed call is asked again by the next component that wants these
    );
  }
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

// Every name known so far, by upper-case ticker. Asks for the ones in `symbols` that are missing.
export const useNames = (symbols: string[]): Record<string, string> => {
  const key = normaliseSymbols(symbols).join(',');
  useEffect(() => {
    const todo = missingSymbols(key ? key.split(',') : [], known, settled, asking);
    if (todo.length > 0) ask(todo);
  }, [key]);
  return useSyncExternalStore(subscribe, () => snapshot);
};
