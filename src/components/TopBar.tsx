// Top bar: logo | five equal nav links with one liquid highlight | tools (Night / Day switch, Sign in slot). Under 900px the links move into a Menu sheet
// that morphs out of the Menu button and back into it.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent, ReactNode, RefObject } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Logo, Wordmark } from './Logo';
import { useLiquidIndicator } from './LiquidTabs';
import { Pill } from './Pill';

const NAV = [
  ['/', 'Discover'],
  ['/dashboard', 'Dashboard'],
  ['/savings', 'Savings'],
  ['/newsletter', 'Newsletter'],
  ['/legal', 'Legal'],
] as const;

// Stand-in until the auth feature passes its own control through TopBar's `signIn` prop.
export const SignInPlaceholder = () => (
  <Pill variant="ghost" size="compact" disabled>
    Sign in
  </Pill>
);

// design.js wires only switches that exist at page load, so React-rendered ones are built with mountMood.
const ModeSwitch = () => {
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const seg = host.current && window.mountMood(host.current);
    return () => seg?.remove();
  }, []);
  return <span ref={host} className="mode-host" />;
};

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

type SheetProps = {
  open: boolean; // false while the sheet shrinks back into the button
  opener: RefObject<HTMLButtonElement | null>;
  pathname: string;
  signIn: ReactNode;
  onClose: () => void; // starts the close (reverse) animation
  onLeave: () => void; // unmounts at once (the bar became wide)
  onGone: () => void; // the close animation ended
};

const MenuSheet = ({ open, opener, pathname, signIn, onClose, onLeave, onGone }: SheetProps) => {
  const ov = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const anims = useRef<Animation[]>([]);
  const busy = useRef<(on: boolean) => void>(() => {});

  // Open: the glass grows from the button's rect to its own (position, size, radius), the scrim blurs in, the content rises once the glass is
  // mostly open. All four animations share one timeline, so close and an interrupted open/close are just reverse(): it continues from where
  // the animation is now (no jump) and plays content out first, then the glass back into the button.
  useLayoutEffect(() => {
    const [o, b, c, btn] = [ov.current, box.current, body.current, opener.current];
    if (!o || !b || !c || !btn || reduced()) return;
    const cs = getComputedStyle(b);
    const tok = (n: string) => cs.getPropertyValue(n).trim();
    const dur = parseFloat(tok('--dur-2')) * 1000;
    const easing = tok('--ease');
    const to = b.getBoundingClientRect();
    const from = btn.getBoundingClientRect();
    const rad = (r: DOMRect, v: string) => `${Math.min(parseFloat(v) || 0, r.height / 2)}px`;
    const px = (r: DOMRect) => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, marginLeft: '0px' });
    busy.current = (on) => {
      o.toggleAttribute('data-busy', on); // clips the content while the box is smaller than it
      c.style.width = on ? `${to.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)}px` : ''; // content keeps its final layout
    };
    busy.current(true);
    const play = (el: HTMLElement, keyframes: Keyframe[], delay = 0) => el.animate(keyframes, { duration: dur - delay, delay, easing, fill: 'backwards' });
    const glass = play(b, [
      { ...px(from), borderRadius: rad(from, getComputedStyle(btn).borderTopLeftRadius), opacity: 0 },
      { opacity: 1, offset: 0.25 },
      { ...px(to), borderRadius: cs.borderTopLeftRadius, opacity: 1 },
    ]);
    const scrim = play(o, [{ opacity: 0, backdropFilter: 'blur(0px)' }, { opacity: 1, backdropFilter: 'blur(6px)' }]);
    const rise = play(c, [{ opacity: 0, transform: 'translateY(var(--sp-3))' }, { opacity: 1, transform: 'none' }], dur * 0.4);
    anims.current = [glass, scrim, rise];
    glass.onfinish = () => (glass.playbackRate < 0 ? onGone() : busy.current(false));
    return () => { anims.current.forEach((a) => a.cancel()); anims.current = []; busy.current(false); };
  }, [opener, onGone]);

  // open flips: reverse from the current progress
  useEffect(() => {
    const list = anims.current;
    if (!list.length) return open ? undefined : onGone(); // reduced motion or no animation: instant
    if ((list[0].playbackRate > 0) === open) return;
    busy.current(true);
    list.forEach((a) => a.reverse());
  }, [open, onGone]);

  useEffect(() => {
    if (!open) return;
    const el = box.current;
    el?.querySelector<HTMLElement>('[data-close]')?.focus({ preventScroll: true });
    const keys = (e: KeyboardEvent) => {
      if (document.querySelector('.share-ov')) return; // the sign-in dialog opened from this sheet owns the keys (Escape, Tab) while it is open
      if (e.key === 'Escape') return onClose();
      if (e.key !== 'Tab' || !el) return;
      // keep Tab inside the open sheet
      const items = [...el.querySelectorAll<HTMLElement>('a[href],button:not(:disabled)')];
      const [first, last] = [items[0], items[items.length - 1]];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', keys);
    return () => document.removeEventListener('keydown', keys);
  }, [open, onClose]);

  useEffect(() => {
    const wide = matchMedia('(min-width: 900px)');
    wide.addEventListener('change', onLeave);
    return () => wide.removeEventListener('change', onLeave);
  }, [onLeave]);

  return (
    <div ref={ov} className="share-ov menu-sheet" data-closing={open ? undefined : ''} onClick={(e: MouseEvent) => e.target === e.currentTarget && onClose()}>
      <div className="share-box" role="dialog" aria-modal="true" aria-labelledby="menu-title" ref={box}>
        <div className="sheet-body" ref={body}>
          <div className="share-head">
            <b id="menu-title">Menu</b>
            <button className="share-x" type="button" data-close aria-label="Close menu" onClick={onClose}>&times;</button>
          </div>
          <nav className="sheet-nav" aria-label="Main">
            {NAV.map(([to, label]) => (
              <Link key={to} className="share-btn" to={to} viewTransition aria-current={pathname === to ? 'page' : undefined}>{label}</Link>
            ))}
          </nav>
          {signIn}
        </div>
      </div>
    </div>
  );
};

