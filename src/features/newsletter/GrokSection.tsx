// The Grok section above the news: the latest brief the site owner pasted from their Grok bot (items as plain text, "Read more" for safe links
// only), then up to five earlier briefs in a one-open accordion. Visitors see it only when a brief exists. The owner flag comes from the
// sign-in (UI only: the database policy is the real guard) and adds Post and Delete. Styles: theme/newsletter.css.
import { useState } from 'react';
import type { MouseEvent } from 'react';
import { Pill } from '../../components/Pill';
import type { MutationResult } from '../dashboard/data/useOwnedRows';
import { ExpandableCard } from './ExpandableCard';
import { GrokDeleteDialog, GrokPostDialog } from './GrokDialogs';
import { GrokItems } from './GrokItems';
import type { GrokPayload } from './grokBrief';
import type { GrokBriefRow } from './grokData';
import { absoluteTime, relativeTime, UNKNOWN_DATE } from './newsletterMath';

type GrokSectionProps = {
  briefs: readonly GrokBriefRow[];
  failed?: boolean;
  owner: boolean;
  onPublish: (payload: GrokPayload) => Promise<MutationResult>;
  onDelete: (id: string) => Promise<MutationResult>;
  now?: number;
};

type Open = { kind: 'post' | 'delete'; opener: HTMLElement };

const countText = (n: number): string => (n === 1 ? '1 item' : `${n} items`);

export const GrokSection = ({ briefs, failed = false, owner, onPublish, onDelete, now = Date.now() }: GrokSectionProps) => {
  const [open, setOpen] = useState<Open | null>(null);
  const [earlierId, setEarlierId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  if (!owner && briefs.length === 0) return null;
  const [latest, ...earlier] = briefs;
  const launch = (kind: Open['kind']) => (e: MouseEvent<HTMLElement>) => setOpen({ kind, opener: e.currentTarget });
  const close = () => setOpen(null);
  const when = latest ? absoluteTime(latest.created_at) : '';

  return (
    <section className="nl-grok" aria-labelledby="nl-grok-title">
      <div className="nl-grok-head">
        <h3 id="nl-grok-title" className="nl-demo-h">Grok</h3>
        <span className="dash-badge nl-demo-badge">AI-written, posted by the site owner</span>
        {owner && <Pill className="nl-grok-act" size="compact" onClick={launch('post')}>Post a Grok brief</Pill>}
      </div>

      {latest ? (
        <>
          <div className="nl-grok-top">
            <div className="nl-grok-meta">
              {latest.title && <h4 className="nl-grok-h">{latest.title}</h4>}
              <p className="dash-muted nl-grok-when">
                {when === UNKNOWN_DATE ? 'Posted, date unknown' : (
                  <>Posted <time dateTime={new Date(latest.created_at).toISOString()} title={when}>{relativeTime(latest.created_at, now)} · {when}</time></>
                )}
              </p>
            </div>
            {owner && <Pill variant="ghost" size="compact" onClick={launch('delete')}>Delete</Pill>}
          </div>
          <GrokItems items={latest.items} />
        </>
      ) : (
        <p className="dash-muted nl-grok-when">No Grok brief posted yet.</p>
      )}
      {owner && failed && <p className="dash-err" role="alert">Could not load the Grok briefs.</p>}
      <p className="dash-muted nl-demo-note">AI-generated. Informational only. Not financial advice.</p>

      {earlier.length > 0 && (
        <div className="nl-grok-earlier">
          <h4 className="nl-grok-sub">Earlier briefs</h4>
          {earlier.map((b) => (
            <ExpandableCard key={b.id} title={b.title ?? `Brief of ${absoluteTime(b.created_at)}`} description={`${absoluteTime(b.created_at)} · ${countText(b.items.length)}`}
              expanded={earlierId === b.id} onExpandedChange={(o) => setEarlierId(o ? b.id : null)}>
              <GrokItems items={b.items} />
            </ExpandableCard>
          ))}
        </div>
      )}
      <div className="sr" role="status" aria-live="polite">{notice}</div>

      {open?.kind === 'post' && owner && <GrokPostDialog opener={open.opener} onPublish={onPublish} onClose={close} onDone={() => setNotice('Brief published.')} />}
      {open?.kind === 'delete' && owner && latest && <GrokDeleteDialog opener={open.opener} onConfirm={() => onDelete(latest.id)} onClose={close} onDone={() => setNotice('Brief deleted.')} />}
    </section>
  );
};
