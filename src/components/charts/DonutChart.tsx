// A donut: a ring of arc paths with small gaps, the total (an odometer) in the middle and a legend beside or under it.
// Parts under groupBelow merge into "Other". The ring is drawn per frame (the `d` of each path is written straight to the DOM): one sweep
// on first view, then angles morph with a spring when data or hidden rows change; the active part slides out along its middle and thickens.
// Legend rows are buttons: toggle (hide a part, the rest redistribute) or select (pin a part). Reduced motion: every change jumps.
// A11y: the figure is named, ring and centre are hidden from assistive tech (the ring is a focus stop only without a legend), a summary
// and a table list every part including the members of "Other", and a polite live region announces show / hide with the new total.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import '../../theme/charts.css';
import { AnimatedNumber } from '../AnimatedNumber';
import type { NumberStyle } from '../animatedNumberLogic';
import { arcPath, arcSpans, assignSlots, groupParts, midAngle, OTHER_KEY, shares, stepIndex } from './donutMath';
import type { DonutDatum, DonutPart } from './donutMath';
import { easeOutCubic, reduced, springOut, tokenEase, tokenMs, useControllable } from './donutTreemapKit';

export type { DonutDatum } from './donutMath';

export type DonutChartProps = {
  data: DonutDatum[]; // zero and negative values are dropped
  label: string; // the figure's accessible name
  unit?: string; // under the total
  numberStyle?: NumberStyle; // how the centre figure is written (currency, decimals)
  formatValue?: (value: number) => string; // legend, summary and table
  totalLabel?: string;
  size?: number;
  thickness?: number;
  groupBelow?: number; // share under which a part joins "Other"
  maxSegments?: number; // including "Other"
  otherLabel?: string;
  activeKey?: string | null;
  defaultActiveKey?: string | null;
  onActiveChange?: (key: string | null) => void;
  hiddenKeys?: string[];
  defaultHiddenKeys?: string[];
  onHiddenKeysChange?: (keys: string[]) => void;
  legendAction?: 'toggle' | 'select';
  legend?: boolean;
  emptyLabel?: string;
};

type Shown = { start: number; end: number; pop: number }; // what is on screen now: angles and how far the part is lifted (0..1)

const SERIES = 6;
const PAD = 8; // room round the ring for the lifted part
const GAP_PX = 3;
const LIFT = 3; // px a lifted part slides out, and again as extra outer radius
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const defaultFormat = (n: number) => new Intl.NumberFormat().format(n);

