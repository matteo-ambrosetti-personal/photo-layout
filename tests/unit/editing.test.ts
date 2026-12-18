import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { applyTemplate, createProject, duplicateItem, setBackground, setSpacing } from '../../src/model/ops';
import { makeFormat, presetById } from '../../src/model/formats';
import { findTemplate } from '../../src/model/templates';
import { regionBoxMm, regionGapMm, regionMarginMm, PT_TO_MM } from '../../src/model/geometry';
import { alignRect, copyRect, moveRect, newShape, newTextBox } from '../../src/model/graphics';
import { fitTextRect, LINE_HEIGHT, valignOffset } from '../../src/model/text';
import { buildRenderSpec } from '../../src/export/renderSpec';
import type { Project, Rect } from '../../src/model/types';

// Text is measured on a canvas; in Node every character is 2 mm wide (20 px at the layout scale).
const measure = { font: '', measureText: (s: string) => ({ width: s.length * 20 }) };
beforeAll(() => {
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext() {
        return measure;
      }
    },
  );
});
afterAll(() => vi.unstubAllGlobals());

function album(): Project {
  const p = createProject('Editing', makeFormat(presetById('sq-30')!, 'spreads'), 3);
  for (const s of p.sheets) for (const r of s.regions) applyTemplate(p.format, s, r, findTemplate('p2-cols')!);
  return p;
}

const frames = (p: Project, sheet: number, region: number) => JSON.stringify(p.sheets[sheet].regions[region].frames.map((f) => f.rect));
const close = (a: Rect, b: Rect) => (['x', 'y', 'w', 'h'] as const).forEach((k) => expect(a[k]).toBeCloseTo(b[k], 6));

describe('margin and gap: one page, both pages or the whole book', () => {
  it('this page: only this page changes, and its photos move in', () => {
    const p = album();
    const before = [frames(p, 1, 0), frames(p, 1, 1), frames(p, 2, 0)];
    const r = p.sheets[1].regions[0];
    setSpacing(p, { sheetIndex: 1, regionId: r.id }, 'page', { margin: 20 });
    expect(r.marginMm).toBe(20);
    expect(r.gapMm).toBeNull();
    expect(p.sheets[1].regions[1].marginMm).toBeNull();
    expect(p.format.marginMm).not.toBe(20);
    expect(frames(p, 1, 0)).not.toBe(before[0]);
    expect(frames(p, 1, 1)).toBe(before[1]);
    expect(frames(p, 2, 0)).toBe(before[2]);
    // The photos start at the new margin.
    const rb = regionBoxMm(p.format, p.sheets[1], r.side);
    expect(Math.min(...r.frames.map((f) => f.rect.y * rb.h))).toBeCloseTo(20, 1);
  });

  it('both pages: the two pages of the spread change together, nothing else', () => {
    const p = album();
    const [a, b] = p.sheets[1].regions;
    setSpacing(p, { sheetIndex: 1, regionId: a.id }, 'sheet', { gap: 9 });
    expect([a.gapMm, b.gapMm]).toEqual([9, 9]);
    expect([a.marginMm, b.marginMm]).toEqual([null, null]);
    expect(p.sheets[0].regions.every((r) => r.gapMm === null)).toBe(true);
  });

  it('whole book: the book changes, the pages with their own value follow it, and only that value', () => {
    const p = album();
    const own = p.sheets[1].regions[0];
    setSpacing(p, { sheetIndex: 1, regionId: own.id }, 'page', { margin: 20, gap: 9 });
    const other = frames(p, 2, 1);
    setSpacing(p, { sheetIndex: 0, regionId: p.sheets[0].regions[0].id }, 'book', { margin: 14 });
    expect(p.format.marginMm).toBe(14);
    expect(own.marginMm).toBeNull();
    // The page keeps its own gap: only the margin was set for the whole book.
    expect(own.gapMm).toBe(9);
    expect(regionGapMm(p.format, own)).toBe(9);
    for (const s of p.sheets) for (const r of s.regions) expect(regionMarginMm(p.format, r)).toBe(14);
    expect(frames(p, 2, 1)).not.toBe(other);
  });

  it('back to the book: clearing both values on a page', () => {
    const p = album();
    const r = p.sheets[1].regions[1];
    setSpacing(p, { sheetIndex: 1, regionId: r.id }, 'page', { margin: 20, gap: 9 });
    const custom = frames(p, 1, 1);
    setSpacing(p, { sheetIndex: 1, regionId: r.id }, 'page', { margin: null, gap: null });
    expect([r.marginMm, r.gapMm]).toEqual([null, null]);
    expect(frames(p, 1, 1)).not.toBe(custom);
    expect(frames(p, 1, 1)).toBe(frames(p, 1, 0));
  });
});

