// Year-by-year chart: the generic LineChart with two series, Total (area) and Contributed (dashed), x = years. The readout above follows the active
// point (the final year at rest) and rolls its numbers; a negative return says "Loss" there. Changing an input morphs the lines. The data table is the full alternative.
import { useMemo, useState } from 'react';
import type { YearRow } from '../../lib/compound';
import { AnimatedNumber } from '../../components/AnimatedNumber';
import { LineChart } from '../../components/charts/LineChart';
import type { LinePoint, LineSeries } from '../../components/charts/LineChart';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { Money, SignedMoney } from '../dashboard/Signed';

const ROLL_MS = 400; // the readout follows the marker, so it rolls faster than a result tile
const SERIES: LineSeries[] = [
  { key: 'total', label: 'Total', area: true },
  { key: 'contributed', label: 'Contributed', color: 'var(--muted)', dashed: true },
];

type ChartProps = { rows: YearRow[]; name: string };

export const SavingsChart = ({ rows, name }: ChartProps) => {
  const { currency, format } = useCurrency();
  const [picked, setPicked] = useState<number | null>(null); // null = the last year

  const compact = useMemo(() => new Intl.NumberFormat(undefined, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }), [currency]);
  const data = useMemo<LinePoint[]>(() => rows.map((r) => ({ key: r.year, label: `Year ${r.year}`, axisLabel: `Year ${r.year}`, values: { total: r.balance, contributed: r.contributed } })), [rows]);
  const last = rows.length - 1;
  const row = rows[Math.min(picked ?? last, last)];
  const down = rows[last].growth < 0;

  return (
    <div className="sv-chart">
      <dl className="sv-readout">
        <div><dt>Year</dt><dd><AnimatedNumber value={row.year} decimals={0} duration={ROLL_MS} /></dd></div>
        <div><dt>Contributed</dt><dd><Money amount={row.contributed} duration={ROLL_MS} /></dd></div>
        <div><dt>{down ? 'Loss' : 'Growth'}</dt><dd><SignedMoney amount={row.growth} animated duration={ROLL_MS} /></dd></div>
        <div><dt>Total</dt><dd><Money amount={row.balance} duration={ROLL_MS} /></dd></div>
      </dl>
      <LineChart
        data={data}
        series={SERIES}
        label={`${name} projection by year, ${last} years, final value ${format(rows[last].balance)} of which ${format(rows[last].contributed)} contributed`}
        unit={currency}
        height={260}
        fill
        zeroBase
        categoryLabel="Year"
        formatValue={(v) => format(v)}
        formatTick={(v) => compact.format(v)}
        onActiveChange={(i) => setPicked(i)}
      />
    </div>
  );
};
