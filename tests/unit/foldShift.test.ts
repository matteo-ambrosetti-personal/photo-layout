import { describe, expect, it } from 'vitest';
import { impose } from '../../src/export/imposition';
import { digitStrokes, shiftTestLines } from '../../src/export/printExports';
import { canEstimateShift, estimatePageShift, foldLossMm, halvesApart, rightHalfPages, shiftFromRulers } from '../../src/model/foldShift';
import { defaultProduction, withTechnique } from '../../src/model/production';
import type { Production } from '../../src/model/types';

const A4 = { presetId: 'A4', widthMm: 210, heightMm: 297 };
const zine = (patch: Partial<Production> = {}): Production => ({ ...withTechnique(defaultProduction(), 'mini-zine-8'), sheet: A4, marks: { crop: false, fold: false, labels: false }, printerMarginMm: 0, ...patch });
const plan = (patch: Partial<Production> = {}) => impose({ pageCount: 8, trimW: 74.25, trimH: 105, bleed: 0, prod: zine(patch) });

describe('zine page shift', () => {
  it('estimates the shift from the paper thickness: the cover loses the most', () => {
    const thin = estimatePageShift('mini-zine-8', 0.1)!;
    const thick = estimatePageShift('mini-zine-8', 0.2)!;
    // The cover fold wraps six layers: pages 1 and 8 move away from the spine by half of what it takes.
    expect(thin[1]).toBeCloseTo(foldLossMm(6, 0.1) / 2, 2);
    expect(thin[1]).toBeGreaterThan(0.2);
    expect(thin[1]).toBeLessThan(0.4);
    // Page 8 has its spine on the right (seen from the back) and a small fold at its fore-edge.
    expect(thin[8]).toBeLessThan(0);
    expect(Math.abs(thin[8])).toBeLessThan(thin[1]);
    // Thicker paper, larger shifts; pages with the same fold on both sides do not move.
    expect(thick[1]).toBeCloseTo(2 * thin[1], 1);
    expect(thin[3]).toBe(0);
    expect(thin[7]).toBe(0);
    // Every estimate is well under a millimetre on office paper.
    expect(Object.values(thin).every((v) => Math.abs(v) < 1)).toBe(true);
  });

  it('has no estimate for zines it has no model of', () => {
    expect(canEstimateShift('zine-16-tslit')).toBe(false);
    expect(estimatePageShift('zine-16-tslit', 0.1)).toBeNull();
  });

  it('reads the test sheet: half the difference, towards the side with more ruler left', () => {
    expect(shiftFromRulers(6, 8)).toBe(1);
    expect(shiftFromRulers(8, 7)).toBe(-0.5);
    expect(shiftFromRulers(8, 8)).toBe(0);
  });

  it('moves the halves of the sheet apart, whichever way up the pages are printed', () => {
    expect(rightHalfPages('mini-zine-8')).toEqual([1, 2, 3, 8]);
    const apart = halvesApart('mini-zine-8', 0.5);
    const p = plan({ pageShiftMm: apart });
    const sheetX = Object.fromEntries(p.sheets[0].front.slots.map((s) => [s.page, s.nudgeMm]));
    // On the printed sheet pages 1, 2, 3 and 8 move right and the others left, upside-down rows included.
    for (const n of [1, 2, 3, 8]) expect(sheetX[n]).toBeCloseTo(0.5);
    for (const n of [4, 5, 6, 7]) expect(sheetX[n]).toBeCloseTo(-0.5);
    // As read, the upside-down pages 2 and 3 move left.
    expect(apart[2]).toBe(-0.5);
    expect(apart[1]).toBe(0.5);
  });

  it('turns a page shift into a sheet shift the other way for pages printed upside down', () => {
    const p = plan({ pageShiftMm: { 1: 1, 2: 1 } });
    const slots = p.sheets[0].front.slots;
    const one = slots.find((s) => s.page === 1)!;
    const two = slots.find((s) => s.page === 2)!;
    expect(one.rotation).toBe(0);
    expect(one.nudgeMm).toBeCloseTo(1);
    expect(two.rotation).toBe(180);
    expect(two.nudgeMm).toBeCloseTo(-1);
    // No shift set, no nudge.
    expect(plan().sheets[0].front.slots.every((s) => !s.nudgeMm)).toBe(true);
  });

  it('forgets the shifts when the design changes', () => {
    const z = zine({ pageShiftMm: { 1: 0.4 } });
    expect(withTechnique(z, 'mini-zine-8').pageShiftMm).toEqual({ 1: 0.4 });
    expect(withTechnique(z, 'saddle').pageShiftMm).toBeUndefined();
  });

  it('draws a frame, rulers and the page number on every page of the test sheet', () => {
    const p = plan();
    const lines = shiftTestLines(p.sheets[0].front, p.sheetH);
    // 8 pages × (4 frame sides + 2 heights × (2 rulers + 2 × 8 ticks) + digit strokes + arrow)
    expect(lines.length).toBeGreaterThan(8 * (4 + 2 * (2 + 16)));
    expect(digitStrokes('8', 0, 0, 10)).toHaveLength(7);
    expect(digitStrokes('1', 0, 0, 10)).toHaveLength(2);
  });
});
