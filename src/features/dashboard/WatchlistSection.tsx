// Watchlist: inline add form (ticker only, checked against the market before it is added), live price and day change per item, remove button,
// empty state. Separate from positions. The ticker field suggests matches while typing and each row shows the company name.
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Pill } from '../../components/Pill';
import { Sparkline } from '../../components/charts/Sparkline';
import type { Quote, SearchResult } from '../../lib/apiTypes';
import { validateWatchlistTicker } from '../../lib/portfolio';
import type { WatchlistItem } from '../../lib/portfolio';
import { safeMoney } from './dashboardMath';
import { useCurrency } from './data/CurrencyContext';
import { useMarketCheck } from './data/useMarketCheck';
import { seedName, useNames } from './data/useNames';
import type { MutationResult, RowsStatus } from './data/useOwnedRows';
import { useSymbolHistory } from './data/usePortfolioHistory';
import { SEARCH_MAX } from './data/useSymbolSearch';
import { changeTone, trendTone } from './evolutionMath';
import { NOT_FOUND_MESSAGE, OFFLINE_MESSAGE } from './marketCheck';
import { previewHint, Spin } from './MarketHint';
import { SignedPct } from './Signed';
import { TickerCombobox } from './TickerCombobox';

type WatchlistSectionProps = {
  items: WatchlistItem[];
  quotes: Record<string, Quote>;
  status: RowsStatus;
  error: string | null;
  onAdd: (ticker: string) => Promise<MutationResult>;
  onRemove: (id: string) => Promise<MutationResult>;
};

export const WatchlistSection = ({ items, quotes, status, error, onAdd, onRemove }: WatchlistSectionProps) => {
  const { format } = useCurrency();
  const [ticker, setTicker] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // 'check' (asking the market), 'add' or the id being removed
  const [listOpen, setListOpen] = useState(false); // the suggestion panel is on screen: the preview line waits
  const { lookup, preview, onBlur } = useMarketCheck(ticker);
  const names = useNames([...items.map((i) => i.ticker), ...(preview !== null && preview !== 'checking' && preview.kind === 'found' ? [ticker] : [])]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // one month of closes for the row sparklines: one request, no polling; a failure just leaves the sparklines out
  const { histories } = useSymbolHistory(status === 'ready' ? items.map((i) => i.ticker) : [], '1m');

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setProblem(null);
    const v = validateWatchlistTicker(ticker);
    if (!v.ok) return setProblem(v.errors.ticker);
    setBusy('check');
    const found = await lookup(v.value.ticker);
    if (!alive.current) return;
    if (found.kind !== 'found') {
      setBusy(null);
      return setProblem(found.kind === 'failed' ? OFFLINE_MESSAGE : NOT_FOUND_MESSAGE);
    }
    setBusy('add');
    const result = await onAdd(ticker);
    setBusy(null);
    if (result.ok) setTicker('');
    else setProblem(result.fieldErrors?.ticker ?? result.message);
  };

  const { node: hint, bad } = problem || listOpen ? { node: null, bad: false } : previewHint(preview, names[ticker.trim().toUpperCase()]);

  const pickSuggestion = (r: SearchResult) => {
    seedName(r.symbol, r.name);
    setTicker(r.symbol);
    setProblem(null);
  };

  const remove = async (id: string) => {
    if (busy) return;
    setBusy(id);
    setProblem(null);
    const result = await onRemove(id);
    setBusy(null);
    if (!result.ok) setProblem(result.message);
  };

  return (
    <section className="glass-card lg dash-card" aria-labelledby="watch-title">
      <h2 id="watch-title" className="dash-h">Watchlist</h2>
      <form className="dash-watch-form" noValidate onSubmit={(e) => void add(e)}>
        <div className="dash-field">
          <label htmlFor="watch-ticker" className="sr">Ticker to watch</label>
          <TickerCombobox id="watch-ticker" value={ticker} readOnly={busy === 'add' || busy === 'check'} maxLength={SEARCH_MAX} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="Ticker or company name"
            aria-invalid={problem ? true : undefined} aria-describedby={[problem && 'watch-err', 'watch-hint'].filter(Boolean).join(' ')} onChange={(v) => { setTicker(v); setProblem(null); }} onPick={pickSuggestion} onOpenChange={setListOpen} onBlur={onBlur} />
        </div>
        <Pill variant="primary" type="submit" disabled={busy !== null}>{busy === 'check' ? 'Checking...' : 'Add'}</Pill>
      </form>
      <p id="watch-hint" className={`dash-hint${bad ? ' bad' : ''}`} role="status">{busy === 'check' ? <><Spin />Checking the market</> : hint}</p>
      {problem && <p id="watch-err" className="dash-err" role="alert">{problem}</p>}

      {status === 'loading' && <div className="dash-skel-list" role="status" aria-busy="true" aria-label="Loading watchlist"><i /><i /></div>}
      {status === 'error' && <p className="dash-err" role="alert">{error ?? 'Could not load your watchlist.'}</p>}
      {status === 'ready' && items.length === 0 && <p className="dash-empty-line">Nothing on your watchlist yet. Add a ticker to follow its price.</p>}
      {status === 'ready' && items.length > 0 && (
        <ul className="dash-watch">
          {items.map((item) => {
            const q = quotes[item.ticker];
            const closes = histories[item.ticker.toUpperCase()]?.points.map((pt) => pt.c);
            return (
              <li key={item.id} className="dash-watch-row">
                <span className="dash-watch-name">
                  <b>{item.ticker}</b> <span className="dash-badge">{item.region}</span>
                  {names[item.ticker.toUpperCase()] && <span className="dash-note-sm dash-name">{names[item.ticker.toUpperCase()]}</span>}
                </span>
                <span>{q ? safeMoney(format, q.price, q.currency) : <span className="dash-na">&mdash;<span className="sr"> no live price</span></span>}</span>
                <span>{q ? <SignedPct value={q.changePct} /> : null}</span>
                {closes && closes.length > 1 && (
                  <span className="dash-watch-spark" aria-hidden="true">
                    <Sparkline data={closes} label={`${item.ticker} over the last month`} tone={q ? changeTone(q.changePct) : trendTone(closes)} width={72} height={24} area={false} interactive={false} />
                  </span>
                )}
                <button className="dash-icon" type="button" aria-label={`Remove ${item.ticker} from watchlist`} aria-disabled={busy !== null || undefined} onClick={() => void remove(item.id)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