export const TopBar = ({ signIn = <SignInPlaceholder /> }: { signIn?: ReactNode }) => {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false); // what the user wants
  const [shown, setShown] = useState(false); // the sheet is mounted: it stays through the close animation
  const opener = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);
  useLiquidIndicator(nav, pathname, true);
  const leave = useCallback(() => { setOpen(false); setShown(false); }, []);
  const gone = useCallback(() => setShown(false), []);
  const close = useCallback(() => { setOpen(false); opener.current?.focus(); }, []);
  useEffect(() => setOpen(false), [pathname]); // following a link closes the sheet, focus stays with the new page

  return (
    <>
      <header className="topbar lg">
        <div className="lead">
          <Link className="brand" to="/" viewTransition aria-label="ODYXS, home"><Logo /><Wordmark /></Link>
        </div>
        <nav ref={nav} className="topnav lq" aria-label="Main">
          {NAV.map(([to, label]) => (
            <Link key={to} className="nav-i" to={to} viewTransition aria-current={pathname === to ? 'page' : undefined}>{label}</Link>
          ))}
        </nav>
        <div className="tools">
          <ModeSwitch />
          <span className="signin-slot">{signIn}</span>
          {/* a plain button, not Pill: it needs a ref to get focus back when the sheet closes */}
          <button ref={opener} className="pill lg pill-compact menu-btn" type="button" aria-label="Menu" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setOpen(true); setShown(true); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            <span className="menu-t">Menu</span>
          </button>
        </div>
      </header>
      {/* outside the header: its backdrop blur would trap a fixed overlay inside the bar */}
      {shown && <MenuSheet open={open} opener={opener} pathname={pathname} signIn={signIn} onClose={close} onLeave={leave} onGone={gone} />}
    </>
  );
};
