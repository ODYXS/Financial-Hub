// The dashboard screen as a pure view: data in as props, changes out as callbacks, nothing here talks to Supabase.
// DashboardPage feeds it from the real hooks; the dev route feeds it from memory. Display currency comes from CurrencyProvider.
import { useMemo } from 'react';
import { CurrencyPager } from '../../components/CurrencyPager';
import { GlassCard } from '../../components/GlassCard';
import type { Quote } from '../../lib/apiTypes';
import { summarise } from '../../lib/portfolio';
import type { Position, PositionInput, WatchlistItem } from '../../lib/portfolio';
import '../../theme/dashboard.css';
import { useCurrency } from './data/CurrencyContext';
import type { QuotesStatus } from './data/useLiveQuotes';
import type { MutationResult, RowsStatus } from './data/useOwnedRows';
import { useEvolution } from './data/usePortfolioHistory';
import { EvolutionCard } from './EvolutionCard';
import { lastMonthValues } from './evolutionMath';
import { HoldingsComposition } from './HoldingsComposition';
import { PositionsSection } from './PositionsSection';
import { RecommendationsSection } from './RecommendationsSection';
import { RiskCard } from './RiskCard';
import { SummaryTiles } from './SummaryTiles';
import { WatchlistSection } from './WatchlistSection';

export type DashboardViewProps = {
  positions: Position[];
  positionsStatus: RowsStatus;
  positionsError: string | null;
  watchlist: WatchlistItem[];
  watchlistStatus: RowsStatus;
  watchlistError: string | null;
  quotes: Record<string, Quote>;
  quotesStatus: QuotesStatus;
  lastUpdated: Date | null;
  onRefresh: () => void;
  onAddPosition: (input: PositionInput) => Promise<MutationResult>;
  onUpdatePosition: (id: string, input: PositionInput) => Promise<MutationResult>;
  onRemovePosition: (id: string) => Promise<MutationResult>;
  onAddWatch: (ticker: string) => Promise<MutationResult>;
  onRemoveWatch: (id: string) => Promise<MutationResult>;
};

export const DashboardView = (p: DashboardViewProps) => {
  const { currency, rates } = useCurrency();
  // with no rates only same-currency positions are valued; the rest are counted as excluded
  const summary = useMemo(() => summarise(p.positions, p.quotes, rates ?? {}, currency), [p.positions, p.quotes, rates, currency]);
  // the evolution data feeds both the evolution card and the net worth sparkline, so one history request serves both
  const evo = useEvolution(p.positions);
  const trend = useMemo(() => lastMonthValues(evo.series?.points ?? []), [evo.series]);

  return (
    <div className="dash">
      <GlassCard
        eyebrow="Your space"
        display={<><b>Your</b> <span className="lite">portfolio</span></>}
        lede="Track what you own and what you follow, in the currency you prefer. Prices refresh every minute."
      >
        <div className="dash-ccy">
          <span className="dash-k">Display currency</span>
          <CurrencyPager />
        </div>
      </GlassCard>

      <SummaryTiles summary={summary} lastUpdated={p.lastUpdated} quotesStatus={p.quotesStatus} positionsStatus={p.positionsStatus} onRefresh={p.onRefresh} trend={trend} />

      <EvolutionCard evo={evo} positionCount={p.positions.length} positionsStatus={p.positionsStatus} />

      <RiskCard rows={summary.rows} evo={evo} positionsStatus={p.positionsStatus} quotesStatus={p.quotesStatus} />

      <PositionsSection rows={summary.rows} quotes={p.quotes} status={p.positionsStatus} error={p.positionsError} onAdd={p.onAddPosition} onUpdate={p.onUpdatePosition} onRemove={p.onRemovePosition} />

      <HoldingsComposition rows={summary.rows} positionsStatus={p.positionsStatus} quotesStatus={p.quotesStatus} />

      <div className="dash-duo">
        <WatchlistSection items={p.watchlist} quotes={p.quotes} status={p.watchlistStatus} error={p.watchlistError} onAdd={p.onAddWatch} onRemove={p.onRemoveWatch} />
      </div>

      <RecommendationsSection />
    </div>
  );
};
