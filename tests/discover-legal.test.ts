// Proves the editable identity data is well formed (https LinkedIn, mailto email), the Legal page lists every upstream data source
// (the Ask AI and daily AI check processors included), and its storage list matches the keys the app really uses.
import { describe, expect, it } from 'vitest';
import { contactEmail, PROFILE } from '../src/features/discover/profile';
import { CONSENT_KEY, CURRENCY_KEY } from '../src/features/cookies/consentStore';
import { formatDate, LAST_UPDATED, SOURCES, STORAGE_ITEMS } from '../src/features/legal/legalContent';

describe('profile links', () => {
  it('uses https for LinkedIn and mailto for email', () => {
    for (const link of PROFILE.links) {
      if (link.kind === 'linkedin') expect(new URL(link.href).protocol).toBe('https:');
      else expect(link.href).toMatch(/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/);
      expect(link.label).not.toBe('');
    }
    expect(PROFILE.links.map((l) => l.kind)).toEqual(['linkedin', 'email']);
    expect(contactEmail()).toBe('zadigcolin76@gmail.com');
  });
});

describe('legal sources', () => {
  it('names every upstream source with a use and a status', () => {
    const names = SOURCES.map((s) => s.name).join('|');
    for (const name of ['Finnhub', 'Stooq', 'Twelve Data', 'Yahoo Finance', 'Frankfurter', 'Grok News Advisor', 'Grok (xAI)', 'IMF', 'OECD', 'Federal Reserve', 'European Central Bank', 'Bank of England', 'Bank for International Settlements', 'Securities and Exchange Commission', 'BBC', 'CNBC', 'Google Gemini', 'Groq']) expect(names).toContain(name);
    for (const s of SOURCES) expect(s.use && s.status).toBeTruthy();
    expect(new Set(SOURCES.map((s) => s.name)).size).toBe(SOURCES.length); // names are the list keys
  });

  it('says what the daily AI risk check sends, that it is stored, and what it never sends', () => {
    const daily = SOURCES.find((s) => /daily AI risk check/.test(s.name));
    expect(daily?.name).toMatch(/Gemini/);
    expect(daily?.name).toMatch(/Groq/);
    for (const part of ['press', 'note', 'percent', 'no amounts', 'account details', 'stored in your account']) expect(daily?.use).toContain(part);
  });

  it('formats the last-updated date without a time zone shift', () => {
    expect(formatDate(LAST_UPDATED)).toMatch(/^\d{1,2} \w+ \d{4}$/);
    expect(formatDate('2026-11-24')).toBe('24 November 2026');
  });
});

describe('legal storage list', () => {
  it('lists the consent and currency keys the code uses, the currency only as optional', () => {
    const byName = Object.fromEntries(STORAGE_ITEMS.map((i) => [i.name, i.group]));
    expect(byName[CONSENT_KEY]).toBe('necessary');
    expect(byName[CURRENCY_KEY]).toBe('preferences');
    expect(byName['site-mood']).toBe('necessary');
    expect(STORAGE_ITEMS.every((i) => i.why)).toBe(true);
  });
});
