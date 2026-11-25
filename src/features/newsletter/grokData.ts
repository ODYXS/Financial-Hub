// Pure parts of the Grok brief data: tolerant reading of database rows, the owner check (UI only: the database policy is the real guard)
// and the fixed friendly texts for failures. Never shows a raw database message.
import { contactEmail } from '../discover/profile';
import { cleanItems } from './grokBrief';
import type { GrokItem } from './grokBrief';

export const LATEST_COUNT = 6; // the latest brief plus up to five earlier ones

export type GrokBriefRow = { id: string; created_at: string; title: string | null; items: GrokItem[] };

export const OFFLINE = 'Could not reach the server. Check your connection.';

// case-insensitive match with the owner's address from profile.ts; the database policy decides who can really write
export const isOwner = (email: string | null | undefined): boolean => {
  const owner = contactEmail()?.trim().toLowerCase();
  return !!owner && !!email && email.trim().toLowerCase() === owner;
};

// rows with no id or no readable item are dropped; items are cleaned again because the table is a trust boundary
export const cleanBriefs = (raw: unknown): GrokBriefRow[] =>
  (Array.isArray(raw) ? raw : []).flatMap((r: Partial<Record<keyof GrokBriefRow, unknown>> | null) => {
    if (!r || typeof r.id !== 'string' || typeof r.created_at !== 'string') return [];
    const items = cleanItems(r.items);
    return items.length ? [{ id: r.id, created_at: r.created_at, title: typeof r.title === 'string' && r.title.trim() ? r.title.trim() : null, items }] : [];
  }).slice(0, LATEST_COUNT);

// a refusal by row level security (42501) or an expired or missing token (PGRST30x) reads as "only the owner"
export const dbErrorText = (err: unknown, verb: 'publish' | 'delete'): string => {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
  if (code === '42501' || /^PGRST30\d$/.test(code)) return `Only the site owner can ${verb}.`;
  return verb === 'publish' ? 'Could not publish. Please try again.' : 'Could not delete. Please try again.';
};
