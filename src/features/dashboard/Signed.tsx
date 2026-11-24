// Gains and losses: always an arrow (stroked SVG) and an explicit sign, never colour alone. Money is in the display currency.
import type { ReactNode } from 'react';
import { AnimatedNumber } from '../../components/AnimatedNumber';
import { CURRENCIES, formatPct } from '../../lib/currency';
import { toneOf } from './dashboardMath';
import type { Tone } from './dashboardMath';
import { useCurrency } from './data/CurrencyContext';

const ARROW: Record<Tone, string> = { gain: 'M12 19V5M5 12l7-7 7 7', loss: 'M12 5v14M19 12l-7 7-7-7', flat: 'M5 12h14' };

export const Signed = ({ tone, children }: { tone: Tone; children: ReactNode }) => (
  <span className={`dash-signed ${tone}`}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ARROW[tone]} /></svg>
    <span>{children}</span>
  </span>
);

// animated: the figure is an odometer (rolls when it changes, optionally counts up on first view); off by default so tables stay plain text
export type Animate = { animated?: boolean; animateOnView?: boolean; duration?: number; delay?: number };

// money in the display currency as an odometer, with the currency's own number of decimals
export const Money = ({ amount, signed, ...anim }: { amount: number; signed?: boolean } & Omit<Animate, 'animated'>) => {
  const { currency } = useCurrency();
  const decimals = CURRENCIES.find((c) => c.code === currency)?.fractionDigits ?? 2;
  return <AnimatedNumber value={amount} currency={currency} decimals={decimals} signDisplay={signed ? 'exceptZero' : undefined} {...anim} />;
};

export const SignedMoney = ({ amount, animated, ...anim }: { amount: number } & Animate) => {
  const { currency, format } = useCurrency();
  const tone = toneOf(amount, CURRENCIES.find((c) => c.code === currency)?.fractionDigits ?? 2);
  if (animated) return <Signed tone={tone}><Money amount={tone === 'flat' ? 0 : amount} signed {...anim} /></Signed>;
  return <Signed tone={tone}>{tone === 'flat' ? format(0) : `${tone === 'gain' ? '+' : ''}${format(amount)}`}</Signed>;
};

// value is already a percent (formatPct adds the + and drops the sign on zero)
export const SignedPct = ({ value, animated, ...anim }: { value: number } & Animate) => {
  const tone = toneOf(value);
  if (animated) return <Signed tone={tone}><AnimatedNumber value={tone === 'flat' ? 0 : value} decimals={2} signDisplay="exceptZero" suffix="%" {...anim} /></Signed>;
  return <Signed tone={tone}>{formatPct(value)}</Signed>;
};
