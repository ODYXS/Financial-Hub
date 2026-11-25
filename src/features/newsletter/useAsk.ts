// Ask AI state for the newsletter: three answer cards (one open at a time) and one request in flight. A new request aborts the previous
// one, whose card goes back to idle, and a late answer from an older request is ignored. Aborted on unmount. Nothing is stored.
import { useEffect, useRef, useState } from 'react';
import { askBody, askErrorMessage, cleanQuestion, parseAskResponse, placeQuestion, STARTERS } from './askAi';
import type { AskEntry } from './askAi';

const TIMEOUT_MS = 25000; // the server's worst case is about 18.5 s (snapshot, Gemini, Groq), so this only catches a dead connection

type Headline = { title: string; source?: string };

export const useAsk = (headlines: readonly Headline[]) => {
  const [entries, setEntries] = useState<AskEntry[]>(() => [...STARTERS]);
  const [openId, setOpenId] = useState<string | null>(null);
  const inflight = useRef<AbortController | null>(null);
  const seq = useRef(0);
  const context = useRef(headlines);
  context.current = headlines;

  useEffect(() => () => inflight.current?.abort(), []);

  const patch = (id: string, next: Partial<AskEntry>) => setEntries((list) => list.map((e) => (e.id === id ? { ...e, ...next } : e)));

  const run = (id: string, question: string) => {
    inflight.current?.abort();
    const ctrl = new AbortController();
    inflight.current = ctrl;
    const fresh = { status: 'loading' as const, answer: undefined, provider: undefined, disclaimer: undefined, error: undefined };
    setEntries((list) => list.map((e) => (e.id === id ? { ...e, ...fresh } : e.status === 'loading' ? { ...e, status: 'idle' } : e)));
    setOpenId(id);
    const settle = (next: Partial<AskEntry>) => {
      if (inflight.current !== ctrl) return; // a newer request owns the state now
      inflight.current = null;
      patch(id, next);
    };
    fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: askBody(question, context.current),
      signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(TIMEOUT_MS)]),
    })
      .then(async (res) => {
        const ok = res.ok ? parseAskResponse(await res.json().catch(() => null)) : null;
        settle(ok ? { status: 'ready', ...ok } : { status: 'error', error: askErrorMessage(res.ok ? 0 : res.status) });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) settle({ status: 'error', error: askErrorMessage(0) });
      });
  };

  // Returns false when the question is too short or too long to send.
  const ask = (raw: string): boolean => {
    const question = cleanQuestion(raw);
    if (!question) return false;
    seq.current += 1;
    const placed = placeQuestion(entries, question, `q${seq.current}`);
    const card = placed.entries.find((e) => e.id === placed.id);
    setEntries(placed.entries);
    if (card?.status === 'ready' || card?.status === 'loading') setOpenId(placed.id);
    else run(placed.id, question);
    return true;
  };

  // Opening a card that has no answer yet asks its question; an error card keeps its message until Try again.
  const toggle = (id: string, open: boolean) => {
    if (!open) return setOpenId((cur) => (cur === id ? null : cur));
    const card = entries.find((e) => e.id === id);
    if (card?.status === 'idle') run(id, card.question);
    else setOpenId(id);
  };

  const retry = (id: string) => {
    const card = entries.find((e) => e.id === id);
    if (card) run(id, card.question);
  };

  return { entries, openId, ask, toggle, retry };
};
