// Ticker field with suggestions (ARIA 1.2 combobox): the input keeps focus, the list is a listbox under it (above it when there is no room),
// and typing a ticker by hand works exactly as before. Search comes from data/useSymbolSearch.ts, the key rules from comboKeys.ts.
// The panel lives next to the input, not in a portal, so it stays inside the dialog for screen readers; it is lifted above the card and the
// next fields with z-index (see .cb in theme/dashboard.css).
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ChangeEvent, FocusEvent, InputHTMLAttributes, KeyboardEvent } from 'react';
import type { SearchResult } from '../../lib/apiTypes';
import { comboKey } from './comboKeys';
import type { ComboState } from './comboKeys';
import { isSearchable, normaliseQuery, useSymbolSearch } from './data/useSymbolSearch';
import { Spin } from './MarketHint';

export const SEARCHING_TEXT = 'Searching';
export const EMPTY_TEXT = 'No match. You can still type the exact ticker.';
export const ERROR_TEXT = 'Search is not available right now. You can still type the ticker.';

type TickerComboboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'role'> & {
  value: string;
  onChange: (value: string) => void;
  onPick: (result: SearchResult) => void;
  onOpenChange?: (open: boolean) => void; // true while the suggestion panel is on screen
};

const SHUT: ComboState = { open: false, active: -1 };
const GAP = 8; // between input and panel, same as --sp-2
const EDGE = 12; // spare pixels kept to the screen edge
const MAX_H = 288;
const MIN_H = 120;

export const TickerCombobox = ({ value, onChange, onPick, onOpenChange, onBlur, ...rest }: TickerComboboxProps) => {
  const uid = useId();
  const listId = `${uid}-list`;
  const optId = (i: number) => `${uid}-o${i}`;
  const input = useRef<HTMLInputElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [ui, setUi] = useState<ComboState>(SHUT);
  const [place, setPlace] = useState({ up: false, max: MAX_H });
  const search = useSymbolSearch(value, ui.open);
  const show = ui.open && isSearchable(normaliseQuery(value));
  const options = show && search.status === 'ready' ? search.results : [];
  const info = !show || options.length > 0 ? null : search.status === 'error' ? ERROR_TEXT : search.status === 'ready' ? EMPTY_TEXT : SEARCHING_TEXT;
  const spoken = !show ? '' : options.length > 0 ? `${options.length} suggestion${options.length === 1 ? '' : 's'}` : info;

  useEffect(() => onOpenChange?.(show), [show, onOpenChange]);

  // below the input if the panel fits there or there is more room than above; otherwise above. Reads only refs and the screen size.
  const measure = () => {
    const [el, p] = [input.current, pop.current];
    if (!el || !p) return;
    const r = el.getBoundingClientRect();
    const vv = window.visualViewport;
    const [top, bottom] = vv ? [vv.offsetTop, vv.offsetTop + vv.height] : [0, innerHeight];
    const [below, above] = [bottom - r.bottom - GAP - EDGE, r.top - top - GAP - EDGE];
    const up = Math.min(p.scrollHeight, MAX_H) > below && above > below;
    const max = Math.max(MIN_H, Math.min(MAX_H, up ? above : below));
    setPlace((prev) => (prev.up === up && prev.max === max ? prev : { up, max }));
  };

  useLayoutEffect(() => {
    if (show) measure();
  }, [show, options.length, info]);

  useEffect(() => {
    if (!show) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setUi(SHUT);
    addEventListener('resize', measure);
    document.addEventListener('scroll', measure, true);
    window.visualViewport?.addEventListener('resize', measure);
    document.addEventListener('pointerdown', away);
    return () => {
      removeEventListener('resize', measure);
      document.removeEventListener('scroll', measure, true);
      window.visualViewport?.removeEventListener('resize', measure);
      document.removeEventListener('pointerdown', away);
    };
  }, [show]);

  useEffect(() => {
    if (show && ui.active >= 0) document.getElementById(optId(ui.active))?.scrollIntoView({ block: 'nearest' });
  }, [show, ui.active]);

  const pick = (i: number) => {
    setUi(SHUT);
    onPick(options[i]);
  };

  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    const out = comboKey({ open: show, active: ui.active }, e.key, options.length);
    if (out.state.open !== show || out.state.active !== ui.active) setUi(out.state);
    if (out.consume) {
      e.preventDefault();
      e.stopPropagation(); // Escape must not also close the dialog
    }
    if (out.pick !== null) pick(out.pick);
  };

  return (
    <div className="cb" ref={root} data-open={show || undefined}>
      <input
        {...rest}
        ref={input}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={show}
        aria-controls={show ? listId : undefined}
        aria-activedescendant={show && ui.active >= 0 ? optId(ui.active) : undefined}
        value={value}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          onChange(e.target.value);
          setUi({ open: true, active: -1 });
        }}
        onKeyDown={keys}
        onBlur={(e: FocusEvent<HTMLInputElement>) => {
          setUi(SHUT);
          onBlur?.(e);
        }}
      />
      <span className="sr" role="status">{spoken}</span>
      {show && (
        <div ref={pop} className={place.up ? 'cb-pop up' : 'cb-pop'} style={{ maxHeight: place.max }} onMouseDown={(e) => e.preventDefault()}>
          <ul id={listId} className="cb-list" role="listbox" aria-label="Suggestions">
            {options.map((o, i) => (
              <li key={o.symbol} id={optId(i)} className="cb-opt" role="option" aria-selected={i === ui.active} data-active={i === ui.active || undefined}
                onPointerMove={(e) => e.pointerType === 'mouse' && i !== ui.active && setUi((s) => ({ ...s, active: i }))} onClick={() => pick(i)}>
                <span className="cb-main"><b>{o.symbol}</b><span className="cb-name">{o.name}</span></span>
                <span className="cb-meta">{o.exchange} {'·'} {o.type}</span>
              </li>
            ))}
          </ul>
          {info && <p className="cb-info" aria-hidden="true">{info === SEARCHING_TEXT && <Spin />}{info}</p>}
        </div>
      )}
    </div>
  );
};
