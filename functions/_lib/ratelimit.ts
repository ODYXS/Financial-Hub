// Per-IP fixed-window limiter. Best effort only: state lives in one isolate's memory, so it resets on
// restart and is not shared between Cloudflare locations. shortcut: use the Rate Limiting binding if abuse appears.
import { errorJson } from './http';

const LIMIT = 60;
const WINDOW_MS = 60_000;
const hits = new Map<string, { count: number; resetAt: number }>();

export const clearRateLimit = () => hits.clear();

// Returns a 429 response when the caller is over the limit, otherwise null.
export const rateLimited = (request: Request, now = Date.now()): Response | null => {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (hits.size > 5000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  const entry = hits.get(ip);
  if (!entry || entry.resetAt <= now) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return null;
  }
  entry.count += 1;
  if (entry.count <= LIMIT) return null;
  return errorJson(429, 'too many requests', { 'Retry-After': String(Math.ceil((entry.resetAt - now) / 1000)) });
};
