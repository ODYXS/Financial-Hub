// Dev-only /dev/dashboard: the real DashboardView over in-memory fake positions and watchlist (add / edit / delete work, nothing is saved),
// with real quotes through useLiveQuotes. Tree-shaken from production; the marker below is what the build check greps for.
import { useState } from 'react';
import { validatePosition, validateWatchlistTicker } from '../../lib/portfolio';
import type { Position, WatchlistItem } from '../../lib/portfolio';
import { useLiveQuotes } from './data/useLiveQuotes';
import type { MutationResult } from './data/useOwnedRows';
import { DashboardView } from './DashboardView';
import { Select } from '../../components/Select';

const FAKE = 'fh-dev-fake-data-7f3a';
const STAMP = '2025-01-02T00:00:00Z';

const SEED_POSITIONS: Position[] = [
  { id: `${FAKE}-p1`, ticker: 'AAPL', region: 'US', currency: 'USD', quantity: 12, buy_price: 150, buy_date: '2024-03-04', created_at: STAMP },
  { id: `${FAKE}-p2`, ticker: 'MSFT', region: 'US', currency: 'USD', quantity: 5, buy_price: 310.5, buy_date: '2023-11-20', created_at: STAMP },
  { id: `${FAKE}-p3`, ticker: 'MC.PA', region: 'EU', currency: 'EUR', quantity: 4, buy_price: 820, buy_date: '2024-06-10', created_at: STAMP },
  { id: `${FAKE}-p4`, ticker: 'ASML.AS', region: 'EU', currency: 'EUR', quantity: 3, buy_price: 640.25, buy_date: '2024-09-15', created_at: STAMP },
];
const SEED_WATCH: WatchlistItem[] = [
  { id: `${FAKE}-w1`, ticker: 'NVDA', region: 'US', created_at: STAMP },
  { id: `${FAKE}-w2`, ticker: 'SAP.DE', region: 'EU', created_at: STAMP },
];

// Risk check scenarios: quantities sized for the usual prices of these tickers (the weights follow the live quotes, so they are approximate)
const lot = (n: number, ticker: string, quantity: number, buy_price: number, buy_date = '2024-03-04'): Position => {
  const eu = ticker.includes('.');
  return { id: `${FAKE}-s${n}-${ticker}-${buy_date}-${buy_price}`, ticker, region: eu ? 'EU' : 'US', currency: eu ? 'EUR' : 'USD', quantity, buy_price, buy_date, created_at: STAMP };
};
// each scenario is a function: a call at module level would stay in the production bundle even with the page tree-shaken
const SCENARIOS: Record<string, () => Position[]> = {
  seed: () => SEED_POSITIONS,
  balanced: () => [lot(1, 'VT', 50, 100), lot(1, 'CW8.PA', 10, 500), lot(1, 'MSFT', 14, 380), lot(1, 'ASML.AS', 8, 650), lot(1, 'VOO', 11, 480), lot(1, 'MC.PA', 9, 600)],
  one80: () => [lot(2, 'AAPL', 200, 150), lot(2, 'MSFT', 20, 380), lot(2, 'VOO', 3, 480), lot(2, 'CW8.PA', 2, 500)],
  oneRegion: () => [lot(3, 'VT', 20, 100), lot(3, 'VOO', 10, 480), lot(3, 'MSFT', 12, 380), lot(3, 'AAPL', 25, 150), lot(3, 'QQQ', 8, 420)],
  highVol: () => [lot(4, 'NVDA', 30, 90), lot(4, 'TSLA', 25, 200), lot(4, 'AMD', 40, 120), lot(4, 'QQQ', 10, 420)],
  single: () => [lot(5, 'AAPL', 10, 150)],
  // grouping: three lots (a gain, a loss, a small one), two lots, and singles
  lots: () => [
    lot(6, 'AAPL', 12, 150, '2023-03-12'), lot(6, 'TSLA', 6, 210), lot(6, 'AAPL', 5, 260, '2024-09-02'), lot(6, 'MSFT', 4, 300, '2024-01-15'),
    lot(6, 'AAPL', 2.5, 190.4, '2025-02-20'), lot(6, 'MC.PA', 3, 820, '2024-06-10'), lot(6, 'MSFT', 3, 520, '2025-05-05'), lot(6, 'NVDA', 20, 60, '2024-02-01'),
  ],
  empty: () => [],
};
const SCENARIO_OPTIONS = [
  { value: 'seed', label: 'Default' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'one80', label: 'One at 80%' },
  { value: 'oneRegion', label: 'One region' },
  { value: 'highVol', label: 'High volatility' },
  { value: 'single', label: 'Single position' },
  { value: 'lots', label: 'Several lots' },
  { value: 'empty', label: 'Empty' },
];

const FIX = 'Please fix the highlighted fields.';
const OK: MutationResult = { ok: true };

export const DevDashboardPage = () => {
  const [scenario, setScenario] = useState('seed');
  const [positions, setPositions] = useState(SEED_POSITIONS);
  const [watchlist, setWatchlist] = useState(SEED_WATCH);
  const { quotes, status, lastUpdated, refresh } = useLiveQuotes([...positions, ...watchlist].map((i) => i.ticker));
  const newId = () => `${FAKE}-${crypto.randomUUID()}`;

  return (
    <>
      <div className="dash">
        <section className="glass-card lg dash-card" aria-label="Dev scenarios">
          <p className="dash-k">Dev scenario for the risk check (in memory, nothing is saved)</p>
          <Select label="Scenario" value={scenario} options={SCENARIO_OPTIONS} onValueChange={(k) => { setScenario(k); setPositions(SCENARIOS[k]()); }} />
        </section>
      </div>
      <DashboardView
        positions={positions}
        positionsStatus="ready"
        positionsError={null}
        watchlist={watchlist}
        watchlistStatus="ready"
        watchlistError={null}
        quotes={quotes}
        quotesStatus={status}
        lastUpdated={lastUpdated}
        onRefresh={refresh}
        onAddPosition={async (input) => {
          const v = validatePosition(input);
          if (!v.ok) return { ok: false, message: FIX, fieldErrors: v.errors };
          setPositions((cur) => [...cur, { ...v.value, id: newId(), created_at: new Date().toISOString() }]);
          return OK;
        }}
        onUpdatePosition={async (id, input) => {
          const v = validatePosition(input);
          if (!v.ok) return { ok: false, message: FIX, fieldErrors: v.errors };
          setPositions((cur) => cur.map((p) => (p.id === id ? { ...p, ...v.value } : p)));
          return OK;
        }}
        onRemovePosition={async (id) => {
          setPositions((cur) => cur.filter((p) => p.id !== id));
          return OK;
        }}
        onAddWatch={async (raw) => {
          const v = validateWatchlistTicker(raw);
          if (!v.ok) return { ok: false, message: FIX, fieldErrors: v.errors };
          if (watchlist.some((w) => w.ticker === v.value.ticker)) return { ok: false, message: 'That entry already exists.' };
          setWatchlist((cur) => [...cur, { ...v.value, id: newId(), created_at: new Date().toISOString() }]);
          return OK;
        }}
        onRemoveWatch={async (id) => {
          setWatchlist((cur) => cur.filter((w) => w.id !== id));
          return OK;
        }}
      />
    </>
  );
};
