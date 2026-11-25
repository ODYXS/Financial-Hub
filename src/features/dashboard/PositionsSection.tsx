// Positions: a table from 700px up, a card list below, add / edit / delete dialogs, empty, loading and error states.
// Lots of one ticker fold into one line (positionGroups.ts): folded by default, the chevron shows the lots with their buy dates, and edit / delete
// stay on the lots. The folded state lives in this component's state only, for the session.
// The company name sits under each ticker once /api/names has answered; until then (or when Yahoo does not know it) the ticker stands alone.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { Pill } from '../../components/Pill';
import type { Quote } from '../../lib/apiTypes';
import type { PortfolioRow, Position, PositionInput, Region, Valuation } from '../../lib/portfolio';
import { safeMoney } from './dashboardMath';
import { useCurrency } from './data/CurrencyContext';
import { useNames } from './data/useNames';
import type { MutationResult, RowsStatus } from './data/useOwnedRows';
import { DeleteDialog, PositionDialog } from './PositionDialogs';
import { formatBuyDate, groupPositions } from './positionGroups';
import type { PositionGroup } from './positionGroups';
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

type Open = { kind: 'add' | 'edit' | 'delete'; position?: Position; prefill?: { ticker: string; region: Region }; opener: HTMLElement };

const STALE_NOTE = { 'no-quote': 'No live price yet', 'no-rate': 'No exchange rate', 'currency-mismatch': 'Quote in another currency' } as const;

const NA = <span className="dash-na">&mdash;<span className="sr"> not available</span></span>;

