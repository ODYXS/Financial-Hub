// A compact line with no axes: the trend of one series, an end dot at the latest point and an optional quiet area. It draws in once when first scrolled
// into view (stroke-dashoffset on a pathLength of 1) and the end dot appears as the line lands. Scrubbing (mouse hover, touch drag with pointer capture,
// arrow keys) springs a cursor dot between points, dims the later part of the line and swaps the headline to the scrubbed value (a plain text swap: the
// caller's formatValue returns a string, so the odometer does not fit). Letting go returns to the latest point. interactive={false} is a plain picture.
// The width follows the container (ResizeObserver) unless `width` is given; the SVG is drawn in real pixels. Reduced motion: no draw-in, no spring.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FocusEvent, KeyboardEvent, PointerEvent } from 'react';
import './sparkline.css';
import { curvePath, nearestIndex, stepIndex } from './chartMath';
import type { Pt } from './chartMath';

export type SparklineTone = 'accent' | 'success' | 'warning' | 'danger';

export type SparklineProps = {
  data: readonly number[]; // oldest first
  label: string; // names the figure
  value?: number; // the headline; defaults to the latest point
  change?: number; // percent change, shown with its sign next to the headline
  tone?: SparklineTone;
  width?: number; // px; omit to follow the container
  height?: number; // px
  labels?: readonly string[]; // one per point, for the readout and the screen reader
  formatValue?: (value: number, index: number) => string;
  area?: boolean;
  interactive?: boolean;
};

const TONE: Record<SparklineTone, string> = { accent: 'var(--accent)', success: 'var(--gain)', warning: 'var(--accent)', danger: 'var(--loss)' };
const PAD = 6; // room for the dot and the line's thickness
const DRAW_MS = 800;

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = () => getComputedStyle(document.documentElement).getPropertyValue('--ease').trim() || 'cubic-bezier(.22,1,.36,1)';

