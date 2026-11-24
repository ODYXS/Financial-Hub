// Facts the Legal page prints. Bump LAST_UPDATED (ISO date) whenever the notice or a data source changes.
export const LAST_UPDATED = '2026-11-24';

export type DataSource = { name: string; use: string; status: string };

// Every upstream source, what it feeds, and an honest status. Keep in step with functions/_lib/providers.
export const SOURCES: DataSource[] = [
  { name: 'Finnhub', use: 'US quotes, company news, the earnings calendar and basic financials.', status: 'Needs the operator’s API key, so it may be switched off.' },
  { name: 'Stooq', use: 'European quotes, used only as a last-resort fallback.', status: 'Currently unreliable.' },
  { name: 'Twelve Data', use: 'European quotes.', status: 'Optional: used only when the operator has set a key.' },
  { name: 'Yahoo Finance', use: 'A fallback for prices, and the source of price history.', status: 'An unofficial endpoint. It may change or stop without notice.' },
  { name: 'Frankfurter', use: 'Currency conversion, using the European Central Bank reference exchange rates.', status: 'Reference rates, not tradable prices.' },
  { name: 'Grok News Advisor', use: 'AI-generated news summaries, when it is connected.', status: 'AI summaries can be wrong.' },
  { name: 'Google Gemini API', use: 'Ask AI answers on the newsletter page. Your question and up to eight digest headlines are sent to it to write the answer.', status: 'Tried first, when the operator has set a key. AI answers can be wrong.' },
  { name: 'Groq', use: 'Ask AI answers when Gemini is unavailable. It receives the same question and headlines.', status: 'A fallback, used only when the operator has set a key. AI answers can be wrong.' },
  { name: 'IMF and OECD public RSS feeds', use: 'Headlines and publisher summaries in the newsletter.', status: 'Currently the OECD Economics Department blog Ecoscope. The IMF is added when a feed is available.' },
];

export type StorageItem = { name: string; why: string; group: 'necessary' | 'preferences' };

// Everything the app keeps in the browser, as printed in "Cookies and local storage". Keep in step with features/cookies/consentStore.ts and the sign-in code.
export const STORAGE_ITEMS: StorageItem[] = [
  { name: 'fh-consent', group: 'necessary', why: 'your answer to the cookie banner, so you are not asked again' },
  { name: 'site-mood', group: 'necessary', why: 'your Night or Day choice' },
  { name: 'Supabase sign-in session', group: 'necessary', why: 'only when you are signed in, so you stay signed in' },
  { name: 'fh-currency', group: 'preferences', why: 'your display currency, so this browser remembers it. Without your consent it is not saved, and declining removes it' },
];

export const formatDate = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
