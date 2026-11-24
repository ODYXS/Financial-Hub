// Expandable card: the whole header is the toggle. Width and height morph together from the box's current measured size to the new
// state's size (see morph.ts); the details are laid out at their open width the whole time so nothing reflows, fade in after the box has
// made room and fade out before it shrinks (CSS in ExpandableCard.css). A click mid-morph reverses from the size it has reached.
// Controlled (`expanded` + `onExpandedChange`) or uncontrolled (`defaultExpanded`). Cards that change in the same commit, like an accordion's
// closing and opening pair, are measured together and then animated together, so they morph in step.
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { cssMs, measure, morph } from './morph';
import type { Size } from './morph';
import './ExpandableCard.css';

type ExpandableCardProps = {
  title: string;
  description?: string;
  children: ReactNode;
  defaultExpanded?: boolean;
  expanded?: boolean; // controlled open state; the parent updates it from onExpandedChange
  onExpandedChange?: (open: boolean) => void;
  width?: string; // collapsed CSS width (default: the parent's --xc-w, else 100%)
  expandedWidth?: string; // open CSS width (default: the parent's --xc-ew, else the collapsed width)
};

type Job = { open: boolean; measure: () => (closing: boolean) => void };
const jobs: Job[] = [];
// Runs once per commit, in a microtask (before paint): every changed card is reset and measured at its CSS end state first, then all start,
// so one card's running animation never skews another's end size. When any card closes, the others wait out its details fade too.
const flush = () => {
  const batch = jobs.splice(0);
  const closing = batch.some((j) => !j.open);
  batch.map((j) => j.measure()).forEach((start) => start(closing));
};

export const ExpandableCard = ({ title, description, children, defaultExpanded = false, expanded, onExpandedChange, width, expandedWidth }: ExpandableCardProps) => {
  const [inner, setInner] = useState(defaultExpanded);
  const open = expanded ?? inner;
  const was = useRef(open);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const run = useRef<Animation | null>(null);
  const from = useRef<Size | null>(null); // size at the moment of the click; null on first paint
  const openWidth = useRef(0); // width the details keep during a morph

  // Measured while the DOM still shows the old state (render runs before the commit), so a running morph is read at the size it has
  // reached, and a card closed by its parent (not by its own click) gets a start size too.
  if (was.current !== open) {
    was.current = open;
    if (root.current) {
      from.current = measure(root.current);
      if (!open && !run.current) openWidth.current = from.current.width;
    }
  }

  const toggle = () => {
    if (expanded === undefined) setInner(!open);
    onExpandedChange?.(!open);
  };

  useLayoutEffect(() => {
    const el = root.current, details = body.current, shell = panel.current;
    if (!el || !details || !shell) return;
    shell.inert = !open; // a collapsed panel is out of the tab order and the accessibility tree
    const start = from.current;
    from.current = null;
    if (!start) return;
    run.current?.cancel();
    run.current = null;
    delete el.dataset.moving;
    details.style.width = '';
    jobs.push({ open, measure: () => {
      const end = measure(el); // the CSS end state, measured with no animation applied
      if (open) openWidth.current = end.width;
      return (closing) => {
        const a = morph(el, start, end, closing ? cssMs(el, '--morph-lead', 200) : 0);
        if (!a) return;
        run.current = a;
        el.dataset.moving = ''; // keeps the panel laid out while the box is between sizes
        details.style.width = `${openWidth.current || end.width}px`;
        const done = () => {
          if (run.current !== a) return;
          run.current = null;
          delete el.dataset.moving;
          details.style.width = '';
        };
        a.onfinish = done;
        a.oncancel = done;
      };
    } });
    if (jobs.length === 1) queueMicrotask(flush);
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape' || !open) return;
    e.stopPropagation();
    toggle();
    head.current?.focus();
  };

  const vars: Record<string, string> = {};
  if (width) vars['--xc-w'] = width;
  if (expandedWidth) vars['--xc-ew'] = expandedWidth;

  return (
    <div ref={root} className={open ? 'xc is-open' : 'xc'} style={vars as CSSProperties} onKeyDown={onKeyDown}>
      <button ref={head} type="button" className="xc-head" id={`${id}-h`} aria-expanded={open} aria-controls={`${id}-p`} onClick={toggle}>
        <span className="xc-text">
          <span className="xc-title">{title}</span>
          {description && <span className="xc-desc">{description}</span>}
        </span>
        <svg className="xc-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      <div ref={panel} className="xc-panel" id={`${id}-p`} role="region" aria-labelledby={`${id}-h`}>
        <div ref={body} className="xc-body">{children}</div>
      </div>
    </div>
  );
};
