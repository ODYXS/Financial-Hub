// GET /api/health: liveness check as a Cloudflare Pages Function.
export const onRequestGet: PagesFunction = () => Response.json({ ok: true });
