// Pure helpers for Ask AI on the newsletter page: question cleaning, the POST body (with digest headlines as context), the fixed error
// messages, the response check, answer paragraphs and the three answer cards. No DOM and no network here; useAsk.ts does the fetch.
import type { AskProvider, AskResponse } from '../../lib/apiTypes';

// Same limits as functions/_lib/ask.ts: the server refuses anything outside them.
export const QUESTION_MIN = 3;
export const QUESTION_MAX = 500;
export const CONTEXT_MAX = 8;
const TITLE_MAX = 200;
const SOURCE_MAX = 60;
const BODY_MAX_BYTES = 4096;
export const ASK_SLOTS = 3; // the answer row is laid out for three cards

export const PROVIDER_LABEL: Record<AskProvider, string> = { gemini: 'Google Gemini', groq: 'Groq' };

const cleanLine = (s: string): string => s.replace(/[\p{Cc}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim();

// Cleaned question, or null when it is too short or too long to send.
export const cleanQuestion = (raw: string): string | null => {
  const q = cleanLine(raw);
  return q.length >= QUESTION_MIN && q.length <= QUESTION_MAX ? q : null;
};

// JSON body for POST /api/ask. Headlines are cut to the server's limits, and dropped from the end until the body fits in 4 KB.
export const askBody = (question: string, headlines: readonly { title: string; source?: string }[]): string => {
  let context = headlines.slice(0, CONTEXT_MAX).flatMap((h) => {
    const title = cleanLine(h.title).slice(0, TITLE_MAX);
    const source = cleanLine(h.source ?? '').slice(0, SOURCE_MAX);
    return title ? [source ? { title, source } : { title }] : [];
  });
  for (;;) {
    const body = JSON.stringify(context.length ? { question, context } : { question });
    if (context.length === 0 || new TextEncoder().encode(body).length <= BODY_MAX_BYTES) return body;
    context = context.slice(0, -1);
  }
};

// Fixed, friendly text per HTTP status. The server's own message is never shown.
export const askErrorMessage = (status: number): string =>
  status === 429
    ? 'Slow down a little, try again in a minute.'
    : status === 503
      ? 'AI answers are not set up yet.'
      : status === 502
        ? 'The AI is busy. Try again in a moment.'
        : 'The AI is unavailable right now.';

export const parseAskResponse = (raw: unknown): AskResponse | null => {
  const r = raw as Partial<AskResponse> | null;
  if (typeof r?.answer !== 'string' || !r.answer.trim() || typeof r.disclaimer !== 'string') return null;
  if (r.provider !== 'gemini' && r.provider !== 'groq') return null;
  return { answer: r.answer, provider: r.provider, disclaimer: r.disclaimer };
};

// Plain-text answer -> paragraphs, one per line, blank lines dropped. Rendered as text nodes, never as HTML.
export const paragraphs = (answer: string): string[] => answer.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

export type AskStatus = 'idle' | 'loading' | 'ready' | 'error';
export type AskEntry = {
  id: string;
  title: string; // card heading (the question itself for typed questions)
  question: string; // what is sent
  status: AskStatus;
  answer?: string;
  provider?: AskProvider;
  disclaimer?: string;
  error?: string;
};

// Starter topics: questions only, answered by the AI when a card is opened.
export const STARTERS: readonly AskEntry[] = [
  { id: 'mood', title: 'Market mood this week', question: 'In plain words, what is the overall market mood in these recent headlines?', status: 'idle' },
  { id: 'oecd', title: 'What the OECD does', question: 'What does the OECD do, and why do its economic reports matter to markets?', status: 'idle' },
  { id: 'earnings', title: 'Earnings, explained', question: 'What are company earnings, and why can an earnings report move a share price?', status: 'idle' },
];

export const describeEntry = (e: AskEntry): string =>
  e.status === 'loading' ? 'Thinking' : e.status === 'ready' && e.provider ? `Answered by ${PROVIDER_LABEL[e.provider]}` : e.status === 'error' ? 'No answer yet' : 'Open for an AI answer';

// Card for a question: the existing one when the same question is already listed (case-insensitive), else a new card in front,
// keeping at most ASK_SLOTS cards.
export const placeQuestion = (entries: readonly AskEntry[], question: string, newId: string): { entries: AskEntry[]; id: string } => {
  const same = entries.find((e) => e.question.toLowerCase() === question.toLowerCase());
  if (same) return { entries: [...entries], id: same.id };
  return { entries: [{ id: newId, title: question, question, status: 'idle' } as AskEntry, ...entries].slice(0, ASK_SLOTS), id: newId };
};
