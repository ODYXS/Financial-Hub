// Digest tab view: an optional pinned Grok section, headline cards, category chips (All, Markets, Economy, ...) with counts, a sources line (live and failing sources only), and loading / error / empty states, plus
// Ask AI (useAsk sends the newest loaded headlines as context). Only Grok summaries and Ask AI answers are called AI-generated; every
// other source's summary is the publisher's own text.
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Pill } from '../../components/Pill';
import type { DigestCard, DigestResponse } from '../../lib/apiTypes';
import { safeHttpUrl } from '../dashboard/dashboardMath';
import { LiquidTabs } from '../../components/LiquidTabs';
import { AskPreview } from './AskPreview';
import { ExpandingSearch } from './ExpandingSearch';
import { CONTEXT_MAX } from './askAi';
import { absoluteTime, categoryChips, filterCards, headlineMix, newestFirst, relativeTime, sourceCounts, sourceStatusText, UNKNOWN_DATE, visibleSources } from './newsletterMath';
import { useAsk } from './useAsk';
import type { FeedStatus } from './useDigest';

// grok: the pinned Grok section (GrokSection), above the news and the chips whatever the digest status
type DigestViewProps = { status: FeedStatus; data: DigestResponse | null; onRetry: () => void; onRefresh: () => void; now?: number; grok?: ReactNode };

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
        {card.category && <span className="nl-cat">{card.category}</span>}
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

export const DigestView = ({ status, data, onRetry, onRefresh, now = Date.now(), grok }: DigestViewProps) => {
  const [filter, setFilter] = useState<string>('all');
  const cards = useMemo(() => newestFirst(data?.cards ?? []), [data]);
  const counts = useMemo(() => sourceCounts(cards), [cards]);
  const sources = data?.sources ?? [];
  const live = visibleSources(sources);
  const chips = categoryChips(cards);
  const active = chips.some((c) => c.value === filter) ? filter : 'all'; // a category that vanished after a refresh falls back to All
  const shown = filterCards(cards, active);
  const items = chips.map((c) => ({ value: c.value, label: <>{c.label} <span className="nl-cat-n">{c.count}</span></> }));
  const anyGrok = counts.some((c) => c.sourceId === 'grok');
  const noneLive = !!data && data.sources.length > 0 && data.sources.every((s) => s.status !== 'ok');
  const mix = useMemo(() => headlineMix(cards, CONTEXT_MAX), [cards]);
  const ai = useAsk(status === 'ready' ? mix : []);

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
      {grok}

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
          {live.length > 0 && (
            <ul className="nl-sources" aria-label="Source status">
              <li className="nl-src-label" aria-hidden="true">Sources</li>
              {live.map((s) => (
                <li key={s.id} className={`nl-src ${s.status}`}>
                  <i aria-hidden="true" />{sourceStatusText(s)}{s.status === 'ok' && <span className="sr"> items, live</span>}
                </li>
              ))}
            </ul>
          )}
          {cards.length === 0 ? (
            <p className="dash-empty-line">{noneLive ? 'No sources are connected yet. Headlines will appear here once they are.' : 'No headlines right now. Check back soon.'}</p>
          ) : (
            <>
              {chips.length > 2 && <LiquidTabs kind="radio" label="Filter by category" items={items} value={active} onChange={setFilter} layout="wrap" className={`nl-cats nl-cats-${chips.length}`} />}
              <ul className="nl-feed">{shown.map((c) => <FeedCard key={c.id} card={c} now={now} />)}</ul>
            </>
          )}
        </>
      )}
    </section>
  );
};
