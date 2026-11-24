// Liquid selection pill. useLiquidIndicator moves ONE compact highlight between the items of a host (theme/liquid.css draws it as the host's ::after):
// it measures the target item and writes its box as CSS variables; the CSS glides position and size together with one duration and curve, so the
// pill never stretches past the items it travels between. LiquidTabs is the radiogroup / tablist dock built on it.
import { useLayoutEffect, useRef } from 'react';
import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import { stepIndex } from '../lib/liquid';
import { Pill } from './Pill';
import '../theme/liquid.css';

const SELECTED = '[aria-checked="true"],[aria-selected="true"],[aria-current="page"]';
const HOVER_MS = 70; // the pointer must rest on an item this long before the pill follows it
const LEAVE_MS = 160; // after the pointer leaves the host the pill returns to the selected item

// `key` changes when the selection does. `follow`: the pill also tracks the hovered (hover:hover, with intent) and keyboard-focused item, jumps to a clicked
// one, then rests on the selected one.
export const useLiquidIndicator = (host: RefObject<HTMLElement | null>, key: string, follow = false) => {
  const sync = useRef<(snap?: boolean) => void>(() => {});
  const settle = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    let want: Element | null = null; // the item the pill is sent to; null = the selected one
    let timer = 0;
    let live = true;
    const item = (n: EventTarget | null) => [...el.children].find((c) => c.contains(n as Node)) ?? null;
    const place = (snap = false) => {
      const t = (want ?? el.querySelector(SELECTED)) as HTMLElement | null;
      if (!t || !t.offsetWidth) { delete el.dataset.lq; return; } // nothing selected, or the host is hidden
      if (snap) el.dataset.lq = 'snap'; // jump: no transition for this write (first paint, resize, font load)
      for (const [k, v] of Object.entries({ x: t.offsetLeft, y: t.offsetTop, w: t.offsetWidth, h: t.offsetHeight })) el.style.setProperty(`--lq-${k}`, `${v}px`);
      void el.offsetWidth; // commit the box before the transitions switch on
      el.dataset.lq = 'on';
    };
    const go = (to: Element | null, after = 0) => {
      clearTimeout(timer);
      if (after) timer = window.setTimeout(() => { want = to; place(); }, after);
      else { want = to; place(); }
    };
    sync.current = place;
    settle.current = () => go(null);
    const ro = new ResizeObserver(() => place(true));
    ro.observe(el);
    for (const c of el.children) ro.observe(c);
    void document.fonts?.ready.then(() => live && place(true));
    const off = new AbortController();
    if (follow) {
      const hover = matchMedia('(hover:hover)');
      const on = <E extends Event>(type: string, fn: (e: E) => void) => el.addEventListener(type, fn as EventListener, { signal: off.signal });
      on('pointerover', (e) => { const it = item(e.target); if (hover.matches && it) go(it, it === want ? 0 : HOVER_MS); });
      on('pointerleave', () => go(null, LEAVE_MS));
      on<MouseEvent>('click', (e) => { const it = item(e.target); if (it && e.button === 0 && !(e.ctrlKey || e.metaKey || e.shiftKey)) go(it); });
      on('focusin', (e) => { const it = (e.target as Element).matches(':focus-visible') ? item(e.target) : null; if (it) go(it); });
      on<FocusEvent>('focusout', (e) => { if (!el.contains(e.relatedTarget as Node)) go(null); }); // focus moving to a sibling item: its focusin places the pill
    }
    place(true);
    return () => { live = false; clearTimeout(timer); ro.disconnect(); off.abort(); delete el.dataset.lq; };
  }, [host, follow]);
  useLayoutEffect(() => { settle.current(); }, [key]); // a new selection is the new resting place
};

export type LiquidItem<T extends string> = { value: T; label: ReactNode; id?: string; controls?: string };

type LiquidTabsProps<T extends string> = {
  kind: 'radio' | 'tab'; // radiogroup of radios, or tablist of tabs
  label: string;
  items: readonly LiquidItem<T>[];
  value: T;
  onChange: (value: T) => void;
  describedBy?: string;
  layout?: 'row' | 'split' | 'wrap'; // grids in theme/dashboard.css
  className?: string;
};

// One tab stop (roving tabindex); arrows, Home and End move AND select, focus follows. The dock's grid is in theme/dashboard.css.
export const LiquidTabs = <T extends string>({ kind, label, items, value, onChange, describedBy, layout = 'row', className }: LiquidTabsProps<T>) => {
  const host = useRef<HTMLDivElement>(null);
  const current = Math.max(0, items.findIndex((i) => i.value === value));
  useLiquidIndicator(host, value);
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = stepIndex(e.key, current, items.length);
    if (at < 0) return;
    e.preventDefault();
    onChange(items[at].value);
    (e.currentTarget.children[at] as HTMLElement | undefined)?.focus();
  };
  const cls = ['dock lg lq dash-radio', layout !== 'row' && `dash-radio-${layout}`, className].filter(Boolean).join(' ');
  return (
    <div ref={host} className={cls} role={kind === 'tab' ? 'tablist' : 'radiogroup'} aria-label={label} aria-describedby={describedBy} onKeyDown={move}>
      {items.map((it, i) => (
        <Pill
          key={it.value}
          variant="ghost"
          size="compact"
          role={kind === 'tab' ? 'tab' : 'radio'}
          id={it.id}
          {...(kind === 'tab' ? { 'aria-selected': it.value === value, 'aria-controls': it.controls } : { 'aria-checked': it.value === value })}
          tabIndex={i === current ? 0 : -1}
          onClick={() => onChange(it.value)}
        >
          {it.label}
        </Pill>
      ))}
    </div>
  );
};
