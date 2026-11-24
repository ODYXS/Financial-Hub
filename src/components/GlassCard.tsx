// Kit glass card: eyebrow (small caps label), display (the headline, an h1 by default), lede (muted text), then any actions.
import type { ReactNode } from 'react';

type GlassCardProps = {
  eyebrow?: string;
  display: ReactNode; // e.g. <><b>Bold</b> <span className="lite"><em>accent</em> light</span></>
  lede?: ReactNode;
  as?: 'h1' | 'h2';
  className?: string;
  children?: ReactNode;
};

export const GlassCard = ({ eyebrow, display, lede, as: Heading = 'h1', className, children }: GlassCardProps) => (
  <section className={['glass-card', 'lg', 'page-head', className].filter(Boolean).join(' ')}>
    {eyebrow && (
      <p className="eyebrow">
        <i aria-hidden="true" />
        <span>{eyebrow}</span>
      </p>
    )}
    <Heading className="display">{display}</Heading>
    {lede && <p className="lede">{lede}</p>}
    {children}
  </section>
);
