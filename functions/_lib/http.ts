// Response helpers. No CORS headers on purpose: the API is same-origin only.

const base = { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' };

// ttlSeconds 0 means no-store (used for failures).
export const json = (body: unknown, ttlSeconds: number, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...base, 'Cache-Control': ttlSeconds > 0 ? `public, max-age=${ttlSeconds}` : 'no-store' },
  });

// Error bodies carry a fixed message only: never keys, token URLs or upstream bodies.
export const errorJson = (status: number, message: string, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify({ error: message }), { status, headers: { ...base, 'Cache-Control': 'no-store', ...headers } });
