// Donut and treemap pure maths: squarify areas and bounds, arc angles with gaps, grouping into "Other", legend shares, colour slots,
// the node tree, arrow-key neighbours, shading, the zoom transforms and the region hierarchy builder of the dashboard.
import { describe, expect, it } from 'vitest';
import { arcPath, arcSpans, assignSlots, groupParts, OTHER_KEY, shares, stepIndex } from '../src/components/charts/donutMath';
import { buildTree, domainOf, inside, layoutLevel, nearestTile, pathOf, shadeOf, squarify, zoomed } from '../src/components/charts/treemapMath';
import { donutData, holdingsTree, pricedHoldings } from '../src/features/dashboard/holdingsMath';
import type { PortfolioRow, Position } from '../src/lib/portfolio';

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const TAU = Math.PI * 2;

describe('squarify', () => {
  const box = { x: 10, y: 20, w: 400, h: 300 };
  const values = [60, 25, 10, 3, 2, 0.5];
  const rects = squarify(values, box);

  it('gives every tile an area proportional to its value', () => {
    const total = sum(values);
    rects.forEach((r, i) => expect(r.w * r.h).toBeCloseTo((values[i] / total) * box.w * box.h, 4));
  });
  it('keeps every tile inside the box', () => {
    rects.forEach((r) => {
      expect(r.x).toBeGreaterThanOrEqual(box.x - 1e-6);
      expect(r.y).toBeGreaterThanOrEqual(box.y - 1e-6);
      expect(r.x + r.w).toBeLessThanOrEqual(box.x + box.w + 1e-6);
      expect(r.y + r.h).toBeLessThanOrEqual(box.y + box.h + 1e-6);
    });
  });
  it('does not overlap tiles', () => {
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const overlapW = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const overlapH = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        expect(overlapW <= 1e-6 || overlapH <= 1e-6).toBe(true);
      }
  });
  it('fills the box and returns tiles in input order', () => {
    expect(sum(rects.map((r) => r.w * r.h))).toBeCloseTo(box.w * box.h, 4);
    expect(squarify([1, 9], { x: 0, y: 0, w: 100, h: 100 }).map((r) => r.w * r.h)).toEqual([1000, 9000].map((v) => expect.closeTo(v, 4)));
  });
  it('gives empty rects to zero, negative and bad values, and handles an empty box', () => {
    const r = squarify([5, 0, -3, NaN], { x: 0, y: 0, w: 50, h: 50 });
    expect(r[0].w * r[0].h).toBeCloseTo(2500, 4);
    r.slice(1).forEach((t) => expect(t.w * t.h).toBe(0));
    expect(squarify([1, 2], { x: 0, y: 0, w: 0, h: 10 }).every((t) => t.w === 0)).toBe(true);
  });
  it('keeps tiles reasonably square for even values', () => {
    const even = squarify([1, 1, 1, 1], { x: 0, y: 0, w: 100, h: 100 });
    even.forEach((r) => expect(r.w / r.h).toBeCloseTo(1, 6));
  });
});

describe('arcSpans', () => {
  it('splits the circle by value, leaving the gap between neighbours', () => {
    const gap = 0.05;
    const s = arcSpans([50, 30, 20], gap);
    expect(s[0].start).toBeCloseTo(gap / 2, 10);
    expect(s[0].end - s[0].start).toBeCloseTo(0.5 * TAU - gap, 10);
    expect(s[1].start - s[0].end).toBeCloseTo(gap, 10);
    expect(s[2].end).toBeCloseTo(TAU - gap / 2, 10);
    expect(sum(s.map((x) => x.end - x.start)) + 3 * gap).toBeCloseTo(TAU, 10);
  });
  it('puts a hidden (zero) part as an empty span on the boundary and redistributes the rest', () => {
    const s = arcSpans([50, 0, 50], 0.1);
    expect(s[1].start).toBe(s[1].end);
    expect(s[0].end - s[0].start).toBeCloseTo(Math.PI - 0.1, 10);
    expect(s[2].end - s[2].start).toBeCloseTo(Math.PI - 0.1, 10);
  });
  it('fills the ring with no gap for one part, and nothing for no total', () => {
    const one = arcSpans([0, 7], 0.2);
    expect(one[0].end).toBe(0);
    expect(one[1].end - one[1].start).toBeGreaterThan(TAU - 0.01);
    expect(arcSpans([0, 0], 0.2)).toEqual([{ start: 0, end: 0 }, { start: 0, end: 0 }]);
  });
  it('never makes a negative span when a part is thinner than the gap', () => {
    arcSpans([1000, 1], 0.3).forEach((s) => expect(s.end).toBeGreaterThanOrEqual(s.start));
  });
});