describe('text in its box: top, middle or bottom', () => {
  it('the first line starts lower in the box for middle and bottom', () => {
    expect(valignOffset(undefined, 100, 2, 10)).toBe(0);
    expect(valignOffset('top', 100, 2, 10)).toBe(0);
    expect(valignOffset('middle', 100, 2, 10)).toBe(40);
    expect(valignOffset('bottom', 100, 2, 10)).toBe(80);
    // Too many lines for the box: they spill out evenly above and below.
    expect(valignOffset('middle', 10, 3, 10)).toBe(-10);
  });

  it('exports place the lines where the page shows them', () => {
    const p = album();
    const sheet = p.sheets[1];
    const r = sheet.regions[0];
    const rb = regionBoxMm(p.format, sheet, r.side);
    for (const valign of ['top', 'middle', 'bottom'] as const) r.texts.push({ ...newTextBox(valign, r, rb), text: 'One line', valign, rect: { x: 0.1, y: 0.1, w: 0.8, h: 0.5 } });
    const dpi = 254;
    const spec = buildRenderSpec(p.format, sheet, {}, { dpi, includeBleed: false, splitSpreads: false });
    const [top, middle, bottom] = spec.texts;
    const boxH = 0.5 * rb.h * (dpi / 25.4);
    const lineH = 24 * PT_TO_MM * (dpi / 25.4) * LINE_HEIGHT;
    expect(top.offsetPx).toBe(0);
    expect(middle.offsetPx).toBeCloseTo((boxH - lineH) / 2, 6);
    expect(bottom.offsetPx).toBeCloseTo(boxH - lineH, 6);
  });

  it('fit box to text keeps the lines where they are', () => {
    const rb = { x: 0, y: 0, w: 200, h: 200 };
    const base = { ...newTextBox('t', { side: 'left', background: '#ffffff', fill: null }, rb), text: 'Hello', fontSizePt: 24 };
    const need = Math.ceil(24 * PT_TO_MM * LINE_HEIGHT * 2) / 2;
    const rect = { x: 0.1, y: 0.2, w: 0.5, h: 0.4 };
    const top = fitTextRect({ ...base, rect, valign: 'top' }, rb, measure);
    expect(top.y).toBe(0.2);
    expect(top.h * 200).toBeCloseTo(need, 6);
    const middle = fitTextRect({ ...base, rect, valign: 'middle' }, rb, measure);
    expect((middle.y + middle.h / 2) * 200).toBeCloseTo(80, 6);
    const bottom = fitTextRect({ ...base, rect, valign: 'bottom' }, rb, measure);
    expect((bottom.y + bottom.h) * 200).toBeCloseTo(120, 6);
    // 'Hello there' is 22 mm wide here: in a 15 mm box it wraps onto two lines.
    const two = fitTextRect({ ...base, text: 'Hello there', rect: { ...rect, w: 0.075 }, valign: 'top' }, rb, measure);
    expect(two.h * 200).toBeCloseTo(Math.ceil(2 * 24 * PT_TO_MM * LINE_HEIGHT * 2) / 2, 6);
  });
});

