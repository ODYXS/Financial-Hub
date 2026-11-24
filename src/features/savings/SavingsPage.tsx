// /savings: a compound-growth calculator. Pure client side (no network): inputs in, projection out, recalculated on every change.
// While an input is invalid the last valid result stays on screen, marked "paused", never NaN.
import { useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { AnimatedNumber } from '../../components/AnimatedNumber';
import { GlassCard } from '../../components/GlassCard';
import { Pill } from '../../components/Pill';
import { project, validateInputs } from '../../lib/compound';
import type { ProjectParams } from '../../lib/compound';
import '../../theme/dashboard.css';
import '../../theme/savings.css';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { Money, SignedMoney } from '../dashboard/Signed';
import { SavingsChart } from './SavingsChart';
import { SavingsInputs } from './SavingsInputs';
import { DEFAULT_DRAFT, indexName } from './presets';
import type { Draft } from './presets';
import { YearTable } from './YearTable';

const FREQUENCY_WORD = { monthly: 'monthly', quarterly: 'quarterly', annually: 'annual' } as const;

export const SavingsPage = () => {
  const [draft, setDraft] = useState<Draft>(DEFAULT_DRAFT);
  const [showTable, setShowTable] = useState(false);
  const { format } = useCurrency();

  const { initial, monthly, years, annualReturnPct, frequency } = draft;
  const checked = useMemo(() => validateInputs({ initial, monthly, years, annualReturnPct, frequency }), [initial, monthly, years, annualReturnPct, frequency]);
  const lastGood = useRef<ProjectParams | null>(null); // the DEFAULT_DRAFT is valid, so this is set before the first paint
  if (checked.ok) lastGood.current = checked.value;
  const params = lastGood.current;
  const result = useMemo(() => (params ? project(params) : null), [params]);
  if (!params || !result) return null;

  const share = result.finalValue > 0 ? (result.totalGrowth / result.finalValue) * 100 : null;
  const name = indexName(draft);
  // the longest result figure (growth also carries a sign and an arrow), so the tiles can size their type to fit it
  const chars = Math.max(format(result.finalValue).length, format(result.totalContributed).length, format(Math.abs(result.totalGrowth)).length + 2);

  return (
    <div className="dash sv">
      <GlassCard
        eyebrow="Tools"
        display={<><b>Savings</b> <span className="lite">calculator</span></>}
        lede="See how regular saving and compound growth could add up over time. Change any figure and the result updates at once."
      />
      <p className="dash-note sv-note" role="note">
        Illustrative projection, not a forecast or advice. Real returns vary and are not guaranteed. Fees, taxes and inflation are not included.
      </p>

      <div className="sv-cols">
        <SavingsInputs draft={draft} errors={checked.ok ? {} : checked.errors} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} />

        <section className="glass-card lg dash-card sv-results" aria-labelledby="sv-res-title" data-paused={checked.ok ? undefined : ''} style={{ '--chars': chars } as CSSProperties}>
          <div className="dash-sec-head">
            <h2 id="sv-res-title" className="dash-h">{name} projection</h2>
            <span role="status">{!checked.ok && <span className="dash-badge">Paused: fix the highlighted fields</span>}</span>
          </div>
          <p className="dash-muted sv-sub">
            {params.years} years, {FREQUENCY_WORD[params.frequency]} compounding, {params.annualReturnPct}% a year as an assumption.
          </p>

          <dl className="dash-tiles">
            <div className="dash-tile lg">
              <dt>Final projected value</dt>
              <dd className="dash-big"><Money amount={result.finalValue} /></dd>
            </div>
            <div className="dash-tile lg">
              <dt>Total contributed</dt>
              <dd className="dash-big"><Money amount={result.totalContributed} /></dd>
            </div>
            <div className="dash-tile lg">
              <dt>Total growth</dt>
              <dd className="dash-big"><SignedMoney amount={result.totalGrowth} animated /></dd>
              {share !== null && <dd className="dash-muted"><AnimatedNumber value={share} decimals={1} suffix="%" /> of the final value</dd>}
            </div>
          </dl>

          <section className="sv-panel" aria-labelledby="sv-chart-title">
            <h3 id="sv-chart-title" className="dash-h">Year by year</h3>
            <SavingsChart rows={result.years} name={name} />
            <div>
              <Pill variant="ghost" size="compact" className="pill-flush" aria-expanded={showTable} aria-controls="sv-table" onClick={() => setShowTable((s) => !s)}>
                {showTable ? 'Hide data table' : 'Show data table'}
              </Pill>
            </div>
          </section>
        </section>
      </div>

      {/* outside the two cards so a long table never stretches them apart */}
      {showTable && (
        <section className="glass-card lg dash-card" aria-label="Year by year data">
          <YearTable id="sv-table" rows={result.years} />
        </section>
      )}
    </div>
  );
};
