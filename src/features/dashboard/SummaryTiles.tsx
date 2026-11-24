// Summary as a stats band: net worth, unrealised gain / loss, day change and the last update with its refresh, in a divided row, then the plain notices.
// While positions, rates or quotes load the band shows skeleton stats. Numbers count up from zero once visible, stat by stat; a small visual per
// stat is drawn from the real totals. Hovering or focusing a stat swaps its detail line for a context line.
// Positions that cannot be valued stay out of every total and are counted in a notice; with nothing valued a stat shows a dash, never a made-up number.
import type { CSSProperties, ReactNode } from 'react';
import { Pill } from '../../components/Pill';
import { Sparkline } from '../../components/charts/Sparkline';
import type { PortfolioSummary } from '../../lib/portfolio';
import { useCurrency } from './data/CurrencyContext';
import type { QuotesStatus } from './data/useLiveQuotes';
import type { RowsStatus } from './data/useOwnedRows';
import { trendTone } from './evolutionMath';
import { Money, SignedMoney, SignedPct } from './Signed';

// trend: the portfolio value over the last month (from the evolution data); without it the net worth stat keeps the cost / gain bar
type SummaryTilesProps = { summary: PortfolioSummary; lastUpdated: Date | null; quotesStatus: QuotesStatus; positionsStatus: RowsStatus; onRefresh: () => void; trend?: number[] | null };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const COUNT_MS = 1600; // the count-up
const STAGGER_MS = 90; // between stats (the CSS rise uses the same step)
const DAY_FULL_PCT = 5; // the day bar is full at a 5% move

const share = (part: number, whole: number) => `${Math.min(100, Math.max(0, (part / whole) * 100))}%`;

type StatProps = { i: number; label: string; children: ReactNode; detail?: ReactNode; context?: string; visual?: ReactNode };

// one stat: term = label, descriptions = figure, detail (swapped for the context line on hover or focus) and the decorative visual
const Stat = ({ i, label, children, detail, context, visual }: StatProps) => (
  <div className="dash-stat" style={{ '--i': i } as CSSProperties} tabIndex={context ? 0 : undefined}>
    <dt>{label}</dt>
    <dd className="dash-stat-num">{children}</dd>
    {(detail || context) && (
      <dd className="dash-stat-lines">
        <span className="dash-stat-detail">{detail}</span>
        {context && <span className="dash-stat-ctx">{context}</span>}
      </dd>
    )}
    {visual && <dd className="dash-vis" aria-hidden="true">{visual}</dd>}
  </div>
);

const SkeletonBand = () => (
  <div className="dash-band dash-band-skel" aria-hidden="true">
    {[0, 1, 2, 3].map((i) => (
      <div key={i} className="dash-stat">
        <i className="dash-bone" />
        <i className="dash-bone dash-bone-lg" />
        <i className="dash-bone dash-bone-sm" />
      </div>
    ))}
  </div>
);

