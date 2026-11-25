// Earnings tab as a pure view: scope and window controls, events grouped by day, and plain loading / unconfigured / empty / error states.
// The scope toggle only appears when there are US tickers to filter by; otherwise a one-line hint says how to get it.
// Each row shows the ticker, the company name and a small sector pill when the parent has them (`names`, `sectors`); the long "All upcoming"
// list is revealed 25 rows at a time and `onVisible` tells the parent which tickers are on screen, so names are asked per page.
import { useLayoutEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pill } from '../../components/Pill';
import '../../theme/earnings.css';
import type { EarningsEvent, EarningsResponse } from '../../lib/apiTypes';
import { RadioGroup } from '../dashboard/RadioGroup';
import { PAGE_SIZE, rowSymbols, visibleEvents } from './earningsRows';
import { formatDay, formatEps, groupByDate, hourLabel } from './newsletterMath';
import type { EarningsWindow } from './newsletterMath';
import type { EarningsScope } from './useEarnings';
import type { FeedStatus } from './useDigest';

const SCOPES = [
  { value: 'mine', label: 'My tickers' },
  { value: 'market', label: 'All upcoming' },
] as const;

const WINDOWS = [
  { value: 'week', label: 'This week' },
  { value: 'two-weeks', label: 'Next 2 weeks' },
  { value: 'month', label: 'This month' },
] as const;

export type EarningsViewProps = {
  status: FeedStatus;
  data: EarningsResponse | null;
  scope: EarningsScope;
  onScope: (s: EarningsScope) => void;
  canFilterMine: boolean; // signed in with at least one US ticker
  signedIn: boolean;
  win: EarningsWindow;
  onWin: (w: EarningsWindow) => void;
  mine: ReadonlySet<string>; // the user's US tickers, to mark rows in the All scope
  hasEu: boolean;
  onRetry: () => void;
  names?: Record<string, string>;
  sectors?: Record<string, string>;
  pending?: ReadonlySet<string>; // tickers whose name is still loading: a calm placeholder shows in their name slot
  onVisible?: (symbols: string[]) => void;
};

type ListProps = Pick<EarningsViewProps, 'scope' | 'mine' | 'names' | 'sectors' | 'pending' | 'onVisible'> & { events: EarningsEvent[] };

// Remounted (key) whenever the data or scope changes, so the revealed pages start over at one.
const EarningsList = ({ events, scope, mine, names = {}, sectors = {}, pending, onVisible }: ListProps) => {
  const [pages, setPages] = useState(1);
  const { shown, hidden } = useMemo(() => visibleEvents(events, scope, pages), [events, scope, pages]);
  const groups = useMemo(() => groupByDate(shown), [shown]);
  const symbols = useMemo(() => rowSymbols(shown), [shown]);
  useLayoutEffect(() => onVisible?.(symbols), [symbols, onVisible]); // before paint, so the name placeholders show from the first frame

  return (
    <>
      {groups.map((g) => (
        <section key={g.date || 'unknown'} className="nl-day" aria-labelledby={`nl-day-${g.date || 'unknown'}`}>
          <h3 id={`nl-day-${g.date || 'unknown'}`} className="nl-day-h">{g.date ? formatDay(g.date) : 'Date unknown'}</h3>
          <ul className="nl-erows">
            {g.events.map((e, i) => {
              const hour = hourLabel(e.hour);
              const name = names[e.symbol];
              const sector = sectors[e.symbol];
              return (
                <li key={`${e.symbol}-${i}`} className="nl-erow">
                  <span className="nl-co">
                    <span className="nl-sym">
                      <b>{e.symbol}</b>
                      {scope === 'market' && mine.has(e.symbol) && <span className="dash-badge nl-yours">Your ticker</span>}
                      {sector && <span className="dash-badge nl-sector">{sector}</span>}
                    </span>
                    <span className="dash-note-sm dash-name nl-name">{name ?? (pending?.has(e.symbol) ? <i className="dash-bone dash-bone-sm" aria-hidden="true" /> : null)}</span>
                  </span>
                  <span className="nl-eps"><span className="dash-k">EPS est.</span> <span className="nl-num">{formatEps(e.epsEstimate)}</span></span>
                  <span className="nl-hour dash-muted">{hour ?? 'Time not given'}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {hidden > 0 && (
        <div className="nl-more">
          <span className="dash-muted" role="status">Showing {shown.length} of {shown.length + hidden}</span>
          <Pill variant="ghost" size="compact" onClick={() => setPages((n) => n + 1)}>Show {Math.min(PAGE_SIZE, hidden)} more</Pill>
        </div>
      )}
    </>
  );
};

export const EarningsView = ({ status, data, scope, onScope, canFilterMine, signedIn, win, onWin, mine, hasEu, onRetry, names, sectors, pending, onVisible }: EarningsViewProps) => {
  const empty = !data || data.events.length === 0;

  return (
    <section className="glass-card lg dash-card" aria-labelledby="nl-earn-title">
      <h2 id="nl-earn-title" className="dash-h">Earnings calendar</h2>
      <p className="dash-muted nl-notes">Expected company reporting dates and analyst EPS estimates. For information only. Not financial advice.</p>

      <div className="nl-controls">
        {canFilterMine && <RadioGroup label="Which companies" value={scope} options={SCOPES} onChange={onScope} />}
        <RadioGroup label="Date window" value={win} options={WINDOWS} onChange={onWin} />
      </div>
      {!canFilterMine && (
        <p className="dash-muted nl-hint">
          {signedIn ? 'Add US positions or watchlist tickers to filter this to your tickers. ' : 'Sign in and add positions or a watchlist to filter this to your tickers. '}
          <Link to="/dashboard" viewTransition>Open the dashboard</Link>
        </p>
      )}
      {hasEu && <p className="dash-muted nl-hint">Earnings dates currently cover US-listed companies.</p>}

      {status === 'loading' && <div className="dash-skel-list" role="status" aria-busy="true" aria-label="Loading earnings"><i /><i /><i /></div>}
      {status === 'error' && (
        <div className="dash-empty">
          <p role="alert">The earnings calendar is unavailable right now.</p>
          <Pill variant="ghost" size="compact" onClick={onRetry}>Try again</Pill>
        </div>
      )}
      {status === 'ready' && data?.status === 'unconfigured' && (
        <p className="dash-note" role="status">Earnings dates need a market data key. They will appear here once it is connected.</p>
      )}
      {status === 'ready' && data?.status === 'ok' && empty && <p className="dash-empty-line">No earnings in this window.</p>}
      {status === 'ready' && data?.status === 'ok' && !empty && (
        <EarningsList key={`${scope}|${data.from}|${data.to}|${data.asOf}`} events={data.events} scope={scope} mine={mine} names={names} sectors={sectors} pending={pending} onVisible={onVisible} />
      )}
    </section>
  );
};
