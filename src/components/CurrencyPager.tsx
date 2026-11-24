// Currency pager: arrows around a window of five currencies, three pages of five. The window is a belt that slides by one page,
// a spring-sliding mark sits on the chosen currency, and arrow keys move the choice across pages. Reduced motion: it all jumps.
import { useEffect, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { useCurrency } from '../features/dashboard/data/CurrencyContext';
import { CURRENCIES, CURRENCY_PAGE_SIZE, clampCurrencyPage, currencyPageCount, currencyPageOf } from '../lib/currency';
import './CurrencyPager.css';

const LAST = CURRENCIES.length - 1;

const Chevron = ({ dir }: { dir: 'left' | 'right' }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={dir === 'left' ? 'm15 5-7 7 7 7' : 'm9 5 7 7-7 7'} /></svg>
);

export const CurrencyPager = () => {
  const { currency, setCurrency } = useCurrency();
  const selected = Math.max(0, CURRENCIES.findIndex((c) => c.code === currency));
  const [page, setPage] = useState(() => currencyPageOf(currency));
  const pages = currencyPageCount();

  // a change made elsewhere (the saved choice arriving) brings its page into view
  useEffect(() => setPage(currencyPageOf(currency)), [currency]);

  const pick = (i: number) => {
    setCurrency(CURRENCIES[i].code);
    setPage(currencyPageOf(CURRENCIES[i].code));
  };
  const turn = (step: number) => setPage(clampCurrencyPage(page + step));

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const from = Number((e.target as HTMLElement).closest<HTMLElement>('[role="radio"]')?.dataset.i ?? selected);
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? LAST : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? from + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? from - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const next = Math.min(Math.max(to, 0), LAST);
    pick(next);
    // preventScroll: the window clips its belt, and a focus scroll would shove the belt sideways
    e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus({ preventScroll: true });
  };

  // one tab stop: the chosen currency, or the first one in view when the chosen one is on another page
  const tabStop = currencyPageOf(CURRENCIES[selected].code) === page ? selected : page * CURRENCY_PAGE_SIZE;

  return (
    <div className="ccy-pager dock lg">
      <button type="button" className="ccy-arrow" aria-label="Previous currencies" aria-disabled={page === 0 || undefined} onClick={() => page > 0 && turn(-1)}>
        <Chevron dir="left" />
      </button>
      <div className="ccy-window" role="radiogroup" aria-label="Currency" onKeyDown={onKeyDown}>
        <div className="ccy-belt" style={{ '--p': page, '--pages': pages, '--n': CURRENCIES.length } as CSSProperties}>
          <span className="ccy-mark" style={{ '--i': selected } as CSSProperties} aria-hidden="true" />
          {CURRENCIES.map((c, i) => {
            const inView = currencyPageOf(c.code) === page;
            return (
              <button key={c.code} type="button" role="radio" className="ccy-slot" data-i={i} aria-checked={i === selected} aria-hidden={inView ? undefined : true}
                tabIndex={i === tabStop ? 0 : -1} onClick={() => pick(i)}>
                <span className="ccy-sym">{c.symbol}</span>
                <span className="ccy-code">{c.code}</span>
              </button>
            );
          })}
        </div>
      </div>
      <button type="button" className="ccy-arrow" aria-label="Next currencies" aria-disabled={page === pages - 1 || undefined} onClick={() => page < pages - 1 && turn(1)}>
        <Chevron dir="right" />
      </button>
    </div>
  );
};
