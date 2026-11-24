// The site button: a kit .pill in three variants and two sizes. `to` renders a router Link, `href` a plain <a>, neither a <button>.
import type { ComponentPropsWithoutRef, MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';

type PillBase = {
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'default' | 'compact';
  irid?: boolean; // rainbow rim: ONE hero action per page
  disabled?: boolean;
  current?: boolean; // the page you are on
  className?: string;
  children?: ReactNode;
};

export type PillProps = PillBase &
  Omit<ComponentPropsWithoutRef<'a'> & ComponentPropsWithoutRef<'button'>, keyof PillBase | 'type'> & {
    to?: string;
    type?: 'button' | 'submit' | 'reset';
  };

export const Pill = ({
  variant = 'secondary',
  size = 'default',
  irid = false,
  disabled = false,
  current = false,
  className,
  to,
  href,
  type = 'button',
  onClick,
  children,
  ...rest
}: PillProps) => {
  const cls = ['pill', variant !== 'ghost' && 'lg', variant !== 'secondary' && `pill-${variant}`, size === 'compact' && 'pill-compact', irid && 'irid', className]
    .filter(Boolean)
    .join(' ');
  const state = { 'aria-current': current ? ('page' as const) : undefined, 'aria-disabled': disabled || undefined };
  // a link has no disabled attribute: block the click and the tab stop instead
  const linkProps = {
    ...rest,
    ...state,
    className: cls,
    tabIndex: disabled ? -1 : rest.tabIndex,
    onClick: (e: MouseEvent<HTMLAnchorElement>) => (disabled ? e.preventDefault() : onClick?.(e)),
  };
  if (to !== undefined) return <Link to={to} viewTransition {...linkProps}>{children}</Link>;
  if (href !== undefined) return <a href={href} {...linkProps}>{children}</a>;
  return (
    <button {...rest} {...state} className={cls} type={type} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
};
