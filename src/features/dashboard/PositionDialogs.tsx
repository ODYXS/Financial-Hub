// Add / edit position form and the delete confirmation, both on <Dialog>. Field errors come from validatePosition and sit under each field
// with aria-invalid and aria-describedby; a failed save shows the hook's plain message.
// Saving also checks the market (see marketCheck.ts): the ticker must exist (hard block), and a buy price far from that day's close gets a
// soft warning step with Edit / Save anyway. A convenience for the user, not a security control.
// The ticker field suggests matches while typing (TickerCombobox); a picked suggestion leads the preview line with the company name.
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Pill } from '../../components/Pill';
import { regionOfTicker, validatePosition } from '../../lib/portfolio';
import type { SearchResult } from '../../lib/apiTypes';
import type { Position, PositionInput, Region } from '../../lib/portfolio';
import { localToday } from './dashboardMath';
import { Dialog } from './Dialog';
import { useMarketCheck } from './data/useMarketCheck';
import { seedName, useNames } from './data/useNames';
import { SEARCH_MAX } from './data/useSymbolSearch';
import type { MutationResult } from './data/useOwnedRows';
import { NOT_FOUND_MESSAGE, OFFLINE_MESSAGE, PRICE_NOTE } from './marketCheck';
import { previewHint, Spin } from './MarketHint';
import { RadioGroup } from './RadioGroup';
import { TickerCombobox } from './TickerCombobox';

const MARKETS = [
  { value: 'US', label: 'US' },
  { value: 'EU', label: 'EU' },
] as const;

// hint: a helper line under the input, a live region so it exists even while empty (null); undefined = no line at all
type FieldProps = { id: string; label: string; error?: string; hint?: ReactNode; hintBad?: boolean; children: ReactNode };

const Field = ({ id, label, error, hint, hintBad, children }: FieldProps) => (
  <div className={`dash-field${error ? ' err' : ''}`}>
    <label htmlFor={id}>{label}</label>
    {children}
    {error && <p id={`${id}-err`} className="dash-err">{error}</p>}
    {hint !== undefined && <p id={`${id}-hint`} className={`dash-hint${hintBad ? ' bad' : ''}`} role="status">{hint}</p>}
  </div>
);

