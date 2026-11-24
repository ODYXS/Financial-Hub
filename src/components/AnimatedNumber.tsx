// An odometer: every digit is its own column that rolls (up when the number grew, down when it shrank, a small stagger from the right);
// symbols and separators stay still, and columns slide in or out when the digit count changes. animateOnView counts up from zero once
// the number is 60% visible. The full text sits in a visually hidden element and the rolling part is aria-hidden, so nothing is announced.
// Changes that follow the last one within QUICK_MS (a scrubber being dragged) jump with no roll; only a settled change rolls.
// Reduced motion: the final value shows at once. Pure helpers live in animatedNumberLogic.ts.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import './animatedNumber.css';
import { direction, easeOutQuart, makeFormatter, mergeSlots, rollTarget, tokenise, tokensText } from './animatedNumberLogic';
import type { Dir, NumberStyle, Slot } from './animatedNumberLogic';

export type AnimatedNumberProps = NumberStyle & {
  value: number;
  prefix?: string;
  suffix?: string;
  animateOnView?: boolean; // first reveal counts up from zero once 60% visible
  duration?: number; // ms of a roll, or of the count-up
  delay?: number; // ms to wait after the reveal before the count-up starts
  className?: string;
};

const STRIP = Array.from({ length: 30 }, (_, i) => i % 10).join('\n'); // 0-9 three times, one per line
const STAGGER = 30; // ms between neighbouring columns, from the right
const MAX_STAGGER = 240;
const QUICK_MS = 120; // a change this soon after the previous one jumps instead of rolling

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = () => getComputedStyle(document.documentElement).getPropertyValue('--ease').trim() || 'cubic-bezier(.22,1,.36,1)';

// one shared observer for every number waiting to be revealed
const waiting = new Map<Element, () => void>();
let watcher: IntersectionObserver | null = null;
const whenSeen = (el: Element, run: () => void) => {
  if (!('IntersectionObserver' in window)) {
    run();
    return () => undefined;
  }
  watcher ??= new IntersectionObserver(
    (entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      watcher?.unobserve(e.target);
      const fn = waiting.get(e.target);
      waiting.delete(e.target);
      fn?.();
    }),
    { threshold: 0.6 },
  );
  waiting.set(el, run);
  watcher.observe(el);
  return () => {
    waiting.delete(el);
    watcher?.unobserve(el);
  };
};

type SlotViewProps = { slot: Slot; dir: Dir; duration: number; order: number; jump: boolean; onGone: (key: string) => void };

const SlotView = ({ slot, dir, duration, order, jump, onGone }: SlotViewProps) => {
  const box = useRef<HTMLSpanElement>(null);
  const strip = useRef<HTMLSpanElement>(null);
  const digit = slot.kind === 'digit' ? slot.digit : -1;
  const last = useRef(digit);

  // a new column or separator grows in from zero width
  useLayoutEffect(() => {
    const node = box.current;
    if (!node || !slot.fresh || jump || reduced()) return;
    node.style.overflow = 'hidden';
    const a = node.animate({ width: ['0px', `${node.offsetWidth}px`], opacity: [0, 1] }, { duration: duration * 0.7, easing: ease() });
    a.onfinish = a.oncancel = () => (node.style.overflow = '');
    return () => a.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the slot mounts
  }, []);

  // a gone column or separator shrinks away, then leaves the list
  useLayoutEffect(() => {
    const node = box.current;
    if (!slot.exiting || !node) return;
    node.style.overflow = 'hidden';
    const a = node.animate({ width: [`${node.offsetWidth}px`, '0px'], opacity: [1, 0] }, { duration: duration * 0.7, easing: ease(), fill: 'forwards' });
    a.onfinish = () => onGone(slot.key);
    return () => a.cancel();
  }, [slot.exiting, slot.key, duration, onGone]);

  // a changed digit rolls from where the strip is now (also mid-roll) to the new digit, the way the whole number moved
  useLayoutEffect(() => {
    const from = last.current;
    last.current = digit;
    const node = strip.current;
    if (!node || from === digit || digit < 0) return;
    const running = node.getAnimations();
    if (reduced() || jump) return running.forEach((a) => a.cancel()); // the strip's own transform already shows the new digit
    const line = node.offsetHeight / 30;
    const start = running.length ? new DOMMatrix(getComputedStyle(node).transform).m42 : -(10 + from) * line;
    running.forEach((a) => a.cancel());
    const to = -rollTarget(from, digit, dir) * line;
    node.animate({ transform: [`translateY(${start}px)`, `translateY(${to}px)`] }, { duration, delay: Math.min(order * STAGGER, MAX_STAGGER), easing: ease(), fill: 'backwards' });
  }, [digit, dir, duration, order, jump]);

  if (slot.kind === 'text') return <span ref={box} className="an-slot">{slot.text}</span>;
  return (
    <span ref={box} className="an-slot an-col">
      <span ref={strip} className="an-strip" style={{ transform: `translateY(${-(10 + slot.digit) * (100 / 30)}%)` }}>{STRIP}</span>
    </span>
  );
};