export const Sparkline = ({ data, label, value, change, tone = 'accent', width, height = 52, labels, formatValue, area = true, interactive = true }: SparklineProps) => {
  const uid = useId().replace(/:/g, '');
  const root = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState(160);
  const [active, setActive] = useState<number | null>(null);
  const [phase, setPhase] = useState<'wait' | 'run' | 'done'>(() => (reduced() ? 'done' : 'wait'));
  const line = useRef<SVGPathElement>(null);
  const fillPath = useRef<SVGPathElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const clip = useRef<SVGRectElement>(null);
  const spring = useRef({ x: 0, v: 0, to: 0, t: 0, raf: 0 });

  const w = width ?? measured;
  const n = data.length;
  const last = Math.max(n - 1, 0);
  const idx = active === null ? last : Math.min(active, last);
  const fmt = (v: number, i: number) => (formatValue ? formatValue(v, i) : v.toLocaleString(undefined, { maximumFractionDigits: 2 }));
  const lo = Math.min(...data);
  const hi = Math.max(...data);
  const span = hi - lo || 1;
  const pts = useMemo(
    () => data.map((v, i): Pt => [n > 1 ? PAD + (i / (n - 1)) * (w - 2 * PAD) : w / 2, hi === lo ? height / 2 : height - PAD - ((v - lo) / span) * (height - 2 * PAD)]),
    [data, n, w, height, lo, hi, span],
  );
  const d = useMemo(() => curvePath(pts, 'smooth'), [pts]);
  const areaD = pts.length > 1 ? `${d}L${pts[pts.length - 1][0]},${height}L${pts[0][0]},${height}Z` : '';

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || width !== undefined) return;
    const read = () => setMeasured(Math.max(Math.round(el.clientWidth), 1));
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [width]);

  // the cursor dot springs (slightly under-damped) towards the active point, writing straight to the DOM
  const view = useRef({ pts, active, w, last });
  view.current = { pts, active, w, last }; // the spring loop reads this, not the closure it started with
  const place = () => {
    const s = spring.current;
    const { pts, active, w, last } = view.current;
    const k = Math.min(Math.max(s.x, 0), last);
    const i = Math.min(Math.floor(k), Math.max(last - 1, 0));
    const a = pts[i];
    const b = pts[Math.min(i + 1, last)];
    if (!a || !b) return;
    const f = k - i;
    dot.current?.setAttribute('cx', String(a[0] + (b[0] - a[0]) * f));
    dot.current?.setAttribute('cy', String(a[1] + (b[1] - a[1]) * f));
    clip.current?.setAttribute('width', String(active === null ? w : Math.max(a[0] + (b[0] - a[0]) * f - 0.5, 0)));
  };
  const step = (now: number) => {
    const s = spring.current;
    s.raf = 0;
    const dt = Math.min((now - s.t) / 1000, 0.032);
    s.t = now;
    s.v += (-300 * (s.x - s.to) - 26 * s.v) * dt;
    s.x += s.v * dt;
    const settled = Math.abs(s.x - s.to) < 0.002 && Math.abs(s.v) < 0.01;
    if (settled) {
      s.x = s.to;
      s.v = 0;
    }
    place();
    if (!settled) s.raf = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(spring.current.raf), []);
  useLayoutEffect(() => {
    const s = spring.current;
    s.to = idx;
    if (reduced() || phase !== 'done') {
      s.x = idx;
      s.v = 0;
    } else if (!s.raf) {
      s.t = performance.now();
      s.raf = requestAnimationFrame(step);
    }
    place();
  });

  // draw-in once, when scrolled into view
  useEffect(() => {
    const el = root.current;
    if (phase !== 'wait' || !el || n < 2) return;
    if (!('IntersectionObserver' in window)) return setPhase('done');
    const watch = new IntersectionObserver(([entry]) => entry.isIntersecting && setPhase('run'), { threshold: 0.3 });
    watch.observe(el);
    return () => watch.disconnect();
  }, [phase, n]);
  useLayoutEffect(() => {
    if (phase !== 'run') return;
    const opts = { duration: DRAW_MS, easing: ease() };
    const runs = [
      line.current?.animate({ strokeDasharray: ['1', '1'], strokeDashoffset: [1, 0] }, opts),
      fillPath.current?.animate({ clipPath: ['inset(0 100% 0 0)', 'inset(0 0% 0 0)'] }, opts),
    ].filter((x): x is Animation => !!x);
    let live = true;
    Promise.allSettled(runs.map((r) => r.finished)).then(() => live && setPhase('done'));
    return () => {
      live = false;
      runs.forEach((r) => r.cancel());
    };
  }, [phase]);

  const pick = (e: PointerEvent<HTMLDivElement>) => setActive(nearestIndex(e.clientX - e.currentTarget.getBoundingClientRect().left, PAD, w - 2 * PAD, n));
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      if (active !== null) e.preventDefault();
      return setActive(null);
    }
    const next = stepIndex(e.key, idx, last);
    if (next === null) return;
    e.preventDefault();
    setActive(next);
  };

  const pointText = (i: number) => `${labels?.[i] ?? `Point ${i + 1} of ${n}`}: ${fmt(data[i], i)}`;
  const shown = value !== undefined && active === null ? value : data[idx];
  const color = TONE[tone];
  const sign = change === undefined ? '' : change > 0 ? '+' : change < 0 ? '-' : '';

  if (n === 0) return null;
  return (
    <figure ref={root} className="sk" aria-label={label} data-tone={tone} style={{ '--c': color, width: width ? `${width}px` : undefined } as CSSProperties}>
      {(value !== undefined || change !== undefined || labels) && (
        <figcaption className="sk-head" aria-hidden="true">
          <b className="sk-value">{fmt(shown, idx)}</b>
          {change !== undefined && active === null && <span className="sk-change" data-sign={change > 0 ? 'up' : change < 0 ? 'down' : 'flat'}>{sign}{Math.abs(change).toFixed(2)}%</span>}
          {labels && active !== null && <span className="sk-when">{labels[idx]}</span>}
        </figcaption>
      )}
      <div
        ref={box}
        className="sk-plot"
        data-phase={phase}
        data-scrub={active !== null ? '' : undefined}
        style={{ height }}
        {...(interactive
          ? {
              role: 'slider',
              tabIndex: 0,
              'aria-orientation': 'horizontal' as const,
              'aria-label': `${label}. Use the arrow keys to move between points.`,
              'aria-valuemin': 0,
              'aria-valuemax': last,
              'aria-valuenow': idx,
              'aria-valuetext': pointText(idx),
              onKeyDown: onKey,
              onBlur: (e: FocusEvent<HTMLDivElement>) => !e.currentTarget.matches(':hover') && setActive(null),
              onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
                if (e.pointerType !== 'mouse') e.currentTarget.setPointerCapture(e.pointerId);
                pick(e);
              },
              onPointerMove: (e: PointerEvent<HTMLDivElement>) => (e.pointerType === 'mouse' || e.currentTarget.hasPointerCapture(e.pointerId)) && pick(e),
              onPointerUp: (e: PointerEvent<HTMLDivElement>) => e.pointerType !== 'mouse' && setActive(null),
              onPointerCancel: () => setActive(null),
              onPointerLeave: (e: PointerEvent<HTMLDivElement>) => e.pointerType === 'mouse' && setActive(null),
            }
          : {})}
      >
        <svg className="sk-svg" width={w} height={height} viewBox={`0 0 ${w} ${height}`} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-g`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: color, stopOpacity: 0.22 }} />
              <stop offset="1" style={{ stopColor: color, stopOpacity: 0 }} />
            </linearGradient>
            <clipPath id={`${uid}-c`}><rect ref={clip} x="0" y="0" width={w} height={height} /></clipPath>
          </defs>
          <g className="sk-art">
            {area && <path ref={fillPath} className="sk-area" d={areaD} fill={`url(#${uid}-g)`} />}
            <path className="sk-ghost" d={d} />
            <path ref={line} className="sk-line" d={d} pathLength={1} clipPath={`url(#${uid}-c)`} />
          </g>
          {n > 0 && <circle ref={dot} className="sk-dot" cx={pts[last][0]} cy={pts[last][1]} />}
        </svg>
      </div>
      <p className="sr">{`${label}. ${n} points. Latest ${pointText(last)}.${change !== undefined ? ` Change ${sign}${Math.abs(change).toFixed(2)} percent.` : ''}`}</p>
    </figure>
  );
};
