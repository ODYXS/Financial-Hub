// GET /api/digest -> { cards, sources, asOf }. Public and cached 30 min. A source that is unconfigured or failing
// only shows up in `sources`; 502 only when no card came back and every configured source errored.
import { cached, TTL } from '../_lib/cache';
import { allFailed, buildDigest, digestProviders, type Digest } from '../_lib/digest';
import { errorJson, json } from '../_lib/http';
import { rateLimited } from '../_lib/ratelimit';
import type { Env } from '../_lib/types';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = rateLimited(request);
  if (limited) return limited;
  try {
    const digest = await cached<Digest>(env, 'digest', TTL.digest, async () => {
      const d = await buildDigest(digestProviders(env));
      if (allFailed(d)) throw new Error('all sources failed'); // thrown so the failure is not cached
      return d;
    });
    // A partial failure is cached server-side like the rest, but browsers re-check sooner.
    return json(digest, digest.sources.some((s) => s.status === 'error') ? 60 : TTL.digest);
  } catch {
    return errorJson(502, 'digest unavailable');
  }
};
