// Add / edit position form and the delete confirmation, both on <Dialog>. Field errors come from validatePosition (via the hook) and sit
// under each field with aria-invalid and aria-describedby; a failed save shows the hook's plain message.
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Pill } from '../../components/Pill';
import { regionOfTicker } from '../../lib/portfolio';
import type { Position, PositionInput, Region } from '../../lib/portfolio';
import { localToday } from './dashboardMath';
import { Dialog } from './Dialog';
import type { MutationResult } from './data/useOwnedRows';
import { RadioGroup } from './RadioGroup';

const MARKETS = [
  { value: 'US', label: 'US' },
  { value: 'EU', label: 'EU' },
] as const;

const Field = ({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) => (
  <div className={`dash-field${error ? ' err' : ''}`}>
    <label htmlFor={id}>{label}</label>
    {children}
    {error && <p id={`${id}-err`} className="dash-err">{error}</p>}
  </div>
);

const aria = (id: string, error?: string) => ({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}-err` : undefined });

type PositionDialogProps = {
  position?: Position; // set = edit
  opener: HTMLElement | null;
  onSubmit: (input: PositionInput) => Promise<MutationResult>;
  onClose: () => void;
};

export const PositionDialog = ({ position, opener, onSubmit, onClose }: PositionDialogProps) => {
  const [ticker, setTicker] = useState(position?.ticker ?? '');
  const [region, setRegion] = useState<Region>(position?.region ?? 'US');
  const [picked, setPicked] = useState(false); // once the market is chosen by hand, typing the ticker stops changing it
  const [quantity, setQuantity] = useState(position ? String(position.quantity) : '');
  const [price, setPrice] = useState(position ? String(position.buy_price) : '');
  const [date, setDate] = useState(position?.buy_date ?? localToday());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  // after a failed save, put the keyboard on the first field that needs fixing
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  const changeTicker = (value: string) => {
    setTicker(value);
    const derived = regionOfTicker(value.trim());
    if (!picked && derived) setRegion(derived);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage(null);
    setErrors({});
    const result = await onSubmit({ ticker, region, quantity, buy_price: price, buy_date: date });
    if (result.ok) return onClose();
    setPending(false);
    setErrors(result.fieldErrors ?? {});
    setMessage(result.message);
  };

  return (
    <Dialog titleId="pos-title" title={position ? `Edit ${position.ticker}` : 'Add position'} opener={opener} busy={pending} onClose={onClose}>
      <form className="dash-form" ref={form} noValidate onSubmit={(e) => void submit(e)}>
        <Field id="pos-ticker" label="Ticker" error={errors.ticker}>
          <input {...aria('pos-ticker', errors.ticker)} data-autofocus type="text" value={ticker} readOnly={pending} maxLength={12} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="AAPL or MC.PA" onChange={(e) => changeTicker(e.target.value)} />
        </Field>
        <div className="dash-field">
          <span className="dash-lab">Market</span>
          <RadioGroup label="Market" value={region} options={MARKETS} describedBy={errors.region ? 'pos-region-err' : undefined} onChange={(r) => { setPicked(true); setRegion(r); }} />
          {errors.region && <p id="pos-region-err" className="dash-err">{errors.region}</p>}
        </div>
        <div className="dash-form-row">
          <Field id="pos-qty" label="Quantity" error={errors.quantity}>
            <input {...aria('pos-qty', errors.quantity)} type="text" inputMode="decimal" value={quantity} readOnly={pending} autoComplete="off" onChange={(e) => setQuantity(e.target.value)} />
          </Field>
          <Field id="pos-price" label="Buy price" error={errors.buy_price}>
            <input {...aria('pos-price', errors.buy_price)} type="text" inputMode="decimal" value={price} readOnly={pending} autoComplete="off" onChange={(e) => setPrice(e.target.value)} />
          </Field>
          <Field id="pos-date" label="Buy date" error={errors.buy_date}>
            <input {...aria('pos-date', errors.buy_date)} type="date" value={date} max={localToday()} readOnly={pending} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        {message && <p className="dash-err" role="alert">{message}</p>}
        <div className="dash-actions">
          <Pill onClick={onClose} disabled={pending}>Cancel</Pill>
          <Pill variant="primary" type="submit" disabled={pending}>{pending ? 'Saving...' : 'Save'}</Pill>
        </div>
      </form>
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
