// Worker entry for `wrangler deploy` (Cloudflare Workers with static assets). It runs only for /api/* (see run_worker_first in
// wrangler.toml), maps each path to the same onRequestGet handler a Pages Function uses, and sends anything else to the static assets.
// The functions folder still works unchanged as Pages Functions; this file exports no onRequest*, so Pages adds no route for it.
import * as digest from './api/digest';
import * as earnings from './api/earnings';
import * as fx from './api/fx';
import * as health from './api/health';
import * as history from './api/history';
import * as quotes from './api/quotes';
import * as recommendations from './api/recommendations';
import { errorJson } from './_lib/http';
import type { Env } from './_lib/types';

type Handler = (context: { request: Request; env: Env }) => Response | Promise<Response>;
type WorkerEnv = Env & { ASSETS: { fetch: (request: Request) => Promise<Response> } };

export const ROUTES: Record<string, Handler | undefined> = {
  '/api/digest': digest.onRequestGet as unknown as Handler,
  '/api/earnings': earnings.onRequestGet as unknown as Handler,
  '/api/fx': fx.onRequestGet as unknown as Handler,
  '/api/health': health.onRequestGet as unknown as Handler,
  '/api/history': history.onRequestGet as unknown as Handler,
  '/api/quotes': quotes.onRequestGet as unknown as Handler,
  '/api/recommendations': recommendations.onRequestGet as unknown as Handler,
};

export const route = async (request: Request, env: WorkerEnv): Promise<Response> => {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith('/api/') && pathname !== '/api') return env.ASSETS.fetch(request);
  const handler = ROUTES[pathname.replace(/\/$/, '')];
  if (!handler) return errorJson(404, 'Not found');
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  return handler({ request, env });
};

export default { fetch: route } satisfies ExportedHandler<WorkerEnv>;
