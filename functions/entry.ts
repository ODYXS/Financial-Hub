// Worker entry for `wrangler deploy` (Cloudflare Workers with static assets). It runs only for /api/* (see run_worker_first in
// wrangler.toml), maps each path to the same onRequestGet / onRequestPost handler a Pages Function uses, and sends anything else to the
// static assets. Each route lists the methods it allows; any other method is 405 with an Allow header.
// The functions folder still works unchanged as Pages Functions; this file exports no onRequest*, so Pages adds no route for it.
import * as ask from './api/ask';
import * as digest from './api/digest';
import * as earnings from './api/earnings';
import * as fx from './api/fx';
import * as health from './api/health';
import * as history from './api/history';
import * as names from './api/names';
import * as profiles from './api/profiles';
import * as quotes from './api/quotes';
import * as recommendations from './api/recommendations';
import * as riskAdvice from './api/risk-advice';
import * as search from './api/search';
import { errorJson } from './_lib/http';
import type { Env } from './_lib/types';

type Handler = (context: { request: Request; env: Env }) => Response | Promise<Response>;
type WorkerEnv = Env & { ASSETS: { fetch: (request: Request) => Promise<Response> } };

type Route = { allow: string; handler: Handler };
const read = (handler: unknown): Route => ({ allow: 'GET, HEAD', handler: handler as Handler });

export const ROUTES: Record<string, Route | undefined> = {
  '/api/ask': { allow: 'POST', handler: ask.onRequestPost as unknown as Handler },
  '/api/digest': read(digest.onRequestGet),
  '/api/earnings': read(earnings.onRequestGet),
  '/api/fx': read(fx.onRequestGet),
  '/api/health': read(health.onRequestGet),
  '/api/history': read(history.onRequestGet),
  '/api/names': read(names.onRequestGet),
  '/api/profiles': read(profiles.onRequestGet),
  '/api/quotes': read(quotes.onRequestGet),
  '/api/recommendations': read(recommendations.onRequestGet),
  '/api/risk-advice': { allow: 'POST', handler: riskAdvice.onRequestPost as unknown as Handler },
  '/api/search': read(search.onRequestGet),
};

export const route = async (request: Request, env: WorkerEnv): Promise<Response> => {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith('/api/') && pathname !== '/api') return env.ASSETS.fetch(request);
  const found = ROUTES[pathname.replace(/\/$/, '')];
  if (!found) return errorJson(404, 'Not found');
  if (!found.allow.split(', ').includes(request.method)) return new Response('Method not allowed', { status: 405, headers: { Allow: found.allow } });
  return found.handler({ request, env });
};

export default { fetch: route } satisfies ExportedHandler<WorkerEnv>;
