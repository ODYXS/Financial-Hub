// POST /api/risk-advice, the daily AI risk check: Authorization: Bearer <Supabase JWT>, body { range, score, level, factors, holdings, note? }
// -> { answer, provider, runOn, disclaimer }. One successful check per account per Paris day, recorded in public.risk_ai_runs with the
// caller's own JWT (row level security; the primary key (user_id, run_on) is the real limit). Same-origin only, per-IP and per-user limits.
// Every error carries a fixed message: never a token, a key, an upstream body or an upstream URL.
import { aiProvidersFor, DISCLAIMER, runAiChain } from '../_lib/ask';
import { errorJson, json, readCapped } from '../_lib/http';
import { riskAdviceRateLimited, riskUserRateLimited } from '../_lib/ratelimit';
import { ADVICE_MAX_BODY_BYTES, ADVICE_SYSTEM, bearerToken, buildAdviceMessage, dayIn, parseAdviceBody, recordRun, supabaseConfig, usedOn, verifyUser } from '../_lib/riskAdvice';
import type { Env } from '../_lib/types';

const NOT_SET_UP = 'Daily AI check is not set up yet.';
const SIGN_IN = 'Sign in to use the daily check.';
const USED = { error: 'You already used today\'s check. Come back tomorrow.', used: true };

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const origin = request.headers.get('Origin');
  if (origin !== null && origin !== new URL(request.url).origin) return errorJson(403, 'Forbidden.');
  const limited = riskAdviceRateLimited(request);
  if (limited) return limited;
  const cfg = supabaseConfig(env);
  const providers = aiProvidersFor(env);
  if (!cfg || !providers.some((p) => p.configured)) return errorJson(503, NOT_SET_UP);

  if (!/^application\/json\s*(;|$)/i.test(request.headers.get('Content-Type') ?? '')) return errorJson(400, 'Send the check as JSON.');
  let text: string | null;
  try {
    text = await readCapped(request, ADVICE_MAX_BODY_BYTES);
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
  const body = parseAdviceBody(raw);
  if (!body) return errorJson(400, 'Invalid request. Send the risk check figures and a note of at most 300 characters.');

  const jwt = bearerToken(request);
  const userId = jwt ? await verifyUser(cfg, jwt) : null;
  if (!jwt || !userId) return errorJson(401, SIGN_IN);
  const userLimited = riskUserRateLimited(userId);
  if (userLimited) return userLimited;

  const runOn = dayIn(new Date());
  const used = await usedOn(cfg, jwt, runOn);
  if (used === null) return errorJson(503, 'Daily AI check is not available right now. Try again later.');
  if (used) return json(USED, 0, 429);

  const trace: string[] = [];
  const result = await runAiChain(providers, ADVICE_SYSTEM, buildAdviceMessage(body), undefined, trace);
  // nothing recorded: a failed attempt does not use up the day
  if (!result) return json({ error: 'The AI is unavailable right now. Try again in a minute.', tried: trace }, 0, 502);

  const saved = await recordRun(cfg, jwt, { run_on: runOn, answer: result.answer, provider: result.provider });
  // another request of the same account recorded today first: its answer stands, this one is dropped
  if (saved === 'taken') return json(USED, 0, 429);
  // shortcut: a failed insert still answers, so that day is not recorded and another check is possible; bounded by the limiters above
  return json({ answer: result.answer, provider: result.provider, runOn, disclaimer: DISCLAIMER }, 0);
};
