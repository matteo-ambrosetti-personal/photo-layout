import { describe, expect, it } from 'vitest';
import { clampCentre, crossesFold, effectiveDpi, frameBoxMm, layoutPlacement, regionBoxMm, toneFilter } from '../../src/model/geometry';
import { newPlacement } from '../../src/model/geometry';
import { makeFormat, presetById } from '../../src/model/formats';
import type { Placement, Rotation } from '../../src/model/types';

const p = (over: Partial<Placement> = {}): Placement => ({ ...newPlacement('x'), ...over });

describe('layoutPlacement', () => {
  it('covers a square frame with a landscape image, centred', () => {
    const l = layoutPlacement(100, 100, 300, 200, p());
    expect(l.display.h).toBeCloseTo(100);
    expect(l.display.w).toBeCloseTo(150);
    expect(l.display.x).toBeCloseTo(-25);
    expect(l.visible).toEqual({ x: 0, y: 0, w: 100, h: 100 });
    expect(l.src.x).toBeCloseTo(1 / 6);
    expect(l.src.w).toBeCloseTo(2 / 3);
    expect(l.src.h).toBeCloseTo(1);
  });

  it('clamps the centre so a covering image never shows empty edges', () => {
    const l = layoutPlacement(100, 100, 300, 200, p({ cx: 0 }));
    expect(l.display.x).toBeCloseTo(0);
    expect(l.src.x).toBeCloseTo(0);
    expect(clampCentre(0.9, 0.5)).toBeCloseTo(0.75);
  });

  it('zoom crops a smaller window', () => {
    const l = layoutPlacement(100, 100, 200, 200, p({ zoom: 2, cx: 0.25, cy: 0.75 }));
    expect(l.src).toEqual({ x: 0, y: 0.5, w: 0.5, h: 0.5 });
  });

  it('contain fits the whole image and leaves bars', () => {
    const l = layoutPlacement(100, 100, 400, 200, p({ fit: 'contain' }));
    expect(l.visible.w).toBeCloseTo(100);
    expect(l.visible.h).toBeCloseTo(50);
    expect(l.visible.y).toBeCloseTo(25);
    expect(l.src).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it('maps rotated and flipped windows back to original pixels', () => {
    // Image 400x200, window = left half of the displayed image.
    const cases: [Rotation, boolean, { x: number; y: number; w: number; h: number }][] = [
      [0, false, { x: 0, y: 0, w: 0.5, h: 1 }],
      [0, true, { x: 0.5, y: 0, w: 0.5, h: 1 }],
      [180, false, { x: 0.5, y: 0, w: 0.5, h: 1 }],
    ];
    for (const [rotation, flipH, expected] of cases) {
      const l = layoutPlacement(100, 100, 400, 200, p({ rotation, flipH, cx: 0, cy: 0.5 }));
      // displayed window is u in [0, 0.5]
      expect(l.src.x).toBeCloseTo(expected.x);
      expect(l.src.w).toBeCloseTo(expected.w);
      expect(l.src.y).toBeCloseTo(expected.y);
      expect(l.src.h).toBeCloseTo(expected.h);
    }
  });

  it('90 degree rotation: top of displayed image is the left of the original', () => {
    // original 200 wide x 400 tall, rotated 90 -> displayed 400 x 200.
    // Frame 100x100 cover: displayed height 100, width 200; window top-left at cx=0.
    const l = layoutPlacement(100, 100, 200, 400, p({ rotation: 90, cx: 0, cy: 0.5 }));
    // displayed u in [0,0.5], v in [0,1]  -> original x = v in [0,1], y = 1-u in [0.5,1]
    expect(l.src.x).toBeCloseTo(0);
    expect(l.src.w).toBeCloseTo(1);
    expect(l.src.y).toBeCloseTo(0.5);
    expect(l.src.h).toBeCloseTo(0.5);
    const l270 = layoutPlacement(100, 100, 200, 400, p({ rotation: 270, cx: 0, cy: 0.5 }));
    // original x = 1 - v in [0,1], y = u in [0,0.5]
    expect(l270.src.y).toBeCloseTo(0);
    expect(l270.src.h).toBeCloseTo(0.5);
  });
});

describe('effectiveDpi', () => {
  it('computes ppi from the displayed size', () => {
    // 3000 px wide image filling a 254 mm (10 in) wide frame -> 300 ppi
    expect(effectiveDpi(254, 254, 3000, 3000, p())).toBeCloseTo(300);
    // zoom 2 halves it
    expect(effectiveDpi(254, 254, 3000, 3000, p({ zoom: 2 }))).toBeCloseTo(150);
  });
});

describe('frames and bleed', () => {
  const f = makeFormat(presetById('sq-30')!, 'spreads');
  it('region boxes for a spread', () => {
    expect(regionBoxMm(f, { kind: 'page' }, 'right')).toEqual({ x: 300, y: 0, w: 300, h: 300 });
    expect(regionBoxMm(f, { kind: 'page' }, 'full')).toEqual({ x: 0, y: 0, w: 600, h: 300 });
  });
  it('extends full-bleed frames on outer edges only', () => {
    const left = frameBoxMm(f, { kind: 'page' }, 'left', { x: 0, y: 0, w: 1, h: 1 });
    expect(left).toEqual({ x: -3, y: -3, w: 303, h: 306 });
    const right = frameBoxMm(f, { kind: 'page' }, 'right', { x: 0, y: 0, w: 1, h: 1 });
    expect(right).toEqual({ x: 300, y: -3, w: 303, h: 306 });
  });
  it('detects frames crossing the fold', () => {
    const sheet = { id: 's', kind: 'page' as const, regions: [] };
    expect(crossesFold(f, sheet, 'full', { x: 0.1, y: 0.1, w: 0.8, h: 0.8 })).toBe(true);
    expect(crossesFold(f, sheet, 'full', { x: 0.05, y: 0.1, w: 0.4, h: 0.8 })).toBe(false);
  });
});

describe('toneFilter', () => {
  it('builds filter strings', () => {
    expect(toneFilter(p())).toBe('none');
    expect(toneFilter(p({ tone: 'bw-neutral' }))).toBe('grayscale(1)');
    expect(toneFilter(p({ tone: 'colour', brightness: 1.1 }))).toBe('brightness(1.1)');
  });
});