describe('arcPath', () => {
  it('draws a closed ring segment and nothing for an empty span', () => {
    const d = arcPath(100, 100, 80, 50, 0, Math.PI / 2);
    expect(d.startsWith('M100 20A80 80 0 0 1 180 100')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect(arcPath(100, 100, 80, 50, 1, 1)).toBe('');
  });
  it('flags the large arc past half a turn', () => {
    expect(arcPath(0, 0, 10, 5, 0, Math.PI * 1.5)).toContain('A10 10 0 1 1');
  });
});

describe('groupParts', () => {
  const mk = (...v: number[]) => v.map((value, i) => ({ key: `k${i}`, label: `L${i}`, value }));
  it('merges parts under the threshold into one Other, last, keeping its members', () => {
    const p = groupParts(mk(50, 30, 15, 3, 2), 0.04, 6);
    expect(p.map((x) => x.key)).toEqual(['k0', 'k1', 'k2', OTHER_KEY]);
    expect(p[3].value).toBe(5);
    expect(p[3].members?.map((m) => m.key)).toEqual(['k3', 'k4']);
  });
  it('shows a single small part as itself, not as an Other of one', () => {
    expect(groupParts(mk(90, 8, 2), 0.04, 6).map((x) => x.key)).toEqual(['k0', 'k1', 'k2']);
  });
  it('caps the count at maxSegments including Other', () => {
    const p = groupParts(mk(20, 18, 16, 14, 12, 10, 8, 2), 0.01, 4);
    expect(p).toHaveLength(4);
    expect(p[3].key).toBe(OTHER_KEY);
    expect(sum(p.map((x) => x.value))).toBe(100);
  });
  it('drops zero, negative and bad values', () => {
    expect(groupParts([{ key: 'a', label: 'A', value: 0 }, { key: 'b', label: 'B', value: -2 }, { key: 'c', label: 'C', value: NaN }])).toEqual([]);
  });
});

describe('shares', () => {
  it('adds up to exactly 100', () => {
    expect(sum(shares([1, 1, 1]))).toBe(100);
    expect(sum(shares([5000, 3000, 1999.99, 0.01]))).toBe(100);
  });
  it('gives zero to hidden and bad values', () => {
    expect(shares([10, 0, -1, NaN])).toEqual([100, 0, 0, 0]);
    expect(shares([0, 0])).toEqual([0, 0]);
  });
});

describe('assignSlots', () => {
  it('keeps a key on its slot across calls and gives new keys the lowest free one', () => {
    const slots = new Map<string, number>();
    expect(assignSlots(slots, ['a', 'b', 'c'], 6)).toEqual([0, 1, 2]);
    expect(assignSlots(slots, ['c', 'd', 'a'], 6)).toEqual([2, 3, 0]);
  });
  it('wraps round when every slot is taken', () => {
    const slots = new Map<string, number>();
    assignSlots(slots, ['a', 'b'], 2);
    expect(assignSlots(slots, ['c'], 2)[0]).toBeLessThan(2);
  });
});

describe('stepIndex', () => {
  it('loops both ways', () => {
    expect(stepIndex(2, 1, 3)).toBe(0);
    expect(stepIndex(0, -1, 3)).toBe(2);
    expect(stepIndex(0, 1, 0)).toBe(-1);
  });
});

describe('buildTree', () => {
  const nodes = [
    { id: 'us', label: 'US', children: [{ id: 'a', label: 'A', value: 30, color: 10 }, { id: 'b', label: 'B', value: 10, color: -10 }] },
    { id: 'eu', label: 'EU', children: [{ id: 'c', label: 'C', value: 60, color: 5 }] },
    { id: 'a', label: 'dup', value: 99 },
  ];
  const tree = buildTree(nodes);
  it('sums branches, orders biggest first and ignores a repeated id', () => {
    expect(tree.roots.map((r) => r.id)).toEqual(['eu', 'us']);
    expect(tree.byId.get('us')?.value).toBe(40);
    expect(tree.total).toBe(100);
    expect(tree.byId.get('a')?.label).toBe('A');
  });
  it('takes the value-weighted mean of the children for a branch without a measure', () => {
    expect(tree.byId.get('us')?.color).toBeCloseTo((30 * 10 + 10 * -10) / 40, 10);
  });
  it('treats bad and negative leaf values as 0', () => {
    expect(buildTree([{ id: 'x', label: 'X', value: -4 }, { id: 'y', label: 'Y', value: NaN }]).total).toBe(0);
  });
  it('gives the path from the top and the level layout', () => {
    expect(pathOf(tree, 'b').map((n) => n.id)).toEqual(['us', 'b']);
    expect(pathOf(tree, null)).toEqual([]);
    const level = layoutLevel(tree, 'us', 200, 100);
    expect(level.map((t) => t.node.id)).toEqual(['a', 'b']);
    expect(sum(level.map((t) => t.rect.w * t.rect.h))).toBeCloseTo(20000, 4);
  });
});

describe('nearestTile', () => {
  const tiles = layoutLevel(buildTree([{ id: 'a', label: 'A', value: 50 }, { id: 'b', label: 'B', value: 30 }, { id: 'c', label: 'C', value: 20 }]), null, 300, 200);
  it('walks to a neighbour in the arrow direction and stops at an edge', () => {
    const a = tiles.find((t) => t.node.id === 'a')!;
    const other = tiles.filter((t) => t.node.id !== 'a');
    const dirs = (['left', 'right', 'up', 'down'] as const).map((d) => nearestTile(tiles, 'a', d));
    expect(dirs.filter(Boolean).length).toBeGreaterThan(0);
    // every hit lies on the asked side of the origin tile
    dirs.forEach((id, i) => {
      if (!id) return;
      const t = other.find((o) => o.node.id === id)!;
      const dx = t.rect.x + t.rect.w / 2 - (a.rect.x + a.rect.w / 2);
      const dy = t.rect.y + t.rect.h / 2 - (a.rect.y + a.rect.h / 2);
      expect([dx < 0, dx > 0, dy < 0, dy > 0][i]).toBe(true);
    });
    expect(nearestTile(tiles, 'missing', 'left')).toBeNull();
  });
});

describe('shadeOf and domainOf', () => {
  it('deepens with the measure on each side and never rests on colour alone (tone is named)', () => {
    expect(shadeOf(5, [-10, 10])).toEqual({ tone: 'gain', t: 0.5 });
    expect(shadeOf(-10, [-10, 10])).toEqual({ tone: 'loss', t: 1 });
    expect(shadeOf(40, [-10, 10]).t).toBe(1);
    expect(shadeOf(0, [-10, 10]).tone).toBe('flat');
    expect(shadeOf(null, [-10, 10]).tone).toBe('none');
    expect(shadeOf(0.01, [-10, 10]).t).toBe(0.15);
  });
  it('fits the largest measure in the tree, at least the floor', () => {
    const tree = buildTree([{ id: 'a', label: 'A', value: 1, color: -7 }, { id: 'b', label: 'B', value: 1, color: 3 }]);
    expect(domainOf(tree)).toEqual([-7, 7]);
    expect(domainOf(buildTree([{ id: 'a', label: 'A', value: 1, color: 0.2 }]), 1)).toEqual([-1, 1]);
  });
});

describe('zoom transforms', () => {
  const r = { x: 100, y: 50, w: 200, h: 100 };
  const apply = (css: string, px: number, py: number) => {
    const [, tx, ty, sx, sy] = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\((-?[\d.]+), (-?[\d.]+)\)/.exec(css)!.map(Number);
    return [px * sx + tx, py * sy + ty];
  };
  it('zoomed maps the tile onto the whole view', () => {
    expect(apply(zoomed(r, 400, 300), 100, 50)).toEqual([0, 0]);
    expect(apply(zoomed(r, 400, 300), 300, 150)).toEqual([400, 300]);
  });
  it('inside maps the whole view onto the tile', () => {
    expect(apply(inside(r, 400, 300), 0, 0)).toEqual([100, 50]);
    expect(apply(inside(r, 400, 300), 400, 300)).toEqual([300, 150]);
  });
});

const pos = (ticker: string, region: 'US' | 'EU'): Position => ({ id: ticker, ticker, region, currency: 'USD', quantity: 1, buy_price: 1, buy_date: '2024-01-01', created_at: '' });
const row = (ticker: string, region: 'US' | 'EU', value: number, cost: number): PortfolioRow => ({
  position: pos(ticker, region),
  valuation: { stale: false, marketValue: value, cost, gain: value - cost, gainPct: null, dayChange: 0 },
});
const stale: PortfolioRow = { position: pos('OLD', 'US'), valuation: { stale: true, reason: 'no-quote' } };

describe('holdings builders', () => {
  const rows = [row('AAPL', 'US', 300, 200), row('AAPL', 'US', 100, 100), row('MC.PA', 'EU', 500, 600), row('MSFT', 'US', 100, 100), stale];
  const holdings = pricedHoldings(rows);
  it('leaves out stale positions and merges lots of one ticker, biggest first', () => {
    expect(holdings.map((h) => h.ticker)).toEqual(['MC.PA', 'AAPL', 'MSFT']);
    expect(holdings[1]).toMatchObject({ value: 400, cost: 300, gain: 100 });
  });
  it('gives the donut the same values, so shares sum to 100', () => {
    const data = donutData(holdings);
    expect(sum(data.map((d) => d.value))).toBe(1000);
    expect(sum(shares(data.map((d) => d.value)))).toBe(100);
  });
  it('builds Region > holding with the region shaded by its own total gain over cost', () => {
    const tree = holdingsTree(holdings);
    expect(tree.map((r) => r.id)).toEqual(['region:US', 'region:EU']);
    const us = tree[0];
    expect(us.label).toBe('US');
    expect(us.children?.map((c) => c.label)).toEqual(['AAPL', 'MSFT']);
    expect(us.color).toBeCloseTo((100 / 400) * 100, 10); // (gain 100 + 0) over cost 400
    expect(tree[1].label).toBe('Europe');
    expect(tree[1].color).toBeCloseTo((-100 / 600) * 100, 10);
    expect(buildTreeTotal(tree)).toBe(1000);
  });
  it('is empty when nothing is priced', () => {
    expect(holdingsTree(pricedHoldings([stale]))).toEqual([]);
  });
});

const buildTreeTotal = (nodes: Parameters<typeof buildTree>[0]) => buildTree(nodes).total;
