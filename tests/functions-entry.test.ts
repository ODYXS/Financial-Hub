// Proves the Worker entry: /api/* goes to the right handler, unknown API paths 404, non-GET is 405, everything else goes to the static assets.
import { describe, expect, it, vi } from 'vitest';
import { ROUTES, route } from '../functions/entry';

const assets = () => ({ fetch: vi.fn(async () => new Response('<html></html>', { status: 200 })) });
const get = (path: string, init?: RequestInit) => new Request(`https://example.test${path}`, init);

describe('worker entry', () => {
  it('lists every API endpoint under /api/', () => {
    expect(Object.keys(ROUTES).sort()).toEqual(['/api/digest', '/api/earnings', '/api/fx', '/api/health', '/api/history', '/api/quotes', '/api/recommendations']);
  });

  it('answers /api/health and tolerates a trailing slash', async () => {
    const env = { ASSETS: assets() };
    for (const path of ['/api/health', '/api/health/']) {
      const res = await route(get(path), env);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
    }
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });

  it('is 404 for an unknown API path and 405 for a write', async () => {
    const env = { ASSETS: assets() };
    expect((await route(get('/api/nope'), env)).status).toBe(404);
    const post = await route(get('/api/health', { method: 'POST' }), env);
    expect(post.status).toBe(405);
    expect(post.headers.get('Allow')).toBe('GET, HEAD');
  });

  it('hands every other path to the static assets', async () => {
    const env = { ASSETS: assets() };
    await route(get('/savings'), env);
    await route(get('/apiary'), env);
    expect(env.ASSETS.fetch).toHaveBeenCalledTimes(2);
  });
});
