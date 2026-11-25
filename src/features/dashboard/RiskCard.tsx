// "Risk check": a rule-based, deterministic reading of the portfolio (not an AI, not advice). A four-step meter with the score and one
// sentence, the six factors as small blocks (each with its status as icon + word and its rule), then the ideas as a one-at-a-time disclosure
// list: options to look into that would reduce the risk found, with a few real items from the curated screen. It reads what the page already
// has (the priced rows and the evolution series, so no second history request); only the curated screen is fetched here, once, when there are positions.
// Loading shows bones and a neutral meter, no positions a plain line, a missing history says so on the factor and the rest is still scored.
// At the bottom, the optional daily AI check (RiskAdvice.tsx): the only part that uses an AI, once a day per account, only when the user presses it.
import { useId, useMemo, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AnimatedNumber } from '../../components/AnimatedNumber';
import '../../theme/risk.css';
import { useCurrency } from './data/CurrencyContext';
import type { QuotesStatus } from './data/useLiveQuotes';
import type { RowsStatus } from './data/useOwnedRows';
import type { Evolution } from './data/usePortfolioHistory';
import { RANGE_NAME } from './evolutionMath';
import type { PortfolioRow } from '../../lib/portfolio';
import { ideasFor, kindsOf } from './ideas';
import type { Idea } from './ideas';
import { adviceBlockedReason, adviceInput } from './riskAdviceMath';
import { RiskAdvice } from './RiskAdvice';
import { portfolioRisk } from './riskMath';
import type { Factor, RiskHistory, RiskLevel, RiskStatus } from './riskMath';
import { useRecommendations } from './useRecommendations';

type RiskCardProps = { rows: PortfolioRow[]; evo: Evolution; positionsStatus: RowsStatus; quotesStatus: QuotesStatus };

const LEVELS: { id: Exclude<RiskLevel, 'unknown'>; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'moderate', label: 'Moderate' },
  { id: 'elevated', label: 'Elevated' },
  { id: 'high', label: 'High' },
];
const SEGMENT = 100 / LEVELS.length;
const ROLL_MS = 900;

// stroked icons, like the gain / loss arrows: the status is always an icon and a word, never colour alone
const ICON: Record<RiskStatus, string> = {
  ok: 'M5 12.5l4.5 4.5L19 7.5',
  watch: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 8v5M12 16.5h.01',
  alert: 'M12 4l9 16H3zM12 10v4.5M12 17.5h.01',
  unknown: 'M6 12h12',
};

const StatusChip = ({ status, label }: { status: RiskStatus; label: string }) => (
  <span className={`risk-chip ${status}`}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[status]} /></svg>
    <span>{label}</span>
  </span>
);

const Shell = ({ busy, children }: { busy?: boolean; children: ReactNode }) => (
  <section className="glass-card lg dash-card risk" aria-labelledby="risk-title" aria-busy={busy}>
    <div className="dash-sec-head">
      <h2 id="risk-title" className="dash-h">Risk check</h2>
      <span className="dash-badge" title="Calculated by fixed rules from your own positions and prices">Rule-based</span>
    </div>
    {children}
  </section>
);

type MeterProps = { score: number | null; level: RiskLevel; loading: boolean };

// the marker sits at the score along four equal steps (the gaps between them are taken out of the width)
const Meter = ({ score, level, loading }: MeterProps) => {
  const shown = loading || score === null ? null : score;
  const step = shown === null ? 0 : Math.min(LEVELS.length - 1, Math.floor(shown / SEGMENT));
  const left = shown === null ? '0%' : `calc((100% - 3 * var(--sp-1)) / ${LEVELS.length} * ${shown / SEGMENT} + var(--sp-1) * ${step})`;
  const name = LEVELS.find((l) => l.id === level)?.label;
  const text = shown === null ? (loading ? 'Loading' : 'Not available') : `${name} risk`;
  return (
    <div className="risk-meter" data-level={shown === null ? 'none' : level}>
      <div className="risk-gauge" role="img" aria-label={shown === null ? 'Risk level not available yet' : `Risk level ${name}, score ${shown} out of 100`}>
        <span className="risk-segs" aria-hidden="true">{LEVELS.map((l) => <i key={l.id} className={l.id === level && shown !== null ? `${l.id} on` : l.id} />)}</span>
        {shown !== null && <i className="risk-marker" style={{ left } as CSSProperties} aria-hidden="true" />}
      </div>
      <p className="risk-read">
        <span className="risk-score">{shown === null ? <span className="dash-na">n/a<span className="sr">, not available</span></span> : <AnimatedNumber value={shown} decimals={0} animateOnView duration={ROLL_MS} />}</span>
        <span className="risk-of" aria-hidden="true">/ 100</span>
        <span className="risk-level">{text}</span>
      </p>
    </div>
  );
};

