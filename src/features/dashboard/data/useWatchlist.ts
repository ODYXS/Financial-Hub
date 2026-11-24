// The signed-in user's watchlist_items. add / update take a raw ticker string and validate it before any request.
import { validateWatchlistTicker } from '../../../lib/portfolio';
import type { WatchlistItem } from '../../../lib/portfolio';
import { useOwnedRows } from './useOwnedRows';

export const useWatchlist = () => useOwnedRows<WatchlistItem, string>('watchlist_items', validateWatchlistTicker);
