// GET /api/recommendations?region=US|EU|all -> { items, asOf, disclaimer }. A rule-based screen of a curated
// universe: descriptive facts only, no ranking, no advice. 400 on a bad region, 502 when no symbol answered.
import { cached, TTL } from '../_lib/cache';
import { errorJson, json } from '../_lib/http';
import { rateLimited } from '../_lib/ratelimit';
import { buildRecommendations, type Recommendations } from '../_lib/recommendations/screen';
import type { Env } from '../_lib/types';

const REGIONS = ['US', 'EU', 'all'];

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = rateLimited(request);
  if (limited) return limited;
  const region = new URL(request.url).searchParams.get('region') ?? 'all';
  if (!REGIONS.includes(region)) return errorJson(400, `region must be one of ${REGIONS.join(', ')}`);
  try {
    // One cached entry for the whole universe; the region filter is applied after, so US and EU calls share it.
    const all = await cached<Recommendations>(env, 'recommendations', TTL.recommendations, () => buildRecommendations(env));
    return json({ ...all, items: region === 'all' ? all.items : all.items.filter((i) => i.region === region) }, TTL.recommendations);
  } catch {
    return errorJson(502, 'recommendations unavailable');
  }
};
