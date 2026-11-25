// POST /api/ask { question, context? } -> { answer, provider, disclaimer }. Same-origin only, strict per-IP limit, nothing cached or stored.
// Every error carries a fixed message: never a key, an upstream body or an upstream URL.
import { aiProvidersFor, buildUserMessage, DISCLAIMER, MAX_BODY_BYTES, parseAskBody, runAiChain, SYSTEM } from '../_lib/ask';
import { errorJson, json, readCapped } from '../_lib/http';
import { getMarketSnapshot } from '../_lib/marketSnapshot';
import { askRateLimited } from '../_lib/ratelimit';
import type { Env } from '../_lib/types';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  // Best-effort anti-abuse: browsers always send Origin on a POST, so a foreign page cannot use this endpoint from a visitor's browser.
  const origin = request.headers.get('Origin');
  if (origin !== null && origin !== new URL(request.url).origin) return errorJson(403, 'Forbidden.');
  const limited = askRateLimited(request);
  if (limited) return limited;
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get('Content-Type') ?? '')) return errorJson(400, 'Send the question as JSON.');
  let text: string | null;
  try {
    text = await readCapped(request, MAX_BODY_BYTES);
  } catch {
    return errorJson(400, 'Invalid request.');
  }
  if (text === null) return errorJson(400, 'Request too large.');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return errorJson(400, 'Invalid request.');
  }
  const ask = parseAskBody(raw);
  if (!ask) return errorJson(400, 'Invalid request. The question must be 3 to 500 characters.');
  const providers = aiProvidersFor(env);
  if (!providers.some((p) => p.configured)) return errorJson(503, 'AI answers are not set up yet.');
  const trace: string[] = [];
  // Index numbers for "today" questions: cached 60 s, 2.5 s at most, null on any failure (the answer then rests on the headlines alone).
  const snapshot = await getMarketSnapshot(env);
  const result = await runAiChain(providers, SYSTEM, buildUserMessage(ask, snapshot), undefined, trace);
  // `tried` holds only fixed codes per provider ("gemini: HTTP 429"), enough to tell a bad key from a busy provider
  if (!result) return json({ error: 'The AI is unavailable right now. Try again in a minute.', tried: trace }, 0, 502);
  return json({ ...result, disclaimer: DISCLAIMER }, 0);
};
