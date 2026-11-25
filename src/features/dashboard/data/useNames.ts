// Company names and sectors for the tickers on screen, from /api/names. One store for the whole page: an answer is asked once per session,
// components that need the same ticker share it, and nothing waits for it (no name yet = the ticker is shown alone).
import { useEffect, useSyncExternalStore } from 'react';
import type { NamesResponse } from '../../../lib/apiTypes';
import { validateWatchlistTicker } from '../../../lib/portfolio';
import { apiFetch } from './apiFetch';
import { chunk, normaliseSymbols } from './useLiveQuotes';

const CHUNK = 25; // the server's limit per call

const known = new Map<string, string>();
const sectorsKnown = new Map<string, string>();
const settled = new Set<string>(); // answered once by the server (with a name or without): not asked again
const asking = new Set<string>();
const listeners = new Set<() => void>();
const NONE: ReadonlyMap<string, string> = new Map();

// `pending` = tickers whose answer is on its way, so a view can show a placeholder instead of nothing
export type CompanyInfo = { names: Record<string, string>; sectors: Record<string, string>; pending: ReadonlySet<string> };
let snapshot: CompanyInfo = { names: {}, sectors: {}, pending: new Set() };

const publish = () => {
  snapshot = { names: Object.fromEntries(known), sectors: Object.fromEntries(sectorsKnown), pending: new Set(asking) };
  listeners.forEach((l) => l());
};

// symbols still worth asking: valid for the app, not known, not already answered, not in flight
export const missingSymbols = (wanted: string[], have: ReadonlyMap<string, string>, done: ReadonlySet<string>, inFlight: ReadonlySet<string>): string[] =>
  normaliseSymbols(wanted).filter((s) => validateWatchlistTicker(s).ok && !have.has(s) && !done.has(s) && !inFlight.has(s));

const text = (m: unknown, s: string): string | undefined => {
  const v = (m as Record<string, unknown> | null | undefined)?.[s];
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
};

// What a server answer says about the symbols that were asked: names and sectors by upper-case ticker (malformed values and symbols nobody
// asked about are dropped) and the ones whose lookup failed (those stay unanswered so a later screen can ask again).
export const readAnswer = (res: Partial<NamesResponse> | null | undefined, asked: string[]) => {
  const names: Record<string, string> = {};
  const sectors: Record<string, string> = {};
  const failed = new Set((Array.isArray(res?.errors) ? res.errors : []).map((e) => String(e?.symbol).toUpperCase()));
  for (const s of asked) {
    const name = text(res?.names, s);
    const sector = text(res?.sectors, s);
    if (name) names[s] = name;
    if (sector) sectors[s] = sector;
  }
  return { names, sectors, failed };
};

// a name the user just picked from the suggestions: lists show it without another request. Not "answered": a screen that also wants the
// sector still asks the server once.
export const seedName = (symbol: string, name: string): void => {
  const s = symbol.trim().toUpperCase();
  if (!s || !name || known.get(s) === name) return;
  known.set(s, name);
  publish();
};

const ask = (symbols: string[]) => {
  for (const list of chunk(symbols, CHUNK)) {
    list.forEach((s) => asking.add(s));
    publish(); // `pending` changed: views can show their placeholder
    apiFetch<NamesResponse>(`/api/names?symbols=${encodeURIComponent(list.join(','))}`).then(
      (res) => {
        const { names, sectors, failed } = readAnswer(res, list);
        Object.entries(names).forEach(([s, n]) => known.set(s, n));
        Object.entries(sectors).forEach(([s, n]) => sectorsKnown.set(s, n));
        list.filter((s) => !failed.has(s)).forEach((s) => settled.add(s));
        list.forEach((s) => asking.delete(s));
        publish();
      },
      () => {
        list.forEach((s) => asking.delete(s)); // a failed call is asked again by the next component that wants these
        publish();
      },
    );
  }
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

// asks for the symbols in `symbols` that are missing; `have` is what already counts as an answer
const useAsking = (symbols: string[], have: ReadonlyMap<string, string>) => {
  const key = normaliseSymbols(symbols).join(',');
  useEffect(() => {
    const todo = missingSymbols(key ? key.split(',') : [], have, settled, asking);
    if (todo.length > 0) ask(todo);
  }, [key, have]);
};

// Every name known so far, by upper-case ticker. Asks for the ones in `symbols` that are missing.
export const useNames = (symbols: string[]): Record<string, string> => {
  useAsking(symbols, known);
  return useSyncExternalStore(subscribe, () => snapshot).names;
};

// Names and sectors together (the Earnings tab). A name seeded from the suggestions does not count as answered: the sector is still asked.
export const useCompanyInfo = (symbols: string[]): CompanyInfo => {
  useAsking(symbols, NONE);
  return useSyncExternalStore(subscribe, () => snapshot);
};
