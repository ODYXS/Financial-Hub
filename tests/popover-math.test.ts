// Popover placement: below and start-aligned by default, flips above near the bottom, stays inside the viewport padding.
import { describe, expect, it } from 'vitest';
import { placePopover } from '../src/components/popoverMath';

const trigger = { left: 100, top: 100, width: 22, height: 22 };
const panel = { width: 300, height: 140 };

describe('placePopover', () => {
  it('sits below the trigger, 6px away, aligned to its start', () => {
    const p = placePopover(trigger, panel, { width: 1280, height: 800 });
    expect(p).toMatchObject({ side: 'bottom', left: 100, top: 128 });
    expect(p.originX).toBe(11);
  });
  it('flips above when there is no room below but room above', () => {
    const p = placePopover({ ...trigger, top: 700 }, panel, { width: 1280, height: 800 });
    expect(p).toMatchObject({ side: 'top', top: 700 - 6 - 140 });
  });
  it('keeps the side with more room when neither fits', () => {
    const p = placePopover(trigger, panel, { width: 1280, height: 240 });
    expect(p.side).toBe('bottom');
    expect(p.top).toBe(90); // held 10px above the bottom edge
  });
  it('holds the panel 10px inside the right and left edges', () => {
    expect(placePopover({ ...trigger, left: 300 }, panel, { width: 360, height: 800 }).left).toBe(50);
    expect(placePopover({ ...trigger, left: 2 }, panel, { width: 360, height: 800 }).left).toBe(10);
    expect(placePopover(trigger, { width: 500, height: 100 }, { width: 360, height: 800 }).left).toBe(10); // wider than the room: pinned to the start pad
  });
});
