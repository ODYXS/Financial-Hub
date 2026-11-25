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

// Reads at most max bytes and gives up (null) beyond, so an oversized body is never buffered or parsed.
export const readCapped = async (request: Request, max: number): Promise<string | null> => {
  const declared = Number(request.headers.get('Content-Length'));
  if (declared > max) return null;
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(bytes);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
};
