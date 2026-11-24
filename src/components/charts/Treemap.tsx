// A treemap: squarified tiles sized by value, shaded by an optional second measure (gain tints, loss tints, arrows and signs as well).
// Clicking a group zooms into it as one affine transform: the group grows to fill the view, its siblings fly outward, its children open
// inside; zooming out reverses it. A changed measure re-lays out the same ids and the tiles resize and recolour in place (CSS transitions).
// Keyboard: arrows move to the nearest tile, Home / End first / last, Enter or Space zoom in, Escape or Backspace zoom out.
// A11y: tiles are a roving group with a keyboard description, the breadcrumb is a nav with aria-current, a polite live region announces the
// focused tile (path, value, share of its parent, the measure) and a hidden table lists every node. Reduced motion: no zoom, placed at once.
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import '../../theme/charts.css';
import { reduced, tokenEase, tokenMs, useControllable } from './donutTreemapKit';
import { buildTree, domainOf, inside, layoutLevel, nearestTile, pathOf, shadeOf, zoomed } from './treemapMath';
import type { Dir, Rect, Tile, TNode, TreemapNode } from './treemapMath';

export type { TreemapNode } from './treemapMath';

export type TreemapProps = {
  nodes: TreemapNode[];
  label: string; // the figure's accessible name
  rootLabel?: string; // the first breadcrumb
  formatValue?: (value: number) => string;
  colorLabel?: string; // names the shading measure, e.g. "Unrealised gain"
  formatColor?: (value: number) => string; // must show the sign: shading is never the only signal
  colorDomain?: [number, number]; // [most negative, most positive]; default fits the data
  focus?: string | null; // the zoomed group, null for the top level
  defaultFocus?: string | null;
  onFocusChange?: (id: string | null) => void;
  height?: number;
  emptyLabel?: string;
};

type Leaving = { level: string | null; tiles: Tile[]; dir: 'in' | 'out' | 'fade'; rect: Rect | null };

const GAP = 4; // px between tiles
const ARROW = { gain: 'M12 19V5M5 12l7-7 7 7', loss: 'M12 5v14M19 12l-7 7-7-7', flat: 'M5 12h14' } as const;
const KEYS: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
const defaultFormat = (n: number) => new Intl.NumberFormat().format(n);
const pc = (part: number, whole: number) => `${whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0}%`;

