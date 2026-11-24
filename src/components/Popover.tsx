// Popover: a non-modal glass panel that opens under its trigger on click (Enter / Space on a button), controlled or not. Escape closes and
// returns focus to the trigger; a press outside or Tab closes. The panel takes focus on open, flips above when there is no room below and
// stays inside the viewport. It is portalled to <body> so no card clips it. Motion is a CSS transition (see theme/popover.css), so a reopen
// during the leave reverses from where it is; the panel is mounted only while open or leaving.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { placePopover } from './popoverMath';

export type TriggerProps = {
  ref: RefObject<HTMLButtonElement>;
  onClick: () => void;
  'aria-expanded': boolean;
  'aria-controls': string;
  'aria-haspopup': 'dialog';
};

type PopoverProps = {
  trigger: (props: TriggerProps) => ReactNode; // spread the props on a <button type="button">
  title: string; // the panel heading; it names the dialog
  children: ReactNode;
  open?: boolean; // controlled when given
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export const Popover = ({ trigger, title, children, open: openProp, defaultOpen = false, onOpenChange }: PopoverProps) => {
  const uid = useId();
  const [panelId, titleId] = [`${uid}-pop`, `${uid}-title`];
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [inner, setInner] = useState(defaultOpen);
  const open = openProp ?? inner;
  const [shown, setShown] = useState(false); // stays true while the leave plays
  const [entered, setEntered] = useState(false); // the panel's resting (visible) state

  const setOpen = (next: boolean) => {
    if (openProp === undefined) setInner(next);
    onOpenChange?.(next);
  };

  const place = () => {
    const [p, b] = [panel.current, btn.current];
    if (!p || !b) return;
    const r = b.getBoundingClientRect();
    const at = placePopover(r, { width: p.offsetWidth, height: p.offsetHeight }, { width: document.documentElement.clientWidth, height: innerHeight });
    p.style.left = `${at.left + scrollX}px`; // page space: the panel then scrolls with its trigger
    p.style.top = `${at.top + scrollY}px`;
    p.style.setProperty('--po-x', `${at.originX}px`);
    p.dataset.side = at.side;
  };

  useLayoutEffect(() => {
    const p = panel.current;
    if (!open) return setEntered(false);
    setShown(true);
    if (!p) return;
    place();
    getComputedStyle(p).opacity; // flush the hidden style so the entry transition starts from it
    setEntered(true);
    p.focus({ preventScroll: true });
  }, [open]);

  // once the leave state is applied: if nothing will transition (never entered, or no motion), unmount now instead of waiting for transitionend
  useEffect(() => {
    const p = panel.current;
    if (open || entered || !p) return;
    const s = getComputedStyle(p);
    if (s.opacity === '0' || parseFloat(s.transitionDuration) === 0) setShown(false);
  }, [open, entered]);

  // listeners exist only while open
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      } else if (e.key === 'Tab') {
        if (panel.current?.contains(e.target as Node)) btn.current?.focus(); // the panel is last in the DOM: Tab carries on from the trigger
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', keys);
    addEventListener('resize', place);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', keys);
      removeEventListener('resize', place);
    };
  });

  return (
    <>
      {trigger({ ref: btn, onClick: () => setOpen(!open), 'aria-expanded': open, 'aria-controls': panelId, 'aria-haspopup': 'dialog' })}
      {(open || shown) &&
        createPortal(
          <div ref={panel} id={panelId} className="po lg" role="dialog" aria-labelledby={titleId} tabIndex={-1} data-open={entered || undefined}
            onTransitionEnd={(e) => e.target === e.currentTarget && e.propertyName === 'opacity' && !open && setShown(false)}>
            <h3 id={titleId} className="po-title">{title}</h3>
            {children}
          </div>,
          document.body,
        )}
    </>
  );
};

type PopoverHelpProps = { label: string; title: string; children: ReactNode };

// the small circle "?" next to a label
export const PopoverHelp = ({ label, title, children }: PopoverHelpProps) => (
  <Popover
    title={title}
    trigger={(props) => (
      <button type="button" className="po-help" aria-label={label} {...props}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9.2 9.3a2.9 2.9 0 1 1 4.3 2.5c-1 .6-1.5 1.1-1.5 2.2" />
          <path d="M12 17.6h.01" />
        </svg>
      </button>
    )}>
    {children}
  </Popover>
);