const aria = (id: string, error?: string, hint = false) => ({
  id,
  'aria-invalid': error ? true : undefined,
  'aria-describedby': [error && `${id}-err`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined,
});

const FIX = 'Please fix the highlighted fields.';

type PositionDialogProps = {
  position?: Position; // set = edit
  prefill?: { ticker: string; region: Region }; // an add that starts on a ticker (the Add lot button of a group); the keyboard goes to the quantity
  opener: HTMLElement | null;
  onSubmit: (input: PositionInput) => Promise<MutationResult>;
  onClose: () => void;
};

export const PositionDialog = ({ position, prefill, opener, onSubmit, onClose }: PositionDialogProps) => {
  const [ticker, setTicker] = useState(position?.ticker ?? prefill?.ticker ?? '');
  const [region, setRegion] = useState<Region>(position?.region ?? prefill?.region ?? 'US');
  const [picked, setPicked] = useState(false); // once the market is chosen by hand, typing the ticker stops changing it
  const [quantity, setQuantity] = useState(position ? String(position.quantity) : '');
  const [price, setPrice] = useState(position ? String(position.buy_price) : '');
  const [date, setDate] = useState(position?.buy_date ?? localToday());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(false); // asking the market, before anything is saved
  const [missing, setMissing] = useState<string | null>(null); // the ticker the market does not know; its error follows the field
  const [warning, setWarning] = useState<string | null>(null); // set = the soft price warning step replaces the form
  const [listOpen, setListOpen] = useState(false); // the suggestion panel is on screen: the preview line waits
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const returning = useRef(false);
  const alive = useRef(true);
  const { lookup, checkPrice, preview, onBlur } = useMarketCheck(ticker);
  const names = useNames(preview !== null && preview !== 'checking' && preview.kind === 'found' ? [ticker] : []); // only a ticker the market found is worth a name lookup

  // a check still in flight when the dialog closes must not save or show anything
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // after a failed save, put the keyboard on the first field that needs fixing
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  // the warning step takes the keyboard to its heading; Edit puts it back on the price
  useEffect(() => {
    if (warning !== null) heading.current?.focus();
    else if (returning.current) {
      returning.current = false;
      document.getElementById('pos-price')?.focus();
    }
  }, [warning]);

  const changeTicker = (value: string) => {
    setTicker(value);
    const derived = regionOfTicker(value.trim());
    if (!picked && derived) setRegion(derived);
  };

  const pickSuggestion = (r: SearchResult) => {
    seedName(r.symbol, r.name);
    changeTicker(r.symbol);
  };

  const input = (): PositionInput => ({ ticker, region, quantity, buy_price: price, buy_date: date });

  const save = async () => {
    setPending(true);
    const result = await onSubmit(input());
    if (result.ok) return onClose();
    setPending(false);
    setWarning(null); // a failed save is shown on the form
    setErrors(result.fieldErrors ?? {});
    setMessage(result.message);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending || checking) return;
    setMessage(null);
    setErrors({});
    const v = validatePosition(input());
    if (!v.ok) {
      setErrors(v.errors);
      setMessage(FIX);
      return;
    }
    const { ticker: t, buy_price, buy_date } = v.value;
    // an edit that changes none of these keeps what was already accepted
    if (!position || t !== position.ticker || buy_price !== position.buy_price || buy_date !== position.buy_date) {
      setChecking(true);
      const found = await lookup(t);
      if (!alive.current) return;
      if (found.kind !== 'found') {
        setChecking(false);
        if (found.kind === 'failed') setMessage(OFFLINE_MESSAGE);
        else {
          setMissing(t);
          document.getElementById('pos-ticker')?.focus();
        }
        return;
      }
      const text = await checkPrice(t, buy_date, buy_price);
      if (!alive.current) return;
      setChecking(false);
      if (text) return setWarning(text);
    }
    await save();
  };

  const edit = () => {
    returning.current = true;
    setWarning(null);
  };

  const tickerError = errors.ticker ?? (missing !== null && missing === ticker.trim().toUpperCase() ? NOT_FOUND_MESSAGE : undefined);
  const { node: hint, bad } = tickerError || listOpen ? { node: null, bad: false } : previewHint(preview, names[ticker.trim().toUpperCase()]);

  return (
    <Dialog titleId="pos-title" title={position ? `Edit ${position.ticker}` : 'Add position'} opener={opener} busy={pending} onClose={onClose} onEscape={warning !== null ? edit : undefined}>
      {warning !== null ? (
        <div className="dash-warn">
          <div className="dash-warn-box">
            <h3 id="pos-warn-title" className="dash-warn-h" ref={heading} tabIndex={-1} aria-describedby="pos-warn-text">Check this price</h3>
            <p id="pos-warn-text">{warning}</p>
            <p className="dash-hint">{PRICE_NOTE}</p>
          </div>
          <div className="dash-actions">
            <Pill onClick={edit} disabled={pending}>Edit</Pill>
            <Pill variant="primary" onClick={() => void save()} disabled={pending}>{pending ? 'Saving...' : 'Save anyway'}</Pill>
          </div>
        </div>
      ) : (
        <form className="dash-form" ref={form} noValidate onSubmit={(e) => void submit(e)}>
          <Field id="pos-ticker" label="Ticker" error={tickerError} hint={hint} hintBad={bad}>
            <TickerCombobox {...aria('pos-ticker', tickerError, true)} data-autofocus={prefill ? undefined : true} value={ticker} readOnly={pending || checking} maxLength={SEARCH_MAX} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="AAPL, MC.PA or a company name" onChange={changeTicker} onPick={pickSuggestion} onOpenChange={setListOpen} onBlur={onBlur} />
          </Field>
          <div className="dash-field">
            <span className="dash-lab">Market</span>
            <RadioGroup label="Market" value={region} options={MARKETS} describedBy={errors.region ? 'pos-region-err' : undefined} onChange={(r) => { setPicked(true); setRegion(r); }} />
            {errors.region && <p id="pos-region-err" className="dash-err">{errors.region}</p>}
          </div>
          <div className="dash-form-row">
            <Field id="pos-qty" label="Quantity" error={errors.quantity}>
              <input {...aria('pos-qty', errors.quantity)} data-autofocus={prefill ? true : undefined} type="text" inputMode="decimal" value={quantity} readOnly={pending || checking} autoComplete="off" onChange={(e) => setQuantity(e.target.value)} />
            </Field>
            <Field id="pos-price" label="Buy price" error={errors.buy_price}>
              <input {...aria('pos-price', errors.buy_price)} type="text" inputMode="decimal" value={price} readOnly={pending || checking} autoComplete="off" onChange={(e) => setPrice(e.target.value)} />
            </Field>
            <Field id="pos-date" label="Buy date" error={errors.buy_date}>
              <input {...aria('pos-date', errors.buy_date)} type="date" value={date} max={localToday()} readOnly={pending || checking} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </div>
          {message && <p className="dash-err" role="alert">{message}</p>}
          <p className="dash-hint" role="status">{checking && <><Spin />Checking the market</>}</p>
          <div className="dash-actions">
            <Pill onClick={onClose} disabled={pending}>Cancel</Pill>
            <Pill variant="primary" type="submit" disabled={pending || checking}>{pending ? 'Saving...' : checking ? 'Checking...' : 'Save'}</Pill>
          </div>
        </form>
      )}
    </Dialog>
  );
};

type DeleteDialogProps = { position: Position; opener: HTMLElement | null; onConfirm: () => Promise<MutationResult>; onClose: () => void };

export const DeleteDialog = ({ position, opener, onConfirm, onClose }: DeleteDialogProps) => {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const confirm = async () => {
    if (pending) return;
    setPending(true);
    setMessage(null);
    const result = await onConfirm();
    if (result.ok) return onClose();
    setPending(false);
    setMessage(result.message);
  };

  return (
    <Dialog titleId="del-title" title={`Delete ${position.ticker}?`} opener={opener} busy={pending} onClose={onClose}>
      <p>This cannot be undone.</p>
      {message && <p className="dash-err" role="alert">{message}</p>}
      <div className="dash-actions">
        <Pill data-autofocus onClick={onClose} disabled={pending}>Cancel</Pill>
        <Pill variant="primary" onClick={() => void confirm()} disabled={pending}>{pending ? 'Deleting...' : 'Delete'}</Pill>
      </div>
    </Dialog>
  );
};
