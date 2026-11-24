// Proves the consent store's pure logic: a stored value is accepted only in the exact shape we write, optional storage needs a recorded yes,
// and declining removes the saved currency.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Consent } from '../src/features/cookies/consentStore';
import { canStorePreferences, CONSENT_KEY, CURRENCY_KEY, getConsent, parseConsent, saveConsent } from '../src/features/cookies/consentStore';

const good: Consent = { v: 1, preferences: true, at: '2026-11-24T10:00:00.000Z' };

describe('parseConsent', () => {
  it('accepts the exact stored shape', () => {
    expect(parseConsent(JSON.stringify(good))).toEqual(good);
    expect(parseConsent(JSON.stringify({ ...good, preferences: false }))?.preferences).toBe(false);
  });
  it('treats missing, broken or wrong-shaped values as undecided', () => {
    for (const raw of [null, '', 'nope', '[]', 'null', '"x"', JSON.stringify({ ...good, v: 2 }), JSON.stringify({ ...good, preferences: 'yes' }), JSON.stringify({ ...good, at: 'later' }), JSON.stringify({ v: 1 })]) {
      expect(parseConsent(raw)).toBeNull();
    }
  });
});

describe('canStorePreferences', () => {
  it('is true only for a recorded yes', () => {
    expect(canStorePreferences(null)).toBe(false);
    expect(canStorePreferences({ ...good, preferences: false })).toBe(false);
    expect(canStorePreferences(good)).toBe(true);
  });
});

describe('saveConsent', () => {
  afterEach(() => vi.unstubAllGlobals());
  const stub = () => {
    const data = new Map<string, string>([[CURRENCY_KEY, 'EUR']]);
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) });
    return data;
  };
  it('declining stores the choice and removes the saved currency', () => {
    const data = stub();
    saveConsent(false);
    expect(parseConsent(data.get(CONSENT_KEY) ?? null)?.preferences).toBe(false);
    expect(data.has(CURRENCY_KEY)).toBe(false);
    expect(canStorePreferences(getConsent())).toBe(false);
  });
  it('accepting keeps the saved currency', () => {
    const data = stub();
    saveConsent(true);
    expect(data.get(CURRENCY_KEY)).toBe('EUR');
    expect(canStorePreferences(getConsent())).toBe(true);
  });
});
