// Proves the Worker entry: /api/* goes to the right handler, unknown API paths 404, a method a route does not list is 405 with Allow,
// everything else goes to the static assets.
import { describe, expect, it, vi } from 'vitest';
import { ROUTES, route } from '../functions/entry';

const assets = () => ({ fetch: vi.fn(async () => new Response('<html></html>', { status: 200 })) });
const get = (path: string, init?: RequestInit) => new Request(`https://example.test${path}`, init);

describe('worker entry', () => {
  it('lists every API endpoint under /api/', () => {
    expect(Object.keys(ROUTES).sort()).toEqual(['/api/ask', '/api/digest', '/api/earnings', '/api/fx', '/api/health', '/api/history', '/api/names', '/api/profiles', '/api/quotes', '/api/recommendations', '/api/risk-advice', '/api/search']);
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

  it('lets read routes answer HEAD and keeps /api/ask and /api/risk-advice POST only', async () => {
    const env = { ASSETS: assets() };
    expect((await route(get('/api/health', { method: 'HEAD' }), env)).status).toBe(200);
    for (const path of ['/api/ask', '/api/risk-advice']) {
      for (const method of ['GET', 'HEAD', 'PUT', 'DELETE']) {
        const res = await route(get(path, { method }), env);
        expect(res.status).toBe(405);
        expect(res.headers.get('Allow')).toBe('POST');
      }
    }
    const posts = ['/api/ask', '/api/risk-advice'];
    for (const r of Object.entries(ROUTES)) expect(r[1]?.allow).toBe(posts.includes(r[0]) ? 'POST' : 'GET, HEAD');
  });

  it('routes a POST to /api/ask to its handler (503 with no AI key set)', async () => {
    const env = { ASSETS: assets() };
    const res = await route(get('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: 'What is an ETF?' }) }), env);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'AI answers are not set up yet.' });
  });

  it('routes a POST to /api/risk-advice to its handler (503 without the Supabase variables)', async () => {
    const env = { ASSETS: assets(), GEMINI_API_KEY: 'k' };
    const res = await route(get('/api/risk-advice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), env);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'Daily AI check is not set up yet.' });
  });

  it('hands every other path to the static assets', async () => {
    const env = { ASSETS: assets() };
    await route(get('/savings'), env);
    await route(get('/apiary'), env);
    expect(env.ASSETS.fetch).toHaveBeenCalledTimes(2);
  });
});
