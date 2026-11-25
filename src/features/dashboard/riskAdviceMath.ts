// Pure helpers for the daily AI risk check in the Risk card: the privacy-limited payload, the Paris day, the button's disabled reason, the
// fixed messages and the response check. No DOM and no network here; data/useRiskAdvice.ts does the requests.
// Privacy: only derived figures leave the browser (score, level, the factors' words, tickers with whole-percent weights, at most 8, and the
// note). Never a quantity, a price, an amount, a buy date, an account detail or an email.
import type { AskProvider, HistoryRange } from '../../lib/apiTypes';
import type { PortfolioRow } from '../../lib/portfolio';
import { pricedHoldings } from './holdingsMath';
import type { FactorId, PortfolioRiskResult, RiskStatus } from './riskMath';

// Same limits as functions/_lib/riskAdvice.ts: the server refuses anything outside them.
export const NOTE_MAX = 300;
export const HOLDINGS_MAX = 8;
const VALUE_MAX = 80;
const RULE_MAX = 300;
// The calendar day that counts as "today". Change it here and in functions/_lib/riskAdvice.ts.
export const DAY_ZONE = 'Europe/Paris';
export const ADVICE_DISCLAIMER = 'AI-generated. Informational only. Not financial advice.';
export const ADVICE_NOTICE = 'Sends your risk figures (holding weights, no amounts or account details) and your note to Google Gemini or Groq. One check per day.';

export type AdviceInput = {
  range: HistoryRange;
  score: number;
  level: 'low' | 'moderate' | 'elevated' | 'high';
  factors: { id: FactorId; value: string; status: RiskStatus; rule: string }[];
  holdings: { ticker: string; weight: number }[];
};
export type AdviceResponse = { answer: string; provider: AskProvider; runOn: string };
export type SavedAdvice = { answer: string; provider: string; createdAt: string };

const cleanLine = (s: string): string => s.replace(/[\p{Cc}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim();

// YYYY-MM-DD of the calendar day in DAY_ZONE (summer time included, so never a fixed offset).
export const dayIn = (date: Date, zone = DAY_ZONE): string => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
};

// The figures the AI may see, derived from the card's own risk result. Null while there is nothing to explain.
export const adviceInput = (risk: PortfolioRiskResult, rows: PortfolioRow[], range: HistoryRange): AdviceInput | null => {
  if (risk.level === 'unknown' || risk.score === null || risk.factors.length === 0) return null;
  const held = pricedHoldings(rows);
  const total = held.reduce((s, h) => s + h.value, 0);
  if (!(total > 0)) return null;
  return {
    range,
    score: Math.round(risk.score),
    level: risk.level,
    factors: risk.factors.map((f) => ({ id: f.id, value: cleanLine(f.value).slice(0, VALUE_MAX), status: f.status, rule: cleanLine(f.rule).slice(0, RULE_MAX) })),
    holdings: held.slice(0, HOLDINGS_MAX).map((h) => ({ ticker: h.ticker.toUpperCase(), weight: Math.min(100, Math.max(0, Math.round((h.value / total) * 100))) })),
  };
};

// The cleaned note (control characters out, at most NOTE_MAX); the JSON body for POST /api/risk-advice.
export const cleanNote = (raw: string): string => cleanLine(raw).slice(0, NOTE_MAX);
export const adviceBody = (input: AdviceInput, note: string): string => {
  const n = cleanNote(note);
  return JSON.stringify(n ? { ...input, note: n } : input);
};

// Why the button is off, or null when it can be pressed.
export const adviceBlockedReason = (loading: boolean, rowCount: number, input: AdviceInput | null): string | null =>
  loading
    ? 'Available once the risk check has loaded.'
    : rowCount === 0
      ? 'Add a position first: the AI reads your risk check.'
      : input === null
        ? 'Needs a risk score first: none of your positions has a live price yet.'
        : null;

// Fixed, friendly text per HTTP status (0 = no answer at all). The server's own message is never shown.
export const adviceErrorMessage = (status: number): string =>
  status === 401
    ? 'Sign in again to use the daily check.'
    : status === 429
      ? 'Too many tries. Wait a minute and try again.'
      : status === 502
        ? 'The AI is busy. Try again in a moment. Your daily check was not used.'
        : status === 503
          ? 'The daily AI check is not available yet. Try again later.'
          : 'The daily check could not run. Check your connection and try again.';

export const USED_MESSAGE = 'You already used today\'s check. Come back tomorrow.';

export const parseAdviceResponse = (raw: unknown): AdviceResponse | null => {
  const r = raw as Partial<AdviceResponse> | null;
  if (typeof r?.answer !== 'string' || !r.answer.trim() || typeof r.runOn !== 'string') return null;
  if (r.provider !== 'gemini' && r.provider !== 'groq') return null;
  return { answer: r.answer, provider: r.provider, runOn: r.runOn };
};

// A 429 with used: true is "already used today"; any other 429 is the rate limit.
export const isUsedBody = (raw: unknown): boolean => (raw as { used?: unknown } | null)?.used === true;

// "14:05" in the reader's own clock, for "Made today at 14:05".
export const clockOf = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
};
