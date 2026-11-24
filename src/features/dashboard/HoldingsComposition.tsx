// Two cards under the positions: Composition (a donut of market value by ticker) and Where your holdings sit (a treemap, Region > holding,
// sized by market value and shaded by unrealised gain %). Both read the same priced holdings in the display currency, so they match the
// summary: positions without a live price stay out. While data loads they show bones like the stats band; with nothing to show, a line.
import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { DonutChart } from '../../components/charts/DonutChart';
import { Treemap } from '../../components/charts/Treemap';
import { CURRENCIES, formatPct } from '../../lib/currency';
import type { PortfolioRow } from '../../lib/portfolio';
import { useCurrency } from './data/CurrencyContext';
import type { QuotesStatus } from './data/useLiveQuotes';
import type { RowsStatus } from './data/useOwnedRows';
import { donutData, holdingsTree, pricedHoldings } from './holdingsMath';

type HoldingsCompositionProps = { rows: PortfolioRow[]; positionsStatus: RowsStatus; quotesStatus: QuotesStatus };

const Bones = ({ what, children }: { what: string; children: ReactNode }) => (
  <>
    <p className="sr" role="status">{`Loading ${what}`}</p>
    <div className="dash-viz-skel" aria-hidden="true">{children}</div>
  </>
);

export const HoldingsComposition = ({ rows, positionsStatus, quotesStatus }: HoldingsCompositionProps) => {
  const { currency, format, ratesStatus } = useCurrency();
  const holdings = useMemo(() => pricedHoldings(rows), [rows]);
  const data = useMemo(() => donutData(holdings), [holdings]);
  const nodes = useMemo(() => holdingsTree(holdings), [holdings]);
  const numberStyle = useMemo(() => ({ currency, decimals: CURRENCIES.find((c) => c.code === currency)?.fractionDigits ?? 2 }), [currency]);
  const loading = positionsStatus === 'loading' || ratesStatus === 'loading' || (rows.length > 0 && (quotesStatus === 'idle' || quotesStatus === 'loading'));
  const left = new Set(rows.map((r) => r.position.ticker)).size - holdings.length; // tickers that could not be valued
  const emptyLabel = rows.length === 0 ? 'Add a position to see your holdings' : 'No live prices yet';

  return (
    <div className="dash-pair">
      <section className="glass-card lg dash-card dash-viz" aria-labelledby="comp-title" aria-busy={loading}>
        <h2 id="comp-title" className="dash-h">Composition</h2>
        <div className="dash-viz-body">
          {loading ? (
            <Bones what="composition"><i className="dash-bone dash-bone-ring" /><i className="dash-bone" /><i className="dash-bone dash-bone-sm" /></Bones>
          ) : (
            <DonutChart data={data} label="Composition by market value" unit={currency} numberStyle={numberStyle} formatValue={format} emptyLabel={emptyLabel} />
          )}
        </div>
        {!loading && left > 0 && <p className="dash-note-sm">{left} {left === 1 ? 'position is' : 'positions are'} left out until a live price is available.</p>}
      </section>

      <section className="glass-card lg dash-card dash-viz" aria-labelledby="map-title" aria-busy={loading}>
        <h2 id="map-title" className="dash-h">Where your holdings sit</h2>
        <div className="dash-viz-body">
          {loading ? (
            <Bones what="holdings map"><i className="dash-bone dash-bone-block" /></Bones>
          ) : (
            <Treemap
              nodes={nodes}
              label="Holdings by region and market value"
              rootLabel="All holdings"
              formatValue={format}
              colorLabel="Unrealised gain"
              formatColor={formatPct}
              emptyLabel={emptyLabel}
            />
          )}
        </div>
      </section>
    </div>
  );
};
