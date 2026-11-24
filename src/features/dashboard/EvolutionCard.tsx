// "Portfolio evolution": the value of the portfolio and the amount invested over 1M to 5Y, as the generic LineChart. The headline above the chart
// shows the value at the scrubbed point (the latest at rest) with its change since the start of the range, so it follows the pointer and the keys.
// Changing the range refetches: the chart keeps the previous lines, dimmed, and morphs to the new ones. Changing the currency morphs without a request.
// Empty with no positions (no request is made), skeleton while the first data loads, a plain message and a retry on error.
import { useMemo, useState } from 'react';
import { Pill } from '../../components/Pill';
import { LineChart } from '../../components/charts/LineChart';
import type { LineSeries } from '../../components/charts/LineChart';
import '../../theme/evolution.css';
import { useCurrency } from './data/CurrencyContext';
import type { Evolution } from './data/usePortfolioHistory';
import type { RowsStatus } from './data/useOwnedRows';
import { chartPoints, fullDate, headlineAt, RANGE_NAME, RANGE_OPTIONS, toLinePoints } from './evolutionMath';
import { RadioGroup } from './RadioGroup';
import { Money, SignedMoney, SignedPct } from './Signed';

type EvolutionCardProps = { evo: Evolution; positionCount: number; positionsStatus: RowsStatus };

const ROLL_MS = 400; // the headline follows the marker, so it rolls faster than a stat
const SERIES: LineSeries[] = [
  { key: 'value', label: 'Value', area: true },
  { key: 'invested', label: 'Invested', color: 'var(--muted)', dashed: true },
];

export const EvolutionCard = ({ evo, positionCount, positionsStatus }: EvolutionCardProps) => {
  const { currency, format } = useCurrency();
  const { range, setRange, series, shownRange, status, refresh } = evo;
  const [active, setActive] = useState<number | null>(null);
  const compact = useMemo(() => new Intl.NumberFormat(undefined, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }), [currency]);
  const points = useMemo(() => chartPoints(series?.points ?? []), [series]);
  const data = useMemo(() => toLinePoints(points, shownRange), [points, shownRange]);
  const head = headlineAt(points, active);
  const loading = status === 'loading' || positionsStatus === 'loading';
  const stale = series?.staleSymbols ?? [];

  if (positionsStatus === 'error') return null; // the positions card already says why

  return (
    <section className="glass-card lg dash-card evo" aria-labelledby="evo-title" aria-busy={loading}>
      <h2 id="evo-title" className="dash-h">Portfolio evolution</h2>
      {positionsStatus === 'ready' && positionCount === 0 ? (
        <p className="dash-empty-line">Add a position to see how your portfolio evolves</p>
      ) : (
        <>
          <RadioGroup label="Time range" value={range} options={RANGE_OPTIONS} onChange={setRange} />
          {status === 'error' ? (
            <div className="dash-empty">
              <p role="alert">Your price history could not be loaded.</p>
              <Pill variant="ghost" size="compact" onClick={refresh}>Try again</Pill>
            </div>
          ) : (
            <>
              <div className="evo-head">
                {head ? (
                  <>
                    <p className="dash-k evo-when">{active === null ? `Latest, ${fullDate(head.t)}` : fullDate(head.t)}</p>
                    <p className="evo-value"><Money amount={head.value} duration={ROLL_MS} /></p>
                    <p className="evo-change">
                      <SignedMoney amount={head.change} animated duration={ROLL_MS} />
                      {head.changePct !== null && <SignedPct value={head.changePct} animated duration={ROLL_MS} />}
                      <span className="dash-muted">since {fullDate(head.since)}</span>
                    </p>
                  </>
                ) : (
                  <>
                    <p className="sr" role="status">{loading ? 'Loading your price history' : 'No price history to show'}</p>
                    {loading && <><i className="dash-bone" aria-hidden="true" /><i className="dash-bone dash-bone-lg" aria-hidden="true" /></>}
                  </>
                )}
              </div>
              <LineChart
                data={data}
                series={SERIES}
                label={`Portfolio value and amount invested over ${RANGE_NAME[shownRange]}`}
                unit={currency}
                height={260}
                loading={loading}
                emptyLabel="No price history to chart yet"
                formatValue={(v) => format(v)}
                formatTick={(v) => compact.format(v)}
                onActiveChange={(i) => setActive(i)}
              />
              {series && series.approximations.length > 0 && <p className="dash-note-sm">{series.approximations.join(' ')}</p>}
              {stale.length > 0 && <p className="dash-note-sm">No price history for {stale.join(', ')}, so {stale.length === 1 ? 'it is' : 'they are'} left out.</p>}
            </>
          )}
        </>
      )}
    </section>
  );
};
