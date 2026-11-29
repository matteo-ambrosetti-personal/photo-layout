import { describe, expect, it } from 'vitest';
import { BUILTIN_TEMPLATES, findTemplate, templateCount, templateRects } from '../../src/model/templates';

describe('templateRects', () => {
  it('applies margin and gap in millimetres', () => {
    const t = findTemplate('p2-cols')!;
    const rects = templateRects(t, 300, 300, 10, 4);
    expect(rects).toHaveLength(2);
    // content width 280, minus gap 4 = 276, each 138 mm
    expect(rects[0].x * 300).toBeCloseTo(10);
    expect(rects[0].w * 300).toBeCloseTo(138);
    expect(rects[1].x * 300).toBeCloseTo(152);
    expect(rects[0].h * 300).toBeCloseTo(280);
  });

  it('full bleed ignores margin', () => {
    const rects = templateRects(findTemplate('p1-bleed')!, 200, 300, 10, 4);
    expect(rects[0]).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it('spans cells across tracks', () => {
    const rects = templateRects(findTemplate('p3-big-left')!, 300, 300, 0, 0);
    expect(rects[0].h).toBeCloseTo(1);
    expect(rects[0].w).toBeCloseTo(2 / 3);
  });

  it('every template stays inside its region and has no overlaps', () => {
    for (const t of BUILTIN_TEMPLATES) {
      for (const [w, h] of [[300, 300], [297, 210], [600, 300], [210, 297]]) {
        const rects = templateRects(t, w, h, 10, 4);
        expect(rects.length).toBe(templateCount(t));
        for (const r of rects) {
          expect(r.x).toBeGreaterThanOrEqual(-1e-9);
          expect(r.y).toBeGreaterThanOrEqual(-1e-9);
          expect(r.x + r.w).toBeLessThanOrEqual(1 + 1e-9);
          expect(r.y + r.h).toBeLessThanOrEqual(1 + 1e-9);
        }
        for (let i = 0; i < rects.length; i++)
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i];
            const b = rects[j];
            const overlap = a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9;
            expect(overlap, `${t.id} frames ${i} and ${j}`).toBe(false);
          }
      }
    }
  });

  it('template ids are unique', () => {
    const ids = BUILTIN_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