export const DonutChart = ({
  data, label, unit, numberStyle, formatValue = defaultFormat, totalLabel = 'Total', size = 208, thickness = 24, groupBelow = 0.04, maxSegments = 6,
  otherLabel = 'Other', activeKey, defaultActiveKey = null, onActiveChange, hiddenKeys, defaultHiddenKeys, onHiddenKeysChange, legendAction = 'toggle',
  legend = true, emptyLabel = 'No data yet',
}: DonutChartProps) => {
  const summaryId = useId();
  const root = useRef<HTMLElement>(null);
  const paths = useRef(new Map<string, SVGPathElement>());
  const hits = useRef(new Map<string, SVGPathElement>());
  const rows = useRef<(HTMLButtonElement | null)[]>([]);
  const shown = useRef(new Map<string, Shown>());
  const frame = useRef(0);
  const played = useRef(false);
  const slots = useRef(new Map<string, number>());
  const [pinned, setPinned] = useControllable<string | null>(activeKey, defaultActiveKey, onActiveChange);
  const [hidden, setHidden] = useControllable<string[]>(hiddenKeys, defaultHiddenKeys ?? [], onHiddenKeysChange);
  const [preview, setPreview] = useState<string | null>(null); // hover or keyboard focus
  const [tab, setTab] = useState(0); // the one legend row in the tab order
  const [note, setNote] = useState('');
  const [inView, setInView] = useState(() => reduced() || typeof IntersectionObserver === 'undefined');

  const parts = useMemo(() => groupParts(data, groupBelow, maxSegments, otherLabel), [data, groupBelow, maxSegments, otherLabel]);
  const off = (key: string) => hidden.includes(key);
  const values = parts.map((p) => (off(p.key) ? 0 : p.value));
  const total = values.reduce((s, v) => s + v, 0);
  const pct = shares(values);
  const ok = (key: string | null) => (key !== null && parts.some((p) => p.key === key) && !off(key) ? key : null);
  const active = ok(preview) ?? ok(pinned);
  const colours = useMemo(() => {
    const own = assignSlots(slots.current, parts.filter((p) => p.key !== OTHER_KEY && !p.color).map((p) => p.key), SERIES);
    let n = 0;
    return parts.map((p) => p.color ?? (p.key === OTHER_KEY ? 'var(--series-other)' : `var(--series-${own[n++] + 1})`));
  }, [parts]);

  const outer = size / 2 - PAD;
  const inner = outer - thickness;
  const gap = GAP_PX / ((outer + inner) / 2);
  const spans = arcSpans(values, gap);
  const sig = [size, thickness, active, inView, ...parts.map((p, i) => `${p.key}:${spans[i].start.toFixed(4)}:${spans[i].end.toFixed(4)}`)].join('|');

  // first view: the sweep waits until the figure is seen
  useEffect(() => {
    const node = root.current;
    if (inView || !node) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setInView(true), { threshold: 0.4 });
    io.observe(node);
    return () => io.disconnect();
  }, [inView]);

  // the ring: write the path of every part, per frame while moving
  useLayoutEffect(() => {
    cancelAnimationFrame(frame.current);
    const c = size / 2;
    const paint = (key: string, s: Shown) => {
      const mid = (s.start + s.end) / 2;
      const slide = s.pop * LIFT;
      paths.current.get(key)?.setAttribute('d', arcPath(c + Math.sin(mid) * slide, c - Math.cos(mid) * slide, outer + s.pop * LIFT, inner - s.pop * LIFT * 0.5, s.start, s.end));
      const wide = s.end - s.start > 1e-4 ? gap / 2 : 0; // the hit area closes the gaps, so the pointer never falls between parts
      hits.current.get(key)?.setAttribute('d', arcPath(c, c, outer + 2, inner - 2, s.start - wide, s.end + wide));
    };
    const target = new Map<string, Shown>(parts.map((p, i) => [p.key, { ...spans[i], pop: p.key === active ? 1 : 0 }]));
    shown.current.forEach((_, k) => target.has(k) || shown.current.delete(k));
    const set = (m: Map<string, Shown>) => parts.forEach((p) => {
      const s = m.get(p.key);
      if (s) {
        shown.current.set(p.key, s);
        paint(p.key, s);
      }
    });
    if (!inView) return set(new Map(parts.map((p) => [p.key, { start: 0, end: 0, pop: 0 }]))); // waiting for first view: nothing drawn yet
    const sweep = !played.current;
    played.current = true;
    if (reduced()) return set(target);

    const from = new Map(parts.map((p) => [p.key, shown.current.get(p.key) ?? { start: midAngle(target.get(p.key)!), end: midAngle(target.get(p.key)!), pop: 0 }]));
    const dur = sweep ? tokenMs('--dur-4', 1100) : tokenMs('--dur-3', 700);
    const popDur = tokenMs('--dur-2', 400);
    const t0 = performance.now();
    const step = (now: number) => {
      const el = now - t0;
      const pt = easeOutCubic(el / popDur);
      const next = new Map<string, Shown>();
      let edge = 0; // the previous part's leading edge: a trailing edge never falls behind it, so parts do not pile up under one another
      parts.forEach((p, i) => {
        const to = target.get(p.key)!;
        const f = from.get(p.key)!;
        if (sweep) {
          const lag = 0.1 + i * 0.03; // each trailing edge a beat behind the one before
          const lead = easeOutCubic(el / dur);
          const trail = easeOutCubic((el / dur - lag) / (1 - lag));
          const end = to.end * lead;
          const start = Math.min(end, Math.max(to.start * trail, edge));
          if (to.end > to.start) edge = end;
          next.set(p.key, { start, end, pop: lerp(0, to.pop, pt) });
        } else {
          const e = springOut(el / dur);
          const start = lerp(f.start, to.start, e);
          next.set(p.key, { start, end: Math.max(start, lerp(f.end, to.end, e)), pop: lerp(f.pop, to.pop, pt) });
        }
      });
      if (el >= Math.max(dur, popDur)) return set(target);
      set(next);
      frame.current = requestAnimationFrame(step);
    };
    step(t0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sig carries every input that changes the picture
  }, [sig]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const act = active === null ? undefined : parts.find((p) => p.key === active);
  const actShare = act ? pct[parts.indexOf(act)] : 0;
  const headline = act?.label ?? totalLabel;
  const subline = act ? `${actShare}% of total` : unit;
  // the centre text rolls like a drum when it changes (the figure itself is the odometer)
  const drumK = useRef<HTMLSpanElement>(null);
  const drumU = useRef<HTMLSpanElement>(null);
  const drummed = useRef(false);
  useLayoutEffect(() => {
    if (drummed.current && !reduced()) {
      const opts = { duration: tokenMs('--dur-2', 400), easing: tokenEase('--soft-spring', 'cubic-bezier(.3,1.2,.55,1)') };
      const roll = [{ transform: 'translateY(60%)', opacity: 0 }, { transform: 'none', opacity: 1 }];
      drumK.current?.animate(roll, opts);
      drumU.current?.animate(roll, opts);
    }
    drummed.current = true;
  }, [headline, subline]);
  const said = (p: DonutPart) => `${p.label}, ${formatValue(p.value)}, ${pct[parts.indexOf(p)]}%`;

  const toggle = (key: string) => {
    const next = off(key) ? hidden.filter((k) => k !== key) : [...hidden, key];
    setHidden(next);
    const now = parts.reduce((s, p) => s + (next.includes(p.key) ? 0 : p.value), 0);
    setNote(`${parts.find((p) => p.key === key)?.label} ${off(key) ? 'shown' : 'hidden'}. ${totalLabel} now ${formatValue(now)}.`);
  };
  const pick = (key: string) => setPinned(pinned === key ? null : key);
  const clear = () => {
    setPinned(null);
    setPreview(null);
  };

  const onRowKey = (i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    const to = step ? stepIndex(i, step, parts.length) : e.key === 'Home' ? 0 : e.key === 'End' ? parts.length - 1 : -1;
    if (e.key === 'Escape') return clear();
    if (to < 0) return;
    e.preventDefault();
    rows.current[to]?.focus();
  };
  // without a legend the ring takes focus and arrows walk the visible parts
  const onRingKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') return clear();
    const list = parts.filter((p) => !off(p.key));
    const at = list.findIndex((p) => p.key === preview);
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    const to = step ? stepIndex(at < 0 ? (step > 0 ? -1 : 0) : at, step, list.length) : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : -1;
    if (to < 0 || !list[to]) return;
    e.preventDefault();
    setPreview(list[to].key);
    setNote(said(list[to]));
  };

  const track = arcPath(size / 2, size / 2, outer, inner, 0, Math.PI * 2 - 0.0005);
  const fine = (e: { pointerType: string }) => e.pointerType === 'mouse' || e.pointerType === 'pen';

  return (
    <figure ref={root} className="dn" aria-label={label} data-active={act ? '' : undefined} style={{ '--dn-size': `${size}px`, '--dn-t': `${thickness}px` } as CSSProperties}>
      <div className="dn-body">
        <div
          className="dn-ring"
          {...(legend || parts.length === 0
            ? { 'aria-hidden': true }
            : { role: 'group', tabIndex: 0, 'aria-label': `${label}. Arrow keys move between segments.`, 'aria-describedby': summaryId, onKeyDown: onRingKey, onBlur: () => setPreview(null) })}
        >
          <svg className="dn-svg" viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
            <path className="dn-track" d={track} />
            {parts.map((p, i) => (
              <path key={p.key} ref={(el) => void (el ? paths.current.set(p.key, el) : paths.current.delete(p.key))} className={`dn-seg${p.key === active ? ' on' : ''}`} fill={colours[i]} />
            ))}
            {parts.map((p) => (
              <path
                key={p.key}
                ref={(el) => void (el ? hits.current.set(p.key, el) : hits.current.delete(p.key))}
                className="dn-hit"
                data-pick={legendAction === 'select' ? '' : undefined}
                onPointerEnter={(e) => fine(e) && !off(p.key) && setPreview(p.key)}
                onPointerLeave={(e) => fine(e) && setPreview(null)}
                onClick={() => legendAction === 'select' && !off(p.key) && pick(p.key)}
              />
            ))}
          </svg>
          <div className="dn-centre" aria-hidden="true">
            {parts.length === 0 ? (
              <span className="dn-empty">{emptyLabel}</span>
            ) : (
              <>
                <span ref={drumK} className="dn-k">{headline}</span>
                <AnimatedNumber className="dn-num" value={act ? act.value : total} animateOnView duration={900} {...numberStyle} />
                <span ref={drumU} className="dn-u">{subline}</span>
              </>
            )}
          </div>
        </div>

        {legend && parts.length > 0 && (
          <ul className="dn-legend" aria-label={`${label}, legend`}>
            {parts.map((p, i) => (
              <li key={p.key}>
                <button
                  ref={(el) => void (rows.current[i] = el)}
                  type="button"
                  className="dn-row"
                  data-off={off(p.key) ? '' : undefined}
                  data-on={p.key === active ? '' : undefined}
                  aria-pressed={legendAction === 'select' ? pinned === p.key : !off(p.key)}
                  tabIndex={i === Math.min(tab, parts.length - 1) ? 0 : -1}
                  onClick={() => (legendAction === 'select' ? pick(p.key) : toggle(p.key))}
                  onKeyDown={onRowKey(i)}
                  onFocus={(e) => {
                    setTab(i);
                    if (e.currentTarget.matches(':focus-visible') && !off(p.key)) setPreview(p.key);
                  }}
                  onBlur={() => setPreview(null)}
                  onPointerEnter={(e) => fine(e) && !off(p.key) && setPreview(p.key)}
                  onPointerLeave={(e) => fine(e) && setPreview(null)}
                >
                  <i className="dn-chip" style={{ background: colours[i] }} aria-hidden="true" />
                  <span className="dn-name">{p.label}{off(p.key) && <span className="sr"> (hidden)</span>}</span>
                  <span className="dn-val">{formatValue(p.value)}</span>
                  <span className="dn-pct">{off(p.key) ? 'Hidden' : `${pct[i]}%`}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p id={summaryId} className="sr">
        {parts.length === 0 ? emptyLabel : `${label}. ${totalLabel} ${formatValue(total)}. ${parts.filter((p) => !off(p.key)).map(said).join('; ')}.`}
      </p>
      {parts.length > 0 && (
        <table className="sr">
          <caption>{label}</caption>
          <thead><tr><th scope="col">Part</th><th scope="col">Value</th><th scope="col">Share</th></tr></thead>
          <tbody>
            {parts.flatMap((p, i) => [
              <tr key={p.key}><th scope="row">{p.label}{off(p.key) ? ' (hidden)' : ''}</th><td>{formatValue(p.value)}</td><td>{off(p.key) ? 'Hidden' : `${pct[i]}%`}</td></tr>,
              ...(p.members ?? []).map((m) => <tr key={`${p.key}/${m.key}`}><th scope="row">{p.label}: {m.label}</th><td>{formatValue(m.value)}</td><td>{off(p.key) ? 'Hidden' : `${Math.round((m.value / total) * 1000) / 10}%`}</td></tr>),
            ])}
          </tbody>
        </table>
      )}
      <div className="sr" role="status" aria-live="polite">{note}</div>
    </figure>
  );
};