const qty = (n: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(n);

const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
const PENCIL = 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4';
const TRASH = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';
const PLUS = 'M12 5v14M5 12h14';
const CHEVRON = 'M9 6l6 6-6 6';

export const PositionsSection = ({ rows, quotes, status, error, onAdd, onUpdate, onRemove }: PositionsSectionProps) => {
  const { format } = useCurrency();
  const names = useNames(status === 'ready' ? rows.map((r) => r.position.ticker) : []);
  const groups = useMemo(() => groupPositions(rows, quotes, names), [rows, quotes, names]);
  const folding = useMemo(() => groups.filter((g) => g.lots.length > 1), [groups]);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set()); // keys of the unfolded groups; folded is the default
  const [open, setOpen] = useState<Open | null>(null);
  const [note, setNote] = useState(''); // polite announcement for screen readers
  const refocus = useRef<string | null>(null); // id of the lot that takes the keyboard after a delete
  const allOpen = folding.length > 0 && folding.every((g) => expanded.has(g.key));

  // a group that drops to one lot is a plain line again; if it grows back it starts folded
  useEffect(() => {
    setExpanded((cur) => {
      const keep = new Set([...cur].filter((k) => folding.some((g) => g.key === k)));
      return keep.size === cur.size ? cur : keep;
    });
  }, [folding]);

  // after a delete the opener is gone: the next lot (or the one before it) takes the keyboard. Runs after the dialog has put focus back on <main>.
  useEffect(() => {
    if (open || !refocus.current) return;
    const id = refocus.current;
    refocus.current = null;
    [...document.querySelectorAll<HTMLElement>(`[data-edit="${id}"]`)].find((el) => el.offsetParent !== null)?.focus();
  });

  const toggle = (key: string) =>
    setExpanded((cur) => {
      const next = new Set(cur);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const launch = (kind: Open['kind'], position?: Position, prefill?: Open['prefill']) => (e: MouseEvent<HTMLElement>) => {
    setNote('');
    setOpen({ kind, position, prefill, opener: e.currentTarget });
  };
  const close = () => setOpen(null);

  const add = async (input: PositionInput) => {
    const result = await onAdd(input);
    const t = input.ticker.trim().toUpperCase();
    if (result.ok && groups.some((g) => g.ticker === t)) setNote(`Added a lot to ${t}`);
    return result;
  };
  const remove = async (p: Position) => {
    const lots = groups.find((g) => g.lots.some((r) => r.position.id === p.id))?.lots ?? [];
    const at = lots.findIndex((r) => r.position.id === p.id);
    const next = lots.length > 1 ? (lots[at + 1] ?? lots[at - 1]) : undefined;
    const result = await onRemove(p.id);
    if (result.ok && next) refocus.current = next.position.id;
    return result;
  };

  const dialog = () => {
    if (!open) return null;
    const { kind, position: p, prefill, opener } = open;
    if (kind === 'add') return <PositionDialog prefill={prefill} opener={opener} onSubmit={add} onClose={close} />;
    if (!p) return null;
    if (kind === 'edit') return <PositionDialog position={p} opener={opener} onSubmit={(input) => onUpdate(p.id, input)} onClose={close} />;
    return <DeleteDialog position={p} opener={opener} onConfirm={() => remove(p)} onClose={close} />;
  };

  const figures = (ticker: string, v: Valuation, buy: ReactNode) => {
    const quote = quotes[ticker];
    return {
      buy,
      price: quote ? safeMoney(format, quote.price, quote.currency) : NA,
      value: v.stale ? NA : format(v.marketValue),
      pct: v.stale || v.gainPct === null ? NA : <SignedPct value={v.gainPct} />,
      gain: v.stale ? NA : <SignedMoney amount={v.gain} />,
      note: v.stale ? STALE_NOTE[v.reason] : null,
    };
  };
  const lotFigures = ({ position: p, valuation: v }: PortfolioRow) => figures(p.ticker, v, safeMoney(format, p.buy_price, p.currency));
  // the buy price of a group is the weighted average of its lots: "avg" marks it (the word is spoken in full)
  const groupFigures = (g: PositionGroup) =>
    figures(g.ticker, g.valuation, <><span className="dash-avg" aria-hidden="true">avg</span><span className="sr">Average </span>{safeMoney(format, g.avgBuyPrice, g.currency)}</>);
  type Figures = ReturnType<typeof figures>;

  // a lot inside an unfolded group says which one it is; a plain single line keeps its short names
  const actions = (p: Position, inGroup = false): ReactNode => {
    const who = inGroup ? `${p.ticker} lot bought ${formatBuyDate(p.buy_date)}` : p.ticker;
    return (
      <span className="dash-row-actions">
        <button className="dash-icon" type="button" aria-label={`Edit ${who}`} data-edit={p.id} onClick={launch('edit', p)}><Icon d={PENCIL} /></button>
        <button className="dash-icon" type="button" aria-label={`Delete ${who}`} onClick={launch('delete', p)}><Icon d={TRASH} /></button>
      </span>
    );
  };

  // a group line has no edit or delete (those act on lots): add a lot, and the fold button
  const groupActions = (g: PositionGroup, controls: string): ReactNode => {
    const isOpen = expanded.has(g.key);
    return (
      <span className="dash-row-actions">
        <button className="dash-icon" type="button" aria-label={`Add a lot to ${g.ticker}`} onClick={launch('add', undefined, { ticker: g.ticker, region: g.region })}><Icon d={PLUS} /></button>
        <button
          className={`dash-icon dash-chev${isOpen ? ' open' : ''}`}
          type="button"
          aria-expanded={isOpen}
          aria-controls={controls}
          aria-label={isOpen ? `Hide lots of ${g.ticker}` : `Show ${g.lots.length} lots of ${g.ticker}`}
          onClick={() => toggle(g.key)}
        >
          <Icon d={CHEVRON} />
        </button>
      </span>
    );
  };

  const ticker = (t: string, region: Region, stale: string | null, lots = 1) => (
    <>
      <b>{t}</b> <span className="dash-badge">{region}</span>
      {lots > 1 && <> <span className="dash-badge dash-lots-badge">{lots} lots</span></>}
      {names[t.toUpperCase()] && <span className="dash-note-sm dash-name">{names[t.toUpperCase()]}</span>}
      {stale && <span className="dash-note-sm">{stale}</span>}
    </>
  );

  const lotDate = (p: Position) => <><span className="sr">{p.ticker} lot. </span><span className="dash-lot-date">Bought {formatBuyDate(p.buy_date)}</span></>;
  const stat = (label: string, value: ReactNode) => <div><dt>{label}</dt><dd>{value}</dd></div>;
  const stats = (quantity: number, f: Figures) => (
    <dl>
      {stat('Quantity', qty(quantity))}
      {stat('Buy price', f.buy)}
      {stat('Price', f.price)}
      {stat('Value', f.value)}
      {stat('Gain %', f.pct)}
      {stat('Gain', f.gain)}
    </dl>
  );
  const cells = (quantity: number, f: Figures, last: ReactNode) => (
    <>
      <td className="num">{qty(quantity)}</td>
      <td className="num">{f.buy}</td>
      <td className="num">{f.price}</td>
      <td className="num">{f.value}</td>
      <td className="num">{f.pct}</td>
      <td className="num">{f.gain}</td>
      <td className="num">{last}</td>
    </>
  );

  return (
    <section className="glass-card lg dash-card" aria-labelledby="positions-title">
      <div className="dash-sec-head">
        <h2 id="positions-title" className="dash-h">Positions</h2>
        {rows.length > 0 && (
          <div className="dash-head-actions">
            {folding.length > 0 && <Pill size="compact" onClick={() => setExpanded(allOpen ? new Set() : new Set(folding.map((g) => g.key)))}>{allOpen ? 'Fold all' : 'Unfold all'}</Pill>}
            <Pill variant="primary" size="compact" onClick={launch('add')}>Add position</Pill>
          </div>
        )}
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
              {groups.map((g) => {
                if (g.lots.length === 1) {
                  const [row] = g.lots;
                  const f = lotFigures(row);
                  return (
                    <tbody key={g.key}>
                      <tr>
                        <th scope="row">{ticker(g.ticker, g.region, f.note)}</th>
                        {cells(row.position.quantity, f, actions(row.position))}
                      </tr>
                    </tbody>
                  );
                }
                const f = groupFigures(g);
                const id = `lots-t-${g.key}`;
                return (
                  <Fragment key={g.key}>
                    <tbody>
                      <tr>
                        <th scope="row">{ticker(g.ticker, g.region, f.note, g.lots.length)}</th>
                        {cells(g.quantity, f, groupActions(g, id))}
                      </tr>
                    </tbody>
                    {expanded.has(g.key) && (
                      <tbody id={id} className="dash-lotrows">
                        {g.lots.map((row) => (
                          <tr key={row.position.id}>
                            <th scope="row">{lotDate(row.position)}</th>
                            {cells(row.position.quantity, lotFigures(row), actions(row.position, true))}
                          </tr>
                        ))}
                      </tbody>
                    )}
                  </Fragment>
                );
              })}
            </table>
          </div>

          <ul className="dash-cards" aria-label="Positions">
            {groups.map((g) => {
              if (g.lots.length === 1) {
                const [row] = g.lots;
                const f = lotFigures(row);
                return (
                  <li key={g.key} className="dash-pcard">
                    <div className="dash-pcard-head">
                      <span className="dash-pname">{ticker(g.ticker, g.region, f.note)}</span>
                      {actions(row.position)}
                    </div>
                    {stats(row.position.quantity, f)}
                  </li>
                );
              }
              const f = groupFigures(g);
              const id = `lots-c-${g.key}`;
              return (
                <li key={g.key} className="dash-pcard">
                  <div className="dash-pcard-head">
                    <span className="dash-pname">{ticker(g.ticker, g.region, f.note, g.lots.length)}</span>
                    {groupActions(g, id)}
                  </div>
                  {stats(g.quantity, f)}
                  {expanded.has(g.key) && (
                    <div className="dash-lots" id={id}>
                      <ul className="dash-lots-in" aria-label={`Lots of ${g.ticker}`}>
                        {g.lots.map((row) => (
                          <li key={row.position.id} className="dash-lot-card">
                            <div className="dash-pcard-head">
                              <span className="dash-pname">{lotDate(row.position)}</span>
                              {actions(row.position, true)}
                            </div>
                            {stats(row.position.quantity, lotFigures(row))}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      <p className="sr" role="status">{note}</p>
      {dialog()}
    </section>
  );
};
