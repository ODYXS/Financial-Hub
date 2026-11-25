// Per-IP fixed-window limiters. Best effort only: state lives in one isolate's memory, so it resets on restart and is not shared
// between Cloudflare locations. shortcut: use the Rate Limiting binding if abuse appears.
// Data endpoints: 60 requests a minute. Search and names (typing fires many): 40 a minute on their own counter, so they cannot eat the data budget.
// Profiles (up to 25 Finnhub calls each, on a free plan of about 60 a minute): 10 a minute on their own counter.
// Ask AI (it spends model quota): 5 a minute and 30 an hour, counted separately.
import { errorJson } from './http';

type Window = { limit: number; ms: number; hits: Map<string, { count: number; resetAt: number }> };
const windowOf = (limit: number, ms: number): Window => ({ limit, ms, hits: new Map() });

const DATA = windowOf(60, 60_000);
const SEARCH = windowOf(40, 60_000);
const PROFILES = windowOf(10, 60_000);
const ASK_MINUTE = windowOf(5, 60_000);
const ASK_HOUR = windowOf(30, 3_600_000);

export const clearRateLimit = () => [DATA, SEARCH, PROFILES, ASK_MINUTE, ASK_HOUR].forEach((w) => w.hits.clear());

const clientIp = (request: Request) => request.headers.get('CF-Connecting-IP') ?? 'unknown';

// Seconds until the window resets when this IP is at its limit, else 0.
const waitFor = (w: Window, ip: string, now: number): number => {
  const e = w.hits.get(ip);
  return e && e.resetAt > now && e.count >= w.limit ? Math.ceil((e.resetAt - now) / 1000) : 0;
};

const count = (w: Window, ip: string, now: number) => {
  if (w.hits.size > 5000) for (const [k, v] of w.hits) if (v.resetAt <= now) w.hits.delete(k);
  const e = w.hits.get(ip);
  if (!e || e.resetAt <= now) w.hits.set(ip, { count: 1, resetAt: now + w.ms });
  else e.count += 1;
};

// Only allowed requests are counted, so a refused burst does not push the reset further away.
const limited = (request: Request, windows: Window[], now: number): Response | null => {
  const ip = clientIp(request);
  const wait = Math.max(...windows.map((w) => waitFor(w, ip, now)));
  if (wait > 0) return errorJson(429, 'too many requests', { 'Retry-After': String(wait) });
  windows.forEach((w) => count(w, ip, now));
  return null;
};

// Returns a 429 response when the caller is over the limit, otherwise null.
export const rateLimited = (request: Request, now = Date.now()): Response | null => limited(request, [DATA], now);
export const askRateLimited = (request: Request, now = Date.now()): Response | null => limited(request, [ASK_MINUTE, ASK_HOUR], now);
export const searchRateLimited = (request: Request, now = Date.now()): Response | null => limited(request, [SEARCH], now);
export const profilesRateLimited = (request: Request, now = Date.now()): Response | null => limited(request, [PROFILES], now);
