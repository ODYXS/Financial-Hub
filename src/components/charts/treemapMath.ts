// Pure maths behind Treemap: the squarified layout, the node tree (branch value = sum of its children), arrow-key neighbour search, the
// shading of a second measure and the two affine transforms that make a zoom. No DOM, no React.

export type Rect = { x: number; y: number; w: number; h: number };

export type TreemapNode = {
  id: string;
  label: string;
  value?: number; // leaves only; a branch is the sum of its children
  color?: number; // the shading measure; a branch without one takes the value-weighted mean of its children
  children?: TreemapNode[];
};

export type TNode = { id: string; label: string; value: number; color: number | null; depth: number; parent: string | null; children: TNode[] };
export type Tree = { roots: TNode[]; byId: Map<string, TNode>; total: number };

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

// Squarified treemap (Bruls, Huizing, van Wijk): rows are laid along the short side while the worst aspect ratio keeps improving.
// Returns one rect per value, in the input order; a value of 0 or less gets an empty rect at the box origin.
export const squarify = (values: number[], box: Rect): Rect[] => {
  const out: Rect[] = values.map(() => ({ x: box.x, y: box.y, w: 0, h: 0 }));
  const items = values.map((v, i) => ({ v: finite(v) && v > 0 ? v : 0, i })).filter((it) => it.v > 0).sort((a, b) => b.v - a.v || a.i - b.i);
  const total = items.reduce((s, it) => s + it.v, 0);
  if (total === 0 || box.w <= 0 || box.h <= 0) return out;
  const scale = (box.w * box.h) / total;
  let { x, y, w, h } = box;
  let k = 0;
  while (k < items.length) {
    const side = Math.min(w, h);
    const worst = (sum: number, lo: number, hi: number) => Math.max((side * side * hi) / (sum * sum), (sum * sum) / (side * side * lo));
    const first = items[k].v * scale;
    let sum = first;
    let score = worst(sum, first, first);
    let j = k + 1;
    for (; j < items.length; j++) {
      const a = items[j].v * scale;
      const next = worst(sum + a, a, first); // sorted biggest first: `a` is the smallest, `first` the largest
      if (next > score) break;
      sum += a;
      score = next;
    }
    const thick = sum / side;
    let at = 0;
    for (let n = k; n < j; n++) {
      const len = (items[n].v * scale) / thick;
      out[items[n].i] = w >= h ? { x, y: y + at, w: thick, h: len } : { x: x + at, y, w: len, h: thick };
      at += len;
    }
    if (w >= h) {
      x += thick;
      w -= thick;
    } else {
      y += thick;
      h -= thick;
    }
    k = j;
  }
  return out;
};

// Nodes to a tree: bad or negative values count as 0, a repeated id is dropped, children are ordered biggest first.
export const buildTree = (nodes: TreemapNode[]): Tree => {
  const byId = new Map<string, TNode>();
  const walk = (list: TreemapNode[], depth: number, parent: string | null): TNode[] =>
    list
      .flatMap((n, i) => {
        if (byId.has(n.id)) return [];
        const node: TNode = { id: n.id, label: n.label, value: 0, color: finite(n.color) ? n.color : null, depth, parent, children: [] };
        byId.set(n.id, node);
        if (n.children?.length) {
          node.children = walk(n.children, depth + 1, n.id);
          node.value = node.children.reduce((s, c) => s + c.value, 0);
          if (node.color === null) {
            const weight = node.children.reduce((s, c) => s + (c.color === null ? 0 : c.value), 0);
            if (weight > 0) node.color = node.children.reduce((s, c) => s + (c.color === null ? 0 : c.color * c.value), 0) / weight;
          }
        } else if (finite(n.value) && n.value > 0) node.value = n.value;
        return [{ node, i }];
      })
      .sort((a, b) => b.node.value - a.node.value || a.i - b.i)
      .map((e) => e.node);
  const roots = walk(nodes, 0, null);
  return { roots, byId, total: roots.reduce((s, r) => s + r.value, 0) };
};

export const childrenOf = (tree: Tree, id: string | null): TNode[] => (id === null ? tree.roots : tree.byId.get(id)?.children ?? []);

// ancestors from the top down to the node itself
export const pathOf = (tree: Tree, id: string | null): TNode[] => {
  const out: TNode[] = [];
  for (let n = id === null ? undefined : tree.byId.get(id); n; n = n.parent === null ? undefined : tree.byId.get(n.parent)) out.unshift(n);
  return out;
};

export type Tile = { node: TNode; rect: Rect };

// the tiles of one level: its children with a value, laid out to fill w by h
export const layoutLevel = (tree: Tree, id: string | null, w: number, h: number): Tile[] => {
  const kids = childrenOf(tree, id).filter((c) => c.value > 0);
  const rects = squarify(kids.map((c) => c.value), { x: 0, y: 0, w, h });
  return kids.map((node, i) => ({ node, rect: rects[i] }));
};

export type Dir = 'left' | 'right' | 'up' | 'down';

// The nearest tile centre in an arrow direction: ahead of the current one, with sideways drift costing double. null at an edge.
export const nearestTile = (tiles: Tile[], fromId: string, dir: Dir): string | null => {
  const from = tiles.find((t) => t.node.id === fromId);
  if (!from) return null;
  const fx = from.rect.x + from.rect.w / 2;
  const fy = from.rect.y + from.rect.h / 2;
  let best: string | null = null;
  let bestScore = Infinity;
  for (const t of tiles) {
    if (t.node.id === fromId) continue;
    const dx = t.rect.x + t.rect.w / 2 - fx;
    const dy = t.rect.y + t.rect.h / 2 - fy;
    const along = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy;
    const across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
    if (along <= 0.5) continue;
    const score = along + 2 * across;
    if (score < bestScore) {
      bestScore = score;
      best = t.node.id;
    }
  }
  return best;
};

export type Shade = { tone: 'gain' | 'loss' | 'flat' | 'none'; t: number }; // t: 0..1, how deep the tint is

// A measure to a tone and a depth. The domain is [most negative, most positive]; each side deepens towards its own end.
export const shadeOf = (m: number | null, domain: readonly [number, number]): Shade => {
  if (m === null || !Number.isFinite(m)) return { tone: 'none', t: 0 };
  if (m === 0) return { tone: 'flat', t: 0 };
  const end = m > 0 ? domain[1] : -domain[0];
  const t = end > 0 ? Math.min(1, Math.abs(m) / end) : 1;
  return { tone: m > 0 ? 'gain' : 'loss', t: Math.max(0.15, t) };
};

// the symmetric domain that fits every measure in the tree (at least `floor` so a calm day does not paint everything deep)
export const domainOf = (tree: Tree, floor = 1): [number, number] => {
  let top = floor;
  tree.byId.forEach((n) => {
    if (n.color !== null) top = Math.max(top, Math.abs(n.color));
  });
  return [-top, top];
};

// Zoom, as two affine transforms about the top-left corner of a w by h view. `zoomed`: the view as it looks when tile r fills it
// (the parent level at the end of a zoom in). `inside`: the view squeezed into tile r (the children at the start of a zoom in).
export const zoomed = (r: Rect, w: number, h: number): string => `translate(${-(r.x * w) / r.w}px, ${-(r.y * h) / r.h}px) scale(${w / r.w}, ${h / r.h})`;
export const inside = (r: Rect, w: number, h: number): string => `translate(${r.x}px, ${r.y}px) scale(${r.w / w}, ${r.h / h})`;