describe('moving, lining up and copying texts, lines and boxes', () => {
  const page = { w: 200, h: 100 };

  it('moves by millimetres and stops at the page edge', () => {
    close(moveRect({ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, page, 2, 1), { x: 0.11, y: 0.11, w: 0.2, h: 0.2 });
    // 10 mm left from 4 mm in: stops at the edge.
    close(moveRect({ x: 0.02, y: 0.5, w: 0.2, h: 0.2 }, page, -10, 0), { x: 0, y: 0.5, w: 0.2, h: 0.2 });
    // Already hanging off the page (into the bleed): may come back, never further out.
    close(moveRect({ x: -0.05, y: 0.5, w: 0.2, h: 0.2 }, page, -2, 0), { x: -0.05, y: 0.5, w: 0.2, h: 0.2 });
    close(moveRect({ x: -0.05, y: 0.5, w: 0.2, h: 0.2 }, page, 2, 0), { x: -0.04, y: 0.5, w: 0.2, h: 0.2 });
    // A line drawn right to left: its left end is x + w.
    close(moveRect({ x: 0.5, y: 0.5, w: -0.45, h: 0 }, page, -20, 0), { x: 0.45, y: 0.5, w: -0.45, h: 0 });
  });

  it('lines up with the margins and the middle of the page', () => {
    const r = { x: 0.3, y: 0.3, w: 0.2, h: 0.2 };
    close(alignRect(r, page, 10, 'left'), { ...r, x: 0.05 });
    close(alignRect(r, page, 10, 'right'), { ...r, x: 0.75 });
    close(alignRect(r, page, 10, 'center'), { ...r, x: 0.4 });
    close(alignRect(r, page, 10, 'top'), { ...r, y: 0.1 });
    close(alignRect(r, page, 10, 'bottom'), { ...r, y: 0.7 });
    close(alignRect(r, page, 10, 'middle'), { ...r, y: 0.4 });
    // A line drawn bottom-right to top-left is lined up by its ends, whichever way it runs.
    const line = { x: 0.6, y: 0.8, w: -0.2, h: -0.4 };
    close(alignRect(line, page, 10, 'left'), { ...line, x: 0.25 });
    close(alignRect(line, page, 10, 'top'), { ...line, y: 0.5 });
  });

  it('a copy goes 5 mm lower and to the right, or the other way at the page edge', () => {
    close(copyRect({ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, page), { x: 0.125, y: 0.15, w: 0.2, h: 0.2 });
    close(copyRect({ x: 0.8, y: 0.8, w: 0.2, h: 0.2 }, page), { x: 0.775, y: 0.75, w: 0.2, h: 0.2 });
  });

  it('duplicates a text or a line right after the original, so it draws above it', () => {
    const p = album();
    const sheet = p.sheets[1];
    const r = sheet.regions[0];
    const rb = regionBoxMm(p.format, sheet, r.side);
    r.texts.push(newTextBox('t1', r, rb));
    r.shapes.push(newShape('line', 'l1', rb, false), newShape('box', 'b1', rb, false));
    const t = duplicateItem(p, 1, r.id, 'text', 't1');
    expect(t).toBeTruthy();
    expect(r.texts.map((x) => x.id)).toEqual(['t1', t]);
    expect(r.texts[1].text).toBe(r.texts[0].text);
    expect((r.texts[1].rect.x - r.texts[0].rect.x) * rb.w).toBeCloseTo(5, 6);
    const l = duplicateItem(p, 1, r.id, 'shape', 'l1');
    expect(r.shapes.map((x) => x.id)).toEqual(['l1', l, 'b1']);
    expect(duplicateItem(p, 1, r.id, 'shape', 'nope')).toBeNull();
  });
});

describe('page background for a page, both pages or the whole book', () => {
  const bg = (p: Project) => p.sheets.map((s) => s.regions.map((r) => r.background));
  it('this page: only that page changes', () => {
    const p = album();
    const r = p.sheets[1].regions[1];
    setBackground(p, { sheetIndex: 1, regionId: r.id }, 'page', (x) => void (x.background = '#111111'));
    expect(bg(p).flat().filter((c) => c === '#111111')).toHaveLength(1);
    expect(r.background).toBe('#111111');
  });

  it('both pages: the spread takes the page background, gradient included', () => {
    const p = album();
    const [a, b] = p.sheets[1].regions;
    setBackground(p, { sheetIndex: 1, regionId: a.id }, 'sheet', (x) => void (x.fill = { type: 'linear', from: '#ff0000', to: '#0000ff', angle: 90 }));
    expect(b.fill).toEqual(a.fill);
    expect(b.fill).not.toBe(a.fill);
    expect(p.sheets[2].regions.every((r) => !r.fill)).toBe(true);
  });

  it('whole book: every page of the same kind, not the cover', () => {
    const p = album();
    const cover = p.sheets.find((s) => s.kind === 'cover');
    const coverBg = cover?.regions.map((r) => r.background);
    setBackground(p, { sheetIndex: 1, regionId: p.sheets[1].regions[0].id }, 'book', (x) => void (x.background = '#ece4d4'));
    for (const s of p.sheets.filter((x) => x.kind === 'page')) for (const r of s.regions) expect(r.background).toBe('#ece4d4');
    if (cover) expect(cover.regions.map((r) => r.background)).toEqual(coverBg);
  });
});