export const Treemap = ({
  nodes, label, rootLabel = 'All', formatValue = defaultFormat, colorLabel, formatColor = defaultFormat, colorDomain, focus, defaultFocus = null,
  onFocusChange, height = 360, emptyLabel = 'No data yet',
}: TreemapProps) => {
  const kbId = useId();
  const stage = useRef<HTMLDivElement>(null);
  const enterEl = useRef<HTMLDivElement>(null);
  const leaveEl = useRef<HTMLDivElement>(null);
  const pending = useRef<string | null>(null); // the tile to focus once the next level is on screen
  const tidy = useRef(0);
  const [requested, setFocus] = useControllable<string | null>(focus, defaultFocus, onFocusChange);
  const [width, setWidth] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null); // the tile in the tab order
  const [hot, setHot] = useState<string | null>(null); // the tile with the tooltip
  const [note, setNote] = useState('');

  const tree = useMemo(() => buildTree(nodes), [nodes]);
  const level = requested !== null && (tree.byId.get(requested)?.children.length ?? 0) > 0 ? requested : null; // a missing or leaf id shows the top
  const H = width < 480 ? Math.min(height, Math.max(220, Math.round(width * 0.85))) : height;
  const tiles = useMemo(() => layoutLevel(tree, level, width, H), [tree, level, width, H]);
  const domain = useMemo(() => colorDomain ?? domainOf(tree, 1), [colorDomain, tree]);
  const [view, setView] = useState<{ level: string | null; leaving: Leaving | null }>({ level, leaving: null });

  // a new level: keep the old one on screen as the layer that leaves, with the rect the zoom runs through
  if (view.level !== level) {
    let leaving: Leaving | null = null;
    const old = layoutLevel(tree, view.level, width, H);
    if (!reduced() && width > 0 && old.length > 0 && tiles.length > 0) {
      const from = pathOf(tree, view.level).map((n) => n.id);
      const to = pathOf(tree, level).map((n) => n.id);
      const zoomIn = level !== null && (view.level === null || to.includes(view.level));
      const zoomOut = view.level !== null && (level === null || from.includes(level));
      const rect = zoomIn ? old.find((t) => t.node.id === to[from.length])?.rect : zoomOut ? tiles.find((t) => t.node.id === from[to.length])?.rect : undefined;
      leaving = { level: view.level, tiles: old, dir: rect ? (zoomIn ? 'in' : 'out') : 'fade', rect: rect ?? null };
    }
    setView({ level, leaving });
  }

  useLayoutEffect(() => {
    const node = stage.current;
    if (!node) return;
    const measure = () => {
      setWidth(Math.round(node.clientWidth));
      node.dataset.resizing = ''; // no tile transitions while the window is being resized
      window.clearTimeout(tidy.current);
      tidy.current = window.setTimeout(() => delete node.dataset.resizing, 160);
    };
    measure();
    delete node.dataset.resizing;
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => {
      ro.disconnect();
      window.clearTimeout(tidy.current);
    };
  }, []);

  // the zoom: both layers move through the same transform pair, the old one fades out as the new one fades in
  useLayoutEffect(() => {
    const lv = view.leaving;
    const gone = leaveEl.current;
    const come = enterEl.current;
    if (!lv || !gone || !come) return;
    const timing = { duration: tokenMs('--dur-3', 700), easing: tokenEase('--ease', 'cubic-bezier(.22,1,.36,1)') };
    const r = lv.rect;
    const H0 = stage.current?.clientHeight ?? H;
    const hold = (at: number, o: number) => ({ opacity: o, offset: at });
    let out: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }];
    let into: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];
    if (r && lv.dir === 'in') {
      out = [{ transform: 'none', opacity: 1 }, hold(0.35, 1), { transform: zoomed(r, width, H0), opacity: 0 }];
      into = [{ transform: inside(r, width, H0), opacity: 0 }, hold(0.5, 1), { transform: 'none', opacity: 1 }];
    } else if (r) {
      out = [{ transform: 'none', opacity: 1 }, hold(0.35, 1), { transform: inside(r, width, H0), opacity: 0 }];
      into = [{ transform: zoomed(r, width, H0), opacity: 0 }, hold(0.6, 1), { transform: 'none', opacity: 1 }];
    }
    const a = gone.animate(out, { ...timing, fill: 'forwards' });
    const b = come.animate(into, { ...timing, fill: 'backwards' });
    const done = () => setView((v) => (v.leaving === lv ? { ...v, leaving: null } : v));
    a.onfinish = done;
    return () => {
      a.cancel();
      b.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per leaving layer
  }, [view.leaving]);

  const focusTile = (id: string) => {
    setCursor(id);
    stage.current?.querySelector<HTMLElement>(`[data-live] [data-id="${CSS.escape(id)}"]`)?.focus();
  };
  useLayoutEffect(() => {
    if (pending.current) focusTile(pending.current);
    pending.current = null;
  }, [level]);

  const go = (id: string | null, focusId: string | null, said: string) => {
    pending.current = focusId;
    setHot(null);
    setNote(said);
    setFocus(id);
  };
  const zoomIn = (n: TNode, keyboard: boolean) => go(n.id, keyboard ? n.children.filter((c) => c.value > 0)[0]?.id ?? null : null, `${n.label} opened. ${n.children.length} items.`);
  const zoomOut = (keyboard = true) => {
    const here = level === null ? undefined : tree.byId.get(level);
    if (here) go(here.parent, keyboard ? here.id : null, `Back to ${here.parent === null ? rootLabel : tree.byId.get(here.parent)?.label}.`);
  };

  const parentValue = (n: TNode) => (n.parent === null ? tree.total : tree.byId.get(n.parent)?.value ?? tree.total);
  const measure = (n: TNode) => (colorLabel && n.color !== null ? `${colorLabel} ${formatColor(n.color)}` : null);
  const describe = (n: TNode) =>
    [
      [rootLabel, ...pathOf(tree, n.id).map((p) => p.label)].join(' > '),
      formatValue(n.value),
      `${pc(n.value, parentValue(n))} of ${n.parent === null ? rootLabel : tree.byId.get(n.parent)?.label}`,
      measure(n),
      n.children.length > 0 ? `${n.children.length} items, press Enter to open` : null,
    ].filter(Boolean).join(', ');

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id;
    if (e.key === 'Escape' || e.key === 'Backspace') {
      if (level === null) return;
      e.preventDefault();
      return zoomOut();
    }
    if (!id) return;
    const to = KEYS[e.key] ? nearestTile(tiles, id, KEYS[e.key]) : e.key === 'Home' ? tiles[0]?.node.id : e.key === 'End' ? tiles[tiles.length - 1]?.node.id : undefined;
    if (e.key in KEYS || e.key === 'Home' || e.key === 'End') e.preventDefault();
    if (to) focusTile(to);
  };

  const crumbs = [{ id: null as string | null, label: rootLabel }, ...pathOf(tree, level).map((n) => ({ id: n.id as string | null, label: n.label }))];
  const hotTile = tiles.find((t) => t.node.id === hot);
  const tabId = tiles.some((t) => t.node.id === cursor) ? cursor : tiles[0]?.node.id;
  const fine = (e: { pointerType: string }) => e.pointerType === 'mouse' || e.pointerType === 'pen';
  const empty = tree.total === 0;

  const layer = (list: Tile[], live: boolean) =>
    list.map(({ node, rect }, i) => {
      const shade = colorLabel ? shadeOf(node.color, domain) : null;
      const w = rect.w - GAP;
      const h = rect.h - GAP;
      const branch = node.children.length > 0;
      const style = {
        transform: `translate(${rect.x + GAP / 2}px, ${rect.y + GAP / 2}px)`,
        width: w,
        height: h,
        '--t': shade?.t ?? 0,
        ...(shade ? {} : { '--tm-c': `var(--series-${(i % 6) + 1})` }),
      } as CSSProperties;
      const text = (
        <>
          {w >= 44 && h >= 26 && <span className="tm-name">{node.label}</span>}
          {w >= 64 && h >= 46 && <span className="tm-val">{formatValue(node.value)}</span>}
          {w >= 76 && h >= 66 && shade && shade.tone !== 'none' && node.color !== null && (
            <span className="tm-m">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ARROW[shade.tone]} /></svg>
              {formatColor(node.color)}
            </span>
          )}
          {branch && w >= 44 && h >= 26 && <svg className="tm-open" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" /></svg>}
        </>
      );
      const cls = `tm-tile ${shade?.tone ?? 'series'}${branch ? ' group' : ''}${hot === node.id ? ' hot' : ''}`;
      if (!live) return <div key={node.id} className={cls} style={style} aria-hidden="true">{text}</div>;
      return (
        <button
          key={node.id}
          type="button"
          className={cls}
          style={style}
          data-id={node.id}
          aria-label={node.label}
          aria-describedby={kbId}
          tabIndex={node.id === tabId ? 0 : -1}
          onClick={(e) => (branch ? zoomIn(node, e.detail === 0) : setHot(node.id))}
          onFocus={(e) => {
            setCursor(node.id);
            if (e.currentTarget.matches(':focus-visible')) {
              setHot(node.id);
              setNote(describe(node));
            }
          }}
          onBlur={() => setHot(null)}
          onPointerEnter={(e) => fine(e) && setHot(node.id)}
          onPointerLeave={(e) => fine(e) && setHot(null)}
        >
          {text}
        </button>
      );
    });

  const owner = level === null ? undefined : tree.byId.get(level);
  const tipUp = hotTile ? hotTile.rect.y > 84 : true;

  return (
    <figure className="tm" aria-label={label}>
      <nav className="tm-crumbs" aria-label={`${label}, breadcrumb`}>
        <ol>
          {crumbs.map((c, i) => (
            <li key={c.id ?? 'root'}>
              {i === crumbs.length - 1 ? (
                <span aria-current="page">{c.label}</span>
              ) : (
                <button type="button" className="tm-crumb" onClick={() => (setHot(null), setFocus(c.id))}>{c.label}</button>
              )}
            </li>
          ))}
        </ol>
      </nav>

      <div className="tm-wrap">
        <div ref={stage} className="tm-stage" style={{ height: H }} role="group" aria-label={`${label}, ${owner?.label ?? rootLabel}`} onKeyDown={onKey}>
          {empty ? (
            <p className="tm-empty">{emptyLabel}</p>
          ) : (
            <>
              {view.leaving && <div ref={leaveEl} className="tm-layer tm-out">{layer(view.leaving.tiles, false)}</div>}
              <div ref={enterEl} className="tm-layer" data-live="">{layer(tiles, true)}</div>
            </>
          )}
        </div>
        {hotTile && !view.leaving && (
          <div
            className={`tm-tip ${tipUp ? 'up' : 'down'}`}
            aria-hidden="true"
            style={{ '--x': `${hotTile.rect.x + hotTile.rect.w / 2}px`, top: tipUp ? hotTile.rect.y : hotTile.rect.y + hotTile.rect.h / 2 } as CSSProperties}
          >
            <b>{hotTile.node.label}</b>
            <span>{formatValue(hotTile.node.value)}, {pc(hotTile.node.value, parentValue(hotTile.node))} of {hotTile.node.parent === null ? rootLabel : tree.byId.get(hotTile.node.parent)?.label}</span>
            {measure(hotTile.node) && <span>{measure(hotTile.node)}</span>}
            {hotTile.node.children.length > 0 && <span className="tm-hint">Select to zoom in</span>}
          </div>
        )}
      </div>

      <p id={kbId} className="sr">Arrow keys move between tiles. Home and End jump to the first and last. Enter opens a group. Escape or Backspace goes back up.</p>
      {!empty && (
        <table className="sr">
          <caption>{label}</caption>
          <thead>
            <tr><th scope="col">Name</th><th scope="col">Path</th><th scope="col">Value</th><th scope="col">Share of parent</th>{colorLabel && <th scope="col">{colorLabel}</th>}</tr>
          </thead>
          <tbody>
            {[...tree.byId.values()].map((n) => (
              <tr key={n.id}>
                <th scope="row">{n.label}</th>
                <td>{[rootLabel, ...pathOf(tree, n.id).map((p) => p.label)].join(' > ')}</td>
                <td>{formatValue(n.value)}</td>
                <td>{pc(n.value, parentValue(n))}</td>
                {colorLabel && <td>{n.color === null ? 'Not available' : formatColor(n.color)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="sr" role="status" aria-live="polite">{note}</div>
    </figure>
  );
};
