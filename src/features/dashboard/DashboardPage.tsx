// Wires the real hooks (positions, watchlist, live quotes) into DashboardView. One quotes call covers both lists.
import { useLiveQuotes } from './data/useLiveQuotes';
import { usePositions } from './data/usePositions';
import { useWatchlist } from './data/useWatchlist';
import { DashboardView } from './DashboardView';

export const DashboardPage = () => {
  const positions = usePositions();
  const watchlist = useWatchlist();
  const { quotes, status, lastUpdated, refresh } = useLiveQuotes([...positions.items, ...watchlist.items].map((i) => i.ticker));

  return (
    <DashboardView
      positions={positions.items}
      positionsStatus={positions.status}
      positionsError={positions.error}
      watchlist={watchlist.items}
      watchlistStatus={watchlist.status}
      watchlistError={watchlist.error}
      quotes={quotes}
      quotesStatus={status}
      lastUpdated={lastUpdated}
      onRefresh={refresh}
      onAddPosition={positions.add}
      onUpdatePosition={positions.update}
      onRemovePosition={positions.remove}
      onAddWatch={watchlist.add}
      onRemoveWatch={watchlist.remove}
    />
  );
};