export const SummaryTiles = ({ summary, lastUpdated, quotesStatus, positionsStatus, onRefresh, trend }: SummaryTilesProps) => {
  const { currency, format, rates, ratesStatus } = useCurrency();
  const { rows, staleCount, netWorth, totalCost, totalGain, totalGainPct, dayChange } = summary;
  const valued = rows.length - staleCount > 0;
  const loading = positionsStatus === 'loading' || ratesStatus === 'loading' || (rows.length > 0 && (quotesStatus === 'idle' || quotesStatus === 'loading'));
  const noQuote = rows.filter((r) => r.valuation.stale && r.valuation.reason === 'no-quote').length;
  const other = staleCount - noQuote;
  const none = <span className="dash-na">&mdash;<span className="sr"> not available</span></span>;
  const before = netWorth - dayChange; // value at yesterday's close
  const dayPct = before > 0 ? (dayChange / before) * 100 : null;
  const reveal = { animateOnView: true, duration: COUNT_MS };

  const notes = [
    noQuote > 0 && `${plural(noQuote, 'position has', 'positions have')} no live price yet.`,
    other > 0 && `${plural(other, 'position', 'positions')} could not be shown in ${currency} (missing exchange rate or quote in another currency).`,
    ratesStatus === 'error' && (rates ? 'Exchange rates unavailable, showing last known values.' : 'Exchange rates unavailable. Positions in other currencies cannot be converted.'),
    quotesStatus === 'error' && rows.length > 0 && 'Live prices are unavailable right now.',
  ].filter((n): n is string => Boolean(n));

  // net worth: the last month of the portfolio value when the history is in; until then the cost basis kept and the gain (or loss) on top of it,
  // as shares of the larger of the two
  const base = Math.max(netWorth, totalCost);
  const worthVisual = valued && trend ? (
    <span className="dash-vis-spark"><Sparkline data={trend} label="Net worth over the last month" tone={trendTone(trend)} height={36} interactive={false} /></span>
  ) : valued && base > 0 && (
    <span className="dash-vis-split">
      <i className="kept" style={{ flexBasis: share(Math.min(netWorth, totalCost), base) }} />
      <i className={totalGain >= 0 ? 'gain' : 'loss'} style={{ flexBasis: share(Math.abs(totalGain), base) }} />
    </span>
  );
  // gain / loss: how much of the cost basis it is (full at 100%)
  const gainVisual = valued && totalCost > 0 && (
    <span className="dash-vis-track"><i className={totalGain >= 0 ? 'gain' : 'loss'} style={{ width: share(Math.abs(totalGain), totalCost) }} /></span>
  );
  // day change: from the middle, right when up and left when down, full half at a 5% move
  const dayVisual = valued && dayPct !== null && (
    <span className="dash-vis-track mid"><i className={dayChange >= 0 ? 'gain' : 'loss'} style={{ width: share(Math.min(Math.abs(dayPct), DAY_FULL_PCT), DAY_FULL_PCT * 2) }} /></span>
  );

  return (
    <section aria-label="Portfolio summary" className="dash-summary" aria-busy={loading}>
      {loading ? (
        <>
          <p className="sr" role="status">Loading portfolio summary</p>
          <SkeletonBand />
        </>
      ) : (
        <dl className="dash-band">
          <Stat i={0} label="Net worth" detail={valued && `Across ${plural(rows.length - staleCount, 'position', 'positions')}`} context={valued ? `Cost basis ${format(totalCost)}` : undefined} visual={worthVisual}>
            {valued ? <Money amount={netWorth} {...reveal} delay={0} /> : none}
          </Stat>
          <Stat i={1} label="Unrealised gain / loss" detail={valued && totalGainPct !== null && <SignedPct value={totalGainPct} animated {...reveal} delay={STAGGER_MS} />} context={valued ? 'Since purchase, against cost basis' : undefined} visual={gainVisual}>
            {valued ? <SignedMoney amount={totalGain} animated {...reveal} delay={STAGGER_MS} /> : none}
          </Stat>
          <Stat i={2} label="Day change" detail={valued && dayPct !== null && <SignedPct value={dayPct} animated {...reveal} delay={2 * STAGGER_MS} />} context={valued ? "Day change vs yesterday's close" : undefined} visual={dayVisual}>
            {valued ? <SignedMoney amount={dayChange} animated {...reveal} delay={2 * STAGGER_MS} /> : none}
          </Stat>
          <Stat i={3} label="Updated" detail={<Pill variant="ghost" size="compact" className="pill-flush" onClick={onRefresh}>Refresh</Pill>}>
            {lastUpdated ? <time dateTime={lastUpdated.toISOString()}>{lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time> : 'Not yet'}
          </Stat>
        </dl>
      )}
      {!loading && notes.length > 0 && (
        <div className="dash-notes" role="status">
          {notes.map((n) => <p key={n} className="dash-note">{n}</p>)}
        </div>
      )}
    </section>
  );
};
