// The inputs card: currency, index name, amounts, horizon, assumed return and compounding frequency. Amounts are typed in the active
// currency (no conversion). Field errors come from validateInputs and sit under each field with aria-invalid and aria-describedby.
import type { ReactNode } from 'react';
import { CurrencyPager } from '../../components/CurrencyPager';
import { PopoverHelp } from '../../components/Popover';
import { Select } from '../../components/Select';
import type { Frequency } from '../../lib/compound';
import { CURRENCIES } from '../../lib/currency';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { RadioGroup } from '../dashboard/RadioGroup';
import { CUSTOM_LABEL_MAX, PRESETS } from './presets';
import type { Draft } from './presets';

const PRESET_OPTIONS = PRESETS.map((p) => ({ value: p.id, label: p.label }));
const FREQUENCY_OPTIONS: readonly { value: Frequency; label: string }[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'annually', label: 'Annually' },
];

type TextFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  describedBy?: string; // id of a hint paragraph that sits outside the field
  inputMode?: 'decimal' | 'numeric';
  maxLength?: number;
  labelHint?: ReactNode; // sits inline after the label text (a help button)
};

const TextField = ({ id, label, value, onChange, error, describedBy: hintId, inputMode, maxLength, labelHint }: TextFieldProps) => {
  const describedBy = [hintId, error && `${id}-err`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`dash-field${error ? ' err' : ''}`}>
      {labelHint ? (
        <div className="dash-lab-row">
          <label htmlFor={id}>{label}</label>
          {labelHint}
        </div>
      ) : (
        <label htmlFor={id}>{label}</label>
      )}
      <input id={id} type="text" inputMode={inputMode} value={value} maxLength={maxLength} autoComplete="off" spellCheck={false}
        aria-invalid={error ? true : undefined} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)} />
      {error && <p id={`${id}-err`} className="dash-err">{error}</p>}
    </div>
  );
};

type SavingsInputsProps = { draft: Draft; errors: Record<string, string>; onChange: (patch: Partial<Draft>) => void };

export const SavingsInputs = ({ draft, errors, onChange }: SavingsInputsProps) => {
  const { currency } = useCurrency();
  const symbol = CURRENCIES.find((c) => c.code === currency)?.symbol ?? currency;

  return (
    <section className="glass-card lg dash-card" aria-labelledby="sv-in-title">
      <h2 id="sv-in-title" className="dash-h">Your plan</h2>
      <form className="dash-form sv-form" noValidate onSubmit={(e) => e.preventDefault()}>
        <div className="dash-field">
          <span className="dash-lab">Currency</span>
          <CurrencyPager />
        </div>
        <div className="dash-field">
          <Select label="Index" value={draft.preset} options={PRESET_OPTIONS} describedBy="sv-index-hint" onValueChange={(preset) => onChange({ preset })} />
          <p id="sv-index-hint" className="dash-note-sm sv-hint">The index name is only a label. It does not set the return below.</p>
        </div>
        {draft.preset === 'custom' && (
          <TextField id="sv-custom" label={`Custom name (up to ${CUSTOM_LABEL_MAX} characters)`} value={draft.customLabel} maxLength={CUSTOM_LABEL_MAX} onChange={(customLabel) => onChange({ customLabel })} />
        )}
        <div className="dash-form-row">
          <TextField id="sv-initial" label={`Initial lump sum (${symbol})`} value={draft.initial} inputMode="decimal" error={errors.initial} onChange={(initial) => onChange({ initial })} />
          <TextField id="sv-monthly" label={`Monthly contribution (${symbol})`} value={draft.monthly} inputMode="decimal" error={errors.monthly} onChange={(monthly) => onChange({ monthly })}
            labelHint={
              <PopoverHelp label="About the monthly contribution" title="How much of your salary to invest">
                <p>
                  A widely quoted rule of thumb is to put about 10 to 20% of your net income into savings and investments. The 50/30/20 guideline suggests 20% for
                  savings and investing, 50% for needs and 30% for wants.
                </p>
                <p>The right share depends on your income, debts, emergency fund and goals.</p>
                <p className="po-note">General rule of thumb, not personal advice.</p>
              </PopoverHelp>
            } />
        </div>
        <div className="dash-field">
          <div className="dash-form-row">
            <TextField id="sv-years" label="Time horizon (years)" value={draft.years} inputMode="numeric" error={errors.years} onChange={(years) => onChange({ years })} />
            <TextField id="sv-return" label="Annual return (%)" value={draft.annualReturnPct} inputMode="decimal" error={errors.annualReturnPct}
              describedBy="sv-return-hint" onChange={(annualReturnPct) => onChange({ annualReturnPct })} />
          </div>
          <p id="sv-return-hint" className="dash-note-sm sv-hint">The expected return is an illustrative assumption you can change. 7% is a neutral starting point, not a forecast.</p>
        </div>
        <div className="dash-field">
          <span className="dash-lab">Compounding frequency</span>
          <RadioGroup label="Compounding frequency" value={draft.frequency} options={FREQUENCY_OPTIONS} onChange={(frequency) => onChange({ frequency })} />
        </div>
        <p className="dash-muted sv-help">
          The projection runs month by month. The monthly rate comes from your annual return and the frequency, and each contribution is added at the end of its month.
          Fees, taxes and inflation are not included.
        </p>
      </form>
    </section>
  );
};
