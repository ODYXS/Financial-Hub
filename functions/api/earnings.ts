// GET /api/earnings?symbols=AAPL,MSFT&scope=mine|market&from=YYYY-MM-DD&to=YYYY-MM-DD -> { status, events, from, to, asOf }.
// Finnhub /calendar/earnings. Note: Finnhub's free calendar is US-centric, so EU symbols will rarely have events.
// No FINNHUB_API_KEY => status 'unconfigured' with no events (still HTTP 200). The raw calendar per (from, to) is cached
// 6 h and filtered afterwards, so all users share it. The cache key carries a shape version (v2: hour normalised, quarter, year, actuals, revenue).
import { cached, TTL } from '../_lib/cache';
import { errorJson, json } from '../_lib/http';
import { finnhubProvider } from '../_lib/providers/finnhub';
import { rateLimited } from '../_lib/ratelimit';
import type { EarningsEvent, Env } from '../_lib/types';

const SYMBOL_RE = /^[A-Za-z0-9.\-]{1,12}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_SYMBOLS = 50;
const MAX_EVENTS = 200;
const DEFAULT_DAYS = 14;
const MAX_DAYS = 31;
const DAY_MS = 86_400_000;
const SHORT_TTL = 300; // browser cache: the 6 h server cache does the heavy lifting

// Strict YYYY-MM-DD that is a real calendar day (rejects 2026-02-30), as UTC milliseconds.
const parseDay = (s: string): number | null => {
  const ms = DATE_RE.test(s) ? Date.parse(`${s}T00:00:00Z`) : NaN;
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(s) ? ms : null;
};
const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10);
// Finnhub writes class shares with a dot, we write a dash: compare on one form.
const norm = (s: string) => s.toUpperCase().replaceAll('.', '-');

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = rateLimited(request);
  if (limited) return limited;
  const q = new URL(request.url).searchParams;

  const scope = q.get('scope') ?? 'market';
  if (scope !== 'mine' && scope !== 'market') return errorJson(400, 'scope must be mine or market');

  const symbols = [...new Set((q.get('symbols') ?? '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean))];
  if (scope === 'mine') {
    if (symbols.length === 0) return errorJson(400, 'symbols is required for scope=mine');
    if (symbols.length > MAX_SYMBOLS) return errorJson(400, `at most ${MAX_SYMBOLS} symbols`);
    if (symbols.some((s) => !SYMBOL_RE.test(s))) return errorJson(400, 'invalid symbol');
  }

  const rawFrom = q.get('from');
  const rawTo = q.get('to');
  const fromMs = rawFrom === null ? Math.floor(Date.now() / DAY_MS) * DAY_MS : parseDay(rawFrom);
  if (fromMs === null) return errorJson(400, 'from must be YYYY-MM-DD');
  const toMs = rawTo === null ? fromMs + DEFAULT_DAYS * DAY_MS : parseDay(rawTo);
  if (toMs === null) return errorJson(400, 'to must be YYYY-MM-DD');
  if (toMs < fromMs) return errorJson(400, 'to must not be before from');
  const from = fmt(fromMs);
  const to = fmt(Math.min(toMs, fromMs + MAX_DAYS * DAY_MS)); // windows over 31 days are clamped

  const asOf = new Date().toISOString();
  if (!env.FINNHUB_API_KEY) return json({ status: 'unconfigured', events: [], from, to, asOf }, SHORT_TTL);
  try {
    const all = await cached<EarningsEvent[]>(env, `earnings:v2:${from}:${to}`, TTL.earnings, () => finnhubProvider(env).getEarnings!(from, to));
    const wanted = new Set(symbols.map(norm));
    const events = (scope === 'mine' ? all.filter((e) => wanted.has(norm(e.symbol))) : [...all])
      .sort((a, b) => a.date.localeCompare(b.date) || a.symbol.localeCompare(b.symbol))
      .slice(0, MAX_EVENTS);
    return json({ status: 'ok', events, from, to, asOf }, SHORT_TTL);
  } catch {
    return errorJson(502, 'earnings unavailable');
  }
};