const FactorBlock = ({ f }: { f: Factor }) => (
  <li className="risk-factor" data-status={f.status}>
    <div className="risk-factor-head">
      <span className="dash-k">{f.title}</span>
      <StatusChip status={f.status} label={f.statusLabel} />
    </div>
    <p className="risk-factor-value">{f.value}</p>
    <p className="risk-rule">{f.rule}</p>
  </li>
);

type IdeasProps = { ideas: Idea[]; screenStatus: 'loading' | 'ready' | 'error' };

const Ideas = ({ ideas, screenStatus }: IdeasProps) => {
  const uid = useId();
  const [open, setOpen] = useState<string | null>(null); // one idea open at a time
  const [shown, setShown] = useState(false); // the whole section folds: closed by default so the card stays short

  const toggleSection = () => {
    if (shown) setOpen(null);
    setShown(!shown);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== 'Escape' || open === null) return;
    e.stopPropagation();
    const id = open;
    setOpen(null);
    document.getElementById(`${uid}-${id}-b`)?.focus();
  };

  return (
    <div className={shown ? 'risk-ideas is-shown' : 'risk-ideas'}>
      <h3 id={`${uid}-h`} className="risk-ideas-h">
        <button type="button" id={`${uid}-t`} className="risk-ideas-toggle" aria-expanded={shown} aria-controls={`${uid}-sec`} onClick={toggleSection}>
          <span className="risk-ideas-name">Ways to reduce this risk (options to look into)</span>
          <span className="risk-ideas-count">{ideas.length} {ideas.length === 1 ? 'idea' : 'ideas'}</span>
          <svg className="risk-ideas-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </button>
      </h3>
      <div id={`${uid}-sec`} className="risk-ideas-sec" role="region" aria-labelledby={`${uid}-t`}>
      <div className="risk-ideas-sec-inner">
      <ul className="risk-idea-list" aria-labelledby={`${uid}-h`} onKeyDown={onKeyDown}>
        {ideas.map((idea) => {
          const on = open === idea.factorId;
          const key = `${uid}-${idea.factorId}`;
          return (
            <li key={idea.factorId} className={on ? 'risk-idea is-open' : 'risk-idea'}>
              <h4 className="risk-idea-title">
                <button type="button" id={`${key}-b`} className="risk-idea-btn" aria-expanded={on} aria-controls={`${key}-p`} onClick={() => setOpen(on ? null : idea.factorId)}>
                  <span className="risk-idea-name">{idea.title}</span>
                  <StatusChip status={idea.status} label={idea.status === 'alert' ? 'Alert' : 'Watch'} />
                  <svg className="risk-idea-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                </button>
              </h4>
              <div id={`${key}-p`} className="risk-idea-panel" role="region" aria-labelledby={`${key}-b`}>
                <div className="risk-idea-inner">
                  <div className="risk-idea-body">
                    <p className="risk-why">{idea.why}</p>
                    <p className="dash-k">Options to look into</p>
                    <ul className="risk-options">{idea.options.map((o) => <li key={o}>{o}</li>)}</ul>
                    {idea.examples.length > 0 && (
                      <>
                        <p className="dash-k">From our curated screen, not a personal suggestion</p>
                        <ul className="risk-examples">
                          {idea.examples.map((x) => (
                            <li key={x.symbol} className="risk-example">
                              <b>{x.symbol}</b>
                              <span className="dash-muted">{x.name}</span>
                              <span className="risk-example-detail">{x.detail}</span>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                    {idea.examples.length === 0 && screenStatus === 'error' && <p className="dash-note-sm">Examples from our curated screen are not available right now.</p>}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      </div>
      </div>
    </div>
  );
};

const Bones = () => (
  <div className="risk-skel" aria-hidden="true">
    <i className="dash-bone dash-bone-lg" />
    <i className="dash-bone" />
  </div>
);

const RiskBody = ({ rows, evo, positionsStatus, quotesStatus }: RiskCardProps) => {
  const { currency, ratesStatus } = useCurrency();
  const screen = useRecommendations('all'); // one small request, only mounted when there are positions
  const items = screen.data?.items ?? null;
  const kinds = useMemo(() => kindsOf(items), [items]);
  const { series } = evo;
  const baseLoading = positionsStatus === 'loading' || ratesStatus === 'loading' || quotesStatus === 'idle' || quotesStatus === 'loading';
  const historyLoading = evo.status === 'loading' && !series;
  const loading = baseLoading || historyLoading;
  // the series of the range chosen in the evolution card: a kept series stays in use while another range loads
  const history = useMemo<RiskHistory | undefined>(
    () => (series ? { points: series.points, status: 'ready' } : evo.status === 'error' || evo.status === 'loading' ? { points: [], status: evo.status } : undefined),
    [series, evo.status],
  );
  const risk = useMemo(() => portfolioRisk({ rows, displayCurrency: currency, history, kinds }), [rows, currency, history, kinds]);
  const held = useMemo(() => rows.map((r) => r.position.ticker), [rows]);
  const ideas = useMemo(() => ideasFor(risk.factors, items, held), [risk.factors, items, held]);
  const advice = useMemo(() => (loading ? null : adviceInput(risk, rows, evo.shownRange)), [loading, risk, rows, evo.shownRange]);
  const { coverage } = risk;
  const stale = series?.staleSymbols ?? [];

  return (
    <Shell busy={loading}>
      <Meter score={risk.score} level={risk.level} loading={loading} />
      {loading ? (
        <>
          <p className="sr" role="status">Loading your risk check</p>
          <Bones />
        </>
      ) : (
        <p className="risk-summary" role="status">{risk.summary}</p>
      )}

      {!baseLoading && risk.factors.length > 0 && (
        <ul className="risk-factors" aria-label="Risk factors">
          {risk.factors.map((f) => <FactorBlock key={f.id} f={f} />)}
        </ul>
      )}

      <div className="risk-notes">
        {!loading && coverage.historyUsed && series && <p className="dash-note-sm">Volatility and largest drop use the range chosen above ({RANGE_NAME[evo.shownRange]}), without counting money you added.</p>}
        {!loading && stale.length > 0 && <p className="dash-note-sm">No price history for {stale.join(', ')}, so {stale.length === 1 ? 'it is' : 'they are'} left out of volatility and largest drop.</p>}
        {!loading && coverage.stale > 0 && <p className="dash-note-sm">{coverage.stale} {coverage.stale === 1 ? 'position is' : 'positions are'} left out until a live price is available.</p>}
        {!loading && screen.status === 'ready' && coverage.unclassified > 0 && coverage.holdings > 0 && (
          <p className="dash-note-sm">{coverage.unclassified} of your {coverage.holdings} holdings {coverage.unclassified === 1 ? 'is' : 'are'} not in our curated list, so {coverage.unclassified === 1 ? 'it is' : 'they are'} not classed as fund or stock.</p>
        )}
      </div>

      {!loading && ideas.length > 0 && <Ideas ideas={ideas} screenStatus={screen.status} />}
      {!loading && risk.level !== 'unknown' && ideas.length === 0 && <p className="dash-empty-line">No factor is on watch, so there is nothing to look into right now.</p>}

      <RiskAdvice input={advice} blocked={adviceBlockedReason(loading, rows.length, advice)} />

      <p className="risk-disc">
        Informational only. Not financial advice. This does not consider your goals, time horizon or other assets.{' '}
        <Link to="/legal" viewTransition>Legal notice</Link>
      </p>
    </Shell>
  );
};

export const RiskCard = (p: RiskCardProps) => {
  if (p.positionsStatus === 'error') return null; // the positions card already says why
  if (p.positionsStatus === 'ready' && p.rows.length === 0) {
    return (
      <Shell>
        <p className="dash-empty-line">Add a position to see your risk check</p>
      </Shell>
    );
  }
  return <RiskBody {...p} />;
};
