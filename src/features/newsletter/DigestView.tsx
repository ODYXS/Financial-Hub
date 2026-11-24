// Digest tab view: headline cards, a source filter with counts, a plain status line per source, and loading / error / empty states, plus
// Ask AI (useAsk sends the newest loaded headlines as context). Only Grok summaries and Ask AI answers are called AI-generated; every
// other source's summary is the publisher's own text.
import { useMemo, useState } from 'react';
import { Pill } from '../../components/Pill';
import type { DigestCard, DigestResponse } from '../../lib/apiTypes';
import { safeHttpUrl } from '../dashboard/dashboardMath';
import { RadioGroup } from '../dashboard/RadioGroup';
import { AskPreview } from './AskPreview';
import { ExpandingSearch } from './ExpandingSearch';
import { absoluteTime, filterCards, newestFirst, relativeTime, sourceCounts, sourceStatusText, UNKNOWN_DATE } from './newsletterMath';
import { useAsk } from './useAsk';
import type { FeedStatus } from './useDigest';

type DigestViewProps = { status: FeedStatus; data: DigestResponse | null; onRetry: () => void; onRefresh: () => void; now?: number };

const Stamp = ({ iso, now }: { iso: string; now: number }) => {
  const abs = absoluteTime(iso);
  if (abs === UNKNOWN_DATE) return <span className="dash-muted">{UNKNOWN_DATE}</span>;
  return (
    <time className="dash-muted" dateTime={new Date(iso).toISOString()} title={abs}>
      {relativeTime(iso, now)} · {abs}
    </time>
  );
};

const FeedCard = ({ card, now }: { card: DigestCard; now: number }) => {
  const href = safeHttpUrl(card.url);
  return (
    <li className="nl-card">
      <div className="nl-card-top">
        <span className="dash-badge">{card.source}</span>
        {card.sourceId === 'grok' && <span className="dash-badge nl-ai">AI summary</span>}
      </div>
      <h3 className="nl-title">{card.title}</h3>
      <Stamp iso={card.publishedAt} now={now} />
      {card.summary && <p className="nl-summary">{card.summary}</p>}
      {href && (
        <a className="nl-link" href={href} target="_blank" rel="noopener noreferrer">
          Read at {card.source}<span className="sr"> (opens in a new tab)</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8" /></svg>
        </a>
      )}
    </li>
  );
};

export const DigestView = ({ status, data, onRetry, onRefresh, now = Date.now() }: DigestViewProps) => {
  const [filter, setFilter] = useState('all');
  const cards = useMemo(() => newestFirst(data?.cards ?? []), [data]);
  const counts = useMemo(() => sourceCounts(cards), [cards]);
  const active = counts.some((c) => c.sourceId === filter) ? filter : 'all'; // a source that vanished after a refresh falls back to All
  const shown = filterCards(cards, active);
  const options = [{ value: 'all', label: `All ${cards.length}` }, ...counts.map((c) => ({ value: c.sourceId, label: `${c.source} ${c.count}` }))];
  const anyGrok = counts.some((c) => c.sourceId === 'grok');
  const noneLive = !!data && data.sources.length > 0 && data.sources.every((s) => s.status !== 'ok');
  const ai = useAsk(status === 'ready' ? cards : []);

  return (
    <section className="glass-card lg dash-card" aria-labelledby="nl-digest-title">
      <div className="nl-head-wrap">
        <div className="dash-sec-head nl-head">
          <h2 id="nl-digest-title" className="dash-h">Market digest</h2>
          <Pill variant="ghost" size="compact" disabled={status === 'loading'} onClick={onRefresh}>Refresh</Pill>
          <ExpandingSearch className="nl-ask" onAsk={ai.ask} />
        </div>
      </div>
      <p className="dash-muted nl-notes">
        {anyGrok ? 'Grok News Advisor summaries are AI-generated and can contain mistakes. ' : ''}
        {counts.some((c) => c.sourceId !== 'grok') ? "Other summaries are the publisher's own text. " : ''}
        Headlines and summaries are for information only. Not financial advice.
      </p>
      <AskPreview entries={ai.entries} openId={ai.openId} onToggle={ai.toggle} onRetry={ai.retry} />

      {status === 'loading' && (
        <ul className="nl-feed" role="status" aria-busy="true" aria-label="Loading headlines">
          {[0, 1, 2].map((n) => <li key={n} className="nl-card dash-skel" aria-hidden="true"><i /><i /><i /></li>)}
        </ul>
      )}
      {status === 'error' && (
        <div className="dash-empty">
          <p role="alert">The digest is unavailable right now.</p>
          <Pill variant="ghost" size="compact" onClick={onRetry}>Try again</Pill>
        </div>
      )}
      {status === 'ready' && data && (
        <>
          {data.sources.length > 0 && (
            <ul className="nl-sources" aria-label="Source status">
              {data.sources.map((s) => <li key={s.id} className={`nl-src ${s.status}`}><i aria-hidden="true" />{sourceStatusText(s)}</li>)}
            </ul>
          )}
          {cards.length === 0 ? (
            <p className="dash-empty-line">{noneLive ? 'No sources are connected yet. Headlines will appear here once they are.' : 'No headlines right now. Check back soon.'}</p>
          ) : (
            <>
              {counts.length > 1 && <RadioGroup label="Filter by source" value={active} options={options} layout="wrap" onChange={setFilter} />}
              <ul className="nl-feed">{shown.map((c) => <FeedCard key={c.id} card={c} now={now} />)}</ul>
            </>
          )}
        </>
      )}
    </section>
  );
};
