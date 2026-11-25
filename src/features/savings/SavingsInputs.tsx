// The inputs card: account type (Standard or PEA), currency, index name (or the PEA fund list), amounts, horizon, assumed return and compounding
// frequency. Amounts are typed in the active currency (no conversion; a PEA is always euro). Field errors come from validateInputs and sit under
// each field with aria-invalid and aria-describedby.
import type { ReactNode } from 'react';
import { CurrencyPager } from '../../components/CurrencyPager';
import { PopoverHelp } from '../../components/Popover';
import { Select } from '../../components/Select';
import type { Frequency } from '../../lib/compound';
import { CURRENCIES } from '../../lib/currency';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { RadioGroup } from '../dashboard/RadioGroup';
import '../../theme/cookies.css'; // the on/off switch (.cc-sw) is shared with the cookie panel
import { groupByTier, REF_DATE_TEXT, TIER_LABELS, tickerOf } from './peaFunds';
import type { PricedFund } from './peaFunds';
import { CUSTOM_ASSET, CUSTOM_LABEL_MAX, PRESETS } from './presets';
import type { Account, Draft } from './presets';
import type { PeaPricesStatus } from './usePeaPrices';

const PRESET_OPTIONS = PRESETS.map((p) => ({ value: p.id, label: p.label }));
const FREQUENCY_OPTIONS: readonly { value: Frequency; label: string }[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'annually', label: 'Annually' },
];
const ACCOUNT_OPTIONS: readonly { value: Account; label: string }[] = [
  { value: 'standard', label: 'Standard' },
  { value: 'pea', label: 'PEA' },
];

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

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

const PeaHelp = () => (
  <PopoverHelp label="About the PEA" title="PEA in short">
    <ul className="po-list">
      <li>Deposits are capped at 150,000 EUR for a classic PEA.</li>
      <li>Withdrawing before the end of the 5th year closes the plan (with legal exceptions) and the gains are taxed.</li>
      <li>After 5 years the gains are free of income tax, but social charges still apply. No rate is shown here: check service-public.gouv.fr or your broker.</li>
      <li>The cash account earns nothing and cannot go negative.</li>
      <li>This tool buys whole shares only. If your broker allows fractions, turn the switch on.</li>
    </ul>
    <p>Taxes and fees are not included in the projection.</p>
    <p className="po-note">Informational only. Not financial advice. Check with your broker, rules and fund lists change.</p>
  </PopoverHelp>
);

type SavingsInputsProps = { draft: Draft; errors: Record<string, string>; onChange: (patch: Partial<Draft>) => void; funds: PricedFund[]; priceStatus: PeaPricesStatus };

export const SavingsInputs = ({ draft, errors, onChange, funds, priceStatus }: SavingsInputsProps) => {
  const { currency } = useCurrency();
  const symbol = CURRENCIES.find((c) => c.code === currency)?.symbol ?? currency;
  const pea = draft.account === 'pea';
  const fund = funds.find((f) => f.symbol === draft.asset);
  const assetOptions = [
    ...groupByTier(funds).flatMap((g) => g.funds.map((f) => ({ value: f.symbol, label: `${tickerOf(f.symbol)} · ${f.name} · ${f.price.toFixed(2)} EUR`, group: TIER_LABELS[g.tier] }))),
    { value: CUSTOM_ASSET, label: 'Custom share price' },
  ];
  const details = fund
    ? [fund.index, fund.replication, fund.ter !== null && `TER ${fund.ter.toFixed(2)}%`, fund.verified ? 'Verified PEA-eligible' : 'PEA in its name: confirm with your broker'].filter(Boolean).join(' · ')
    : 'Type the price of one share below. Use it for any other fund, or to test a low, mid or high price.';
  const priceLine =
    priceStatus === 'loading' ? 'Loading live prices...' : !fund ? '' : fund.live && fund.asOf ? `Live price as of ${when(fund.asOf)} (delayed).` : `Reference price from ${REF_DATE_TEXT}, live price unavailable.`;

  return (
    <section className="glass-card lg dash-card" aria-labelledby="sv-in-title">
      <h2 id="sv-in-title" className="dash-h">Your plan</h2>
      <form className="dash-form sv-form" noValidate onSubmit={(e) => e.preventDefault()}>
        <div className="dash-field">
          <div className="dash-lab-row">
            <span className="dash-lab">Account type</span>
            {pea && <PeaHelp />}
          </div>
          <RadioGroup label="Account type" value={draft.account} options={ACCOUNT_OPTIONS} onChange={(account) => onChange({ account })} />
        </div>
        {pea ? (
          <>
            <p className="dash-note-sm sv-hint">A PEA is held in euros, so the currency is fixed to EUR.</p>
            <div className="dash-field">
              <Select label="Fund" value={draft.asset} options={assetOptions} describedBy="sv-asset-hint sv-asset-price" onValueChange={(asset) => onChange({ asset })} />
              <p id="sv-asset-hint" className="dash-note-sm sv-hint">{details}</p>
              <p id="sv-asset-price" className="dash-note-sm sv-hint" role="status">{priceLine}</p>
            </div>
            {!fund && (
              <TextField id="sv-price" label="Price of one share (EUR)" value={draft.customPrice} inputMode="decimal" error={errors.price} onChange={(customPrice) => onChange({ customPrice })} />
            )}
          </>
        ) : (
          <>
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
          </>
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
          <p id="sv-return-hint" className="dash-note-sm sv-hint">
            The expected return is an illustrative assumption you can change. 7% is a neutral starting point, not a forecast.{pea && ' The fund fee is not included in it.'}
          </p>
        </div>
        <div className="dash-field">
          <span className="dash-lab">Compounding frequency</span>
          <RadioGroup label="Compounding frequency" value={draft.frequency} options={FREQUENCY_OPTIONS} onChange={(frequency) => onChange({ frequency })} />
        </div>
        {pea && (
          <div className="sv-switch">
            <button id="sv-fractions" type="button" role="switch" className="cc-sw" aria-checked={draft.fractions} aria-describedby="sv-fractions-hint" onClick={() => onChange({ fractions: !draft.fractions })}><i aria-hidden="true" /></button>
            <label htmlFor="sv-fractions">My broker allows fractions</label>
            <p id="sv-fractions-hint" className="dash-note-sm">Off: only whole shares are bought and the rest waits as cash.</p>
          </div>
        )}
        <p className="dash-muted sv-help">
          The projection runs month by month. The monthly rate comes from your annual return and the frequency, and each contribution is added at the end of its month.
          {pea && " Then whole shares are bought at that month's price; cash earns nothing, as in a PEA."} Fees, taxes and inflation are not included.
        </p>
      </form>
    </section>
  );
};
