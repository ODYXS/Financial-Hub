// Cookie consent store: the stored choice (localStorage 'fh-consent'), whether the preferences panel is open, and the gating rule for optional
// storage. Read synchronously at import so a visitor who already chose sees no flash. Every storage access is wrapped: blocked storage just means "undecided".
import { useSyncExternalStore } from 'react';

export const CONSENT_KEY = 'fh-consent';
export const CURRENCY_KEY = 'fh-currency'; // the one "preferences" item the app stores; removed when consent is declined or revoked

export type Consent = { v: 1; preferences: boolean; at: string };
type State = { consent: Consent | null; panel: boolean; opener: HTMLElement | null };

// A stored value is trusted only when it has the exact shape we wrote; anything else counts as undecided.
export const parseConsent = (raw: string | null): Consent | null => {
  if (!raw) return null;
  try {
    const o: unknown = JSON.parse(raw);
    if (typeof o !== 'object' || o === null) return null;
    const { v, preferences, at } = o as Record<string, unknown>;
    if (v !== 1 || typeof preferences !== 'boolean' || typeof at !== 'string' || !Number.isFinite(Date.parse(at))) return null;
    return { v, preferences, at };
  } catch {
    return null;
  }
};

// Optional storage needs a recorded yes. Undecided means no.
export const canStorePreferences = (c: Consent | null): boolean => c?.preferences === true;

const readStored = (): Consent | null => {
  try {
    return parseConsent(localStorage.getItem(CONSENT_KEY));
  } catch {
    return null;
  }
};

let state: State = { consent: readStored(), panel: false, opener: null };
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const getConsent = (): Consent | null => state.consent;
export const useConsent = (): State => useSyncExternalStore(subscribe, () => state);

export const openConsentPreferences = () =>
  set({ ...state, panel: true, opener: document.activeElement instanceof HTMLElement ? document.activeElement : null });
export const closeConsentPreferences = () => set({ ...state, panel: false });

export const saveConsent = (preferences: boolean) => {
  const consent: Consent = { v: 1, preferences, at: new Date().toISOString() };
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify(consent));
    if (!preferences) localStorage.removeItem(CURRENCY_KEY); // declining or revoking also clears what was kept
  } catch {
    // storage blocked: the choice holds for this visit only
  }
  set({ ...state, consent, panel: false });
};
