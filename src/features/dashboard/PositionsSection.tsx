// Positions: a table from 700px up, a card list below, add / edit / delete dialogs, empty, loading and error states.
// The company name sits under each ticker once /api/names has answered; until then (or when Yahoo does not know it) the ticker stands alone.
import { useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { Pill } from '../../components/Pill';
import type { Quote } from '../../lib/apiTypes';
import type { PortfolioRow, Position, PositionInput } from '../../lib/portfolio';
import { safeMoney } from './dashboardMath';
import { useCurrency } from './data/CurrencyContext';
import { useNames } from './data/useNames';
import type { MutationResult, RowsStatus } from './data/useOwnedRows';
import { DeleteDialog, PositionDialog } from './PositionDialogs';
import { SignedMoney, SignedPct } from './Signed';

type PositionsSectionProps = {
  rows: PortfolioRow[];
  quotes: Record<string, Quote>;
  status: RowsStatus;
  error: string | null;
  onAdd: (input: PositionInput) => Promise<MutationResult>;
  onUpdate: (id: string, input: PositionInput) => Promise<MutationResult>;
  onRemove: (id: string) => Promise<MutationResult>;
};

type Open = { kind: 'add' | 'edit' | 'delete'; position?: Position; opener: HTMLElement };

const STALE_NOTE = { 'no-quote': 'No live price yet', 'no-rate': 'No exchange rate', 'currency-mismatch': 'Quote in another currency' } as const;

const NA = <span className="dash-na">&mdash;<span className="sr"> not available</span></span>;

const qty = (n: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(n);

const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
const PENCIL = 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4';
const TRASH = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';

export const PositionsSection = ({ rows, quotes, status, error, onAdd, onUpdate, onRemove }: PositionsSectionProps) => {
  const { format } = useCurrency();
  const names = useNames(status === 'ready' ? rows.map((r) => r.position.ticker) : []);
  const [open, setOpen] = useState<Open | null>(null);
  const launch = (kind: Open['kind'], position?: Position) => (e: MouseEvent<HTMLElement>) => setOpen({ kind, position, opener: e.currentTarget });
  const close = () => setOpen(null);
  const dialog = () => {
    if (!open) return null;
    const { kind, position: p, opener } = open;
    if (kind === 'add') return <PositionDialog opener={opener} onSubmit={onAdd} onClose={close} />;
    if (!p) return null;
    if (kind === 'edit') return <PositionDialog position={p} opener={opener} onSubmit={(input) => onUpdate(p.id, input)} onClose={close} />;
    return <DeleteDialog position={p} opener={opener} onConfirm={() => onRemove(p.id)} onClose={close} />;
  };

  const figures = ({ position: p, valuation: v }: PortfolioRow) => {
    const quote = quotes[p.ticker];
    return {
      buy: safeMoney(format, p.buy_price, p.currency),
      price: quote ? safeMoney(format, quote.price, quote.currency) : NA,
      value: v.stale ? NA : format(v.marketValue),
      pct: v.stale || v.gainPct === null ? NA : <SignedPct value={v.gainPct} />,
      gain: v.stale ? NA : <SignedMoney amount={v.gain} />,
      note: v.stale ? STALE_NOTE[v.reason] : null,
    };
  };

  const actions = (p: Position): ReactNode => (
    <span className="dash-row-actions">
      <button className="dash-icon" type="button" aria-label={`Edit ${p.ticker}`} onClick={launch('edit', p)}><Icon d={PENCIL} /></button>
      <button className="dash-icon" type="button" aria-label={`Delete ${p.ticker}`} onClick={launch('delete', p)}><Icon d={TRASH} /></button>
    </span>
  );

  const ticker = (p: Position, note: string | null) => (
    <>
      <b>{p.ticker}</b> <span className="dash-badge">{p.region}</span>
      {names[p.ticker.toUpperCase()] && <span className="dash-note-sm dash-name">{names[p.ticker.toUpperCase()]}</span>}
      {note && <span className="dash-note-sm">{note}</span>}
    </>
  );

  return (
    <section className="glass-card lg dash-card" aria-labelledby="positions-title">
      <div className="dash-sec-head">
        <h2 id="positions-title" className="dash-h">Positions</h2>
        {rows.length > 0 && <Pill variant="primary" size="compact" onClick={launch('add')}>Add position</Pill>}
      </div>

      {status === 'loading' && <div className="dash-skel-list" role="status" aria-busy="true" aria-label="Loading positions"><i /><i /><i /></div>}
      {status === 'error' && <p className="dash-err" role="alert">{error ?? 'Could not load your positions.'}</p>}
      {status === 'ready' && rows.length === 0 && (
        <div className="dash-empty">
          <p>No positions yet. Add what you own to see its value and how it moves.</p>
          <Pill variant="primary" onClick={launch('add')}>Add position</Pill>
        </div>
      )}

      {status === 'ready' && rows.length > 0 && (
        <>
          <div className="dash-tablewrap" role="region" aria-label="Positions table" tabIndex={0}>
            <table className="dash-table">
              <thead>
                <tr>
                  <th scope="col">Ticker</th>
                  <th scope="col" className="num">Quantity</th>
                  <th scope="col" className="num">Buy price</th>
                  <th scope="col" className="num">Price</th>
                  <th scope="col" className="num">Value</th>
                  <th scope="col" className="num">Gain %</th>
                  <th scope="col" className="num">Gain</th>
                  <th scope="col"><span className="sr">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const f = figures(row);
                  return (
                    <tr key={row.position.id}>
                      <th scope="row">{ticker(row.position, f.note)}</th>
                      <td className="num">{qty(row.position.quantity)}</td>
                      <td className="num">{f.buy}</td>
                      <td className="num">{f.price}</td>
                      <td className="num">{f.value}</td>
                      <td className="num">{f.pct}</td>
                      <td className="num">{f.gain}</td>
                      <td className="num">{actions(row.position)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="dash-cards" aria-label="Positions">
            {rows.map((row) => {
              const f = figures(row);
              const stat = (label: string, value: ReactNode) => <div><dt>{label}</dt><dd>{value}</dd></div>;
              return (
                <li key={row.position.id} className="dash-pcard">
                  <div className="dash-pcard-head">
                    <span className="dash-pname">{ticker(row.position, f.note)}</span>
                    {actions(row.position)}
                  </div>
                  <dl>
                    {stat('Quantity', qty(row.position.quantity))}
                    {stat('Buy price', f.buy)}
                    {stat('Price', f.price)}
                    {stat('Value', f.value)}
                    {stat('Gain %', f.pct)}
                    {stat('Gain', f.gain)}
                  </dl>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {dialog()}
    </section>
  );
};
