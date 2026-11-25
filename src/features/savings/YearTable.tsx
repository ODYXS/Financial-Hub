// Year-by-year data, the accessible alternative to the chart: a real table from 700px, a list of small cards under it (no sideways scroll at 360px).
// Rows from the PEA simulation also carry shares and cash, which add two columns.
import type { YearRow } from '../../lib/compound';
import { useCurrency } from '../dashboard/data/CurrencyContext';

type Row = YearRow & { shares?: number; cash?: number };

const sharesText = (n: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(n);

export const YearTable = ({ rows, id }: { rows: Row[]; id: string }) => {
  const { format } = useCurrency();
  const pea = rows[0]?.shares !== undefined;
  return (
    <div id={id}>
      <div className="dash-tablewrap">
        <table className="dash-table">
          <caption className="sr">Projected balance by year</caption>
          <thead>
            <tr>
              <th scope="col">Year</th>
              <th scope="col" className="num">Contributed</th>
              <th scope="col" className="num">Growth</th>
              <th scope="col" className="num">Total</th>
              {pea && <th scope="col" className="num">Shares</th>}
              {pea && <th scope="col" className="num">Cash not invested</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.year}>
                <th scope="row">{r.year}</th>
                <td className="num">{format(r.contributed)}</td>
                <td className="num">{format(r.growth)}</td>
                <td className="num">{format(r.balance)}</td>
                {pea && <td className="num">{sharesText(r.shares ?? 0)}</td>}
                {pea && <td className="num">{format(r.cash ?? 0)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="dash-cards">
        {rows.map((r) => (
          <li key={r.year} className="sv-ycard">
            <b>Year {r.year}</b>
            <dl>
              <div><dt>Contributed</dt><dd>{format(r.contributed)}</dd></div>
              <div><dt>Growth</dt><dd>{format(r.growth)}</dd></div>
              <div><dt>Total</dt><dd>{format(r.balance)}</dd></div>
              {pea && <div><dt>Shares</dt><dd>{sharesText(r.shares ?? 0)}</dd></div>}
              {pea && <div><dt>Cash not invested</dt><dd>{format(r.cash ?? 0)}</dd></div>}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
};
