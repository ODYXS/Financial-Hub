// Facts the Legal page prints. Bump LAST_UPDATED (ISO date) whenever the notice or a data source changes.
export const LAST_UPDATED = '2026-11-25';

export type DataSource = { name: string; use: string; status: string };

// Every upstream source, what it feeds, and an honest status. Keep in step with functions/_lib/providers.
export const SOURCES: DataSource[] = [
  { name: 'Finnhub', use: 'US quotes, company news, the earnings calendar and basic financials.', status: 'Needs the operator’s API key, so it may be switched off.' },
  { name: 'Stooq', use: 'European quotes, used only as a last-resort fallback.', status: 'Currently unreliable.' },
  { name: 'Twelve Data', use: 'European quotes.', status: 'Optional: used only when the operator has set a key.' },
  { name: 'Yahoo Finance', use: 'A fallback for prices, and the source of price history.', status: 'An unofficial endpoint. It may change or stop without notice.' },
  { name: 'Frankfurter', use: 'Currency conversion, using the European Central Bank reference exchange rates.', status: 'Reference rates, not tradable prices.' },
  { name: 'Grok News Advisor', use: 'AI-generated news summaries, when it is connected.', status: 'AI summaries can be wrong.' },
  { name: 'Grok (xAI)', use: 'The Grok section of the newsletter: owner-published summaries written with Grok, an AI, and posted by the site owner.', status: 'May contain errors. Not checked by anyone before it is posted.' },
  { name: 'Google Gemini API', use: 'Ask AI answers on the newsletter page. Your question and up to eight digest headlines are sent to it to write the answer.', status: 'Tried first, when the operator has set a key. AI answers can be wrong.' },
  { name: 'Groq', use: 'Ask AI answers when Gemini is unavailable. It receives the same question and headlines.', status: 'A fallback, used only when the operator has set a key. AI answers can be wrong.' },
  { name: 'Google Gemini API and Groq (daily AI risk check)', use: 'The daily AI check in the dashboard Risk check. Only when you press “Get today’s AI check”, your risk figures (score, level, the six factors, and up to eight tickers with their weight in percent; no amounts, quantities, prices, dates or account details) and your optional note are sent to Gemini, or to Groq if Gemini fails. The answer is stored in your account for that day.', status: 'Used only when you press the button and the operator has set the keys. One check per account per day. AI answers can be wrong.' },
  { name: 'Federal Reserve', use: 'Newsletter headlines, short summaries and links: the press releases from its public RSS feed.', status: 'A free feed. The text belongs to the publisher and each card links back to it.' },
  { name: 'European Central Bank (ECB)', use: 'Newsletter headlines, short summaries and links: the press releases, speeches and interviews from its public RSS feed.', status: 'A free feed. The text belongs to the publisher and each card links back to it.' },
  { name: 'Bank of England', use: 'Newsletter headlines, short summaries and links: the news from its public RSS feed.', status: 'A free feed. The text belongs to the publisher and each card links back to it.' },
  { name: 'Bank for International Settlements (BIS)', use: 'Newsletter headlines, short summaries and links: the media releases from its public RSS feed.', status: 'A free feed. The text belongs to the publisher and each card links back to it.' },
  { name: 'US Securities and Exchange Commission (SEC)', use: 'Newsletter headlines, short summaries and links: the press releases from its public RSS feed.', status: 'A free feed. The text belongs to the publisher and each card links back to it.' },
  { name: 'OECD', use: 'Newsletter headlines, short summaries and links from the OECD Economics Department blog Ecoscope, through its public RSS feed.', status: 'A free feed. The text belongs to the publisher and each card links back to it.' },
  { name: 'IMF', use: 'Newsletter headlines from its public RSS feed, when one is set.', status: 'Not connected: the IMF site offers no feed that works for servers.' },
  { name: 'BBC News (Business)', use: 'Newsletter headlines, short summaries and links from the BBC Business RSS feed.', status: 'A free feed. The text belongs to the BBC and each card links back to it.' },
  { name: 'CNBC (Finance)', use: 'Newsletter headlines, short summaries and links from the CNBC Finance RSS feed.', status: 'A free feed. The text belongs to CNBC and each card links back to it.' },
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