export const AnimatedNumber = ({ value, prefix, suffix, animateOnView = false, duration = 800, delay = 0, className, currency, decimals, signDisplay, compact, locale }: AnimatedNumberProps) => {
  const fmt = useMemo(() => makeFormatter({ currency, decimals, signDisplay, compact, locale }), [currency, decimals, signDisplay, compact, locale]);
  const tokens = useMemo(() => tokenise(fmt.formatToParts(value), prefix, suffix), [fmt, value, prefix, suffix]);
  const text = tokensText(tokens);
  const root = useRef<HTMLSpanElement>(null);
  const live = useRef<HTMLSpanElement>(null);
  // wait: zeros until visible, count: the text counts up, roll: the odometer columns
  const [mode, setMode] = useState<'wait' | 'count' | 'roll'>(() => (animateOnView && !reduced() ? 'wait' : 'roll'));
  const [slots, setSlots] = useState<Slot[]>(tokens);
  const [seen, setSeen] = useState({ tokens, value, jump: false });
  const changedAt = useRef(-Infinity); // when the tokens last changed (set after commit, so a StrictMode double render reads the same value)
  const [dir, setDir] = useState<Dir>(0);

  // new tokens: work out the slots and the direction while rendering, so the columns get both in the same pass
  if (seen.tokens !== tokens) {
    const jump = performance.now() - changedAt.current < QUICK_MS;
    setSeen({ tokens, value, jump });
    setDir(direction(seen.value, value));
    setSlots((s) => (mode === 'roll' ? mergeSlots(s, tokens, !reduced() && !jump) : tokens));
  }
  useLayoutEffect(() => { changedAt.current = performance.now(); }, [tokens]);

  useEffect(() => {
    if (mode === 'count') setMode('roll'); // a new value ends a count-up in progress
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps -- only a value change

  useEffect(() => {
    const node = root.current;
    if (mode !== 'wait' || !node) return;
    let timer = 0;
    const off = whenSeen(node, () => (timer = window.setTimeout(() => setMode('count'), delay)));
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [mode, delay]);

  // the count-up writes straight into the text node each frame; the columns take over when it lands (same glyph widths, so no jump)
  useEffect(() => {
    const node = live.current;
    if (mode !== 'count' || !node) return;
    const begin = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = (now - begin) / duration;
      node.textContent = `${prefix ?? ''}${fmt.format(value * easeOutQuart(t))}${suffix ?? ''}`;
      if (t < 1) raf = requestAnimationFrame(tick);
      else setMode('roll');
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps -- value changes end the count in the effect above

  const gone = useMemo(() => (key: string) => setSlots((s) => s.filter((x) => !(x.key === key && x.exiting))), []);
  const order = new Map<string, number>();
  [...slots].reverse().filter((s) => s.kind === 'digit' && !s.exiting).forEach((s, i) => order.set(s.key, i));

  return (
    <span ref={root} className={className ? `an ${className}` : 'an'}>
      <span className="sr">{text}</span>
      {mode === 'roll' ? (
        <span className="an-vis" aria-hidden="true">
          {slots.map((s) => <SlotView key={s.key} slot={s} dir={dir} duration={duration} order={order.get(s.key) ?? 0} jump={seen.jump} onGone={gone} />)}
        </span>
      ) : (
        <span className="an-vis" aria-hidden="true">
          <span className="an-size">{text}</span>
          <span ref={live} className="an-live">{`${prefix ?? ''}${fmt.format(0)}${suffix ?? ''}`}</span>
        </span>
      )}
    </span>
  );
};
