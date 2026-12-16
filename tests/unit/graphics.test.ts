import { describe, expect, it } from 'vitest';
import { backgroundCss, dashPattern, gradientGeometry, lineEnds, newShape, rebaseRect } from '../../src/model/graphics';
import { buildRenderSpec } from '../../src/export/renderSpec';
import { createProject, placePhoto, setSpreadMode } from '../../src/model/ops';
import { makeFormat, presetById } from '../../src/model/formats';
import { regionBoxMm } from '../../src/model/geometry';
import type { Photo } from '../../src/model/types';

const photo: Photo = {
  id: 'a',
  projectId: 'p',
  fileName: 'a.jpg',
  stem: 'a',
  original: { folderId: 'f', relativePath: 'a.jpg', fileName: 'a.jpg', size: 1, lastModified: 1, fingerprint: 'x', kind: 'jpeg', width: 3000, height: 2000 },
  developed: null,
  printSource: 'original',
  width: 3000,
  height: 2000,
  orientation: 1,
  captureDate: null,
  camera: null,
  colorProfile: null,
  proxyWidth: 100,
  proxyHeight: 100,
  rating: 0,
  importedAt: 0,
};

describe('gradients', () => {
  it('a linear gradient runs through the centre and reaches the corners, as in CSS', () => {
    const box = { x: 0, y: 0, w: 200, h: 100 };
    // 180deg: top to bottom
    const down = gradientGeometry({ type: 'linear', from: '#fff', to: '#000', angle: 180 }, box);
    if (down.type === 'linear') [down.x0 - 100, down.y0, down.x1 - 100, down.y1 - 100].forEach((v) => expect(v).toBeCloseTo(0));
    // 90deg: left to right
    const right = gradientGeometry({ type: 'linear', from: '#fff', to: '#000', angle: 90 }, box);
    if (right.type === 'linear') {
      expect(right.y0).toBeCloseTo(50);
      expect(right.y1).toBeCloseTo(50);
      expect(right.x0).toBeCloseTo(0);
      expect(right.x1).toBeCloseTo(200);
    }
    // 45deg on a square: corner to corner
    const diag = gradientGeometry({ type: 'linear', from: '#fff', to: '#000', angle: 45 }, { x: 0, y: 0, w: 100, h: 100 });
    if (diag.type === 'linear') {
      expect(diag.x0).toBeCloseTo(0);
      expect(diag.y0).toBeCloseTo(100);
      expect(diag.x1).toBeCloseTo(100);
      expect(diag.y1).toBeCloseTo(0);
    }
  });

  it('a radial gradient is a circle reaching the farthest corner', () => {
    expect(gradientGeometry({ type: 'radial', from: '#fff', to: '#000', angle: 0 }, { x: 10, y: 20, w: 60, h: 80 })).toEqual({ type: 'radial', cx: 40, cy: 60, r: 50, from: '#fff', to: '#000' });
    expect(backgroundCss({ background: '#123456', fill: { type: 'radial', from: '#fff', to: '#000', angle: 0 } })).toBe('radial-gradient(circle farthest-corner at 50% 50%, #fff, #000)');
    expect(backgroundCss({ background: '#123456', fill: null })).toBe('#123456');
  });
});

describe('lines and boxes', () => {
  it('lines may run in any direction and dashes scale with the thickness', () => {
    const e = lineEnds({ x: 0.8, y: 0.2, w: -0.6, h: 0.5 }, { x: 10, y: 0, w: 100, h: 200 });
    [e.x1 - 90, e.y1 - 40, e.x2 - 30, e.y2 - 140].forEach((v) => expect(v).toBeCloseTo(0));
    expect(dashPattern('dashed', 2)).toEqual({ dash: [6, 4], cap: 'butt' });
    expect(dashPattern('dotted', 2).cap).toBe('round');
    expect(dashPattern('solid', 2).dash).toEqual([]);
    const box = newShape('box', 'b', { w: 200, h: 100 }, false);
    // a square box in the middle of a wide page
    expect(box.rect.w * 200).toBeCloseTo(box.rect.h * 100);
    expect(box.rect.x + box.rect.w / 2).toBeCloseTo(0.5);
  });

  it('a rect moved to another region stays at the same place on the sheet', () => {
    const left = { x: 0, y: 0, w: 100, h: 100 };
    const full = { x: 0, y: 0, w: 200, h: 100 };
    const right = { x: 100, y: 0, w: 100, h: 100 };
    expect(rebaseRect({ x: 0.5, y: 0.1, w: 0.2, h: 0.3 }, right, full)).toEqual({ x: 0.75, y: 0.1, w: 0.1, h: 0.3 });
    expect(rebaseRect({ x: 0.1, y: 0.1, w: 0.2, h: 0.3 }, left, full)).toEqual({ x: 0.05, y: 0.1, w: 0.1, h: 0.3 });
  });

  it('the export draws the gradient, the photo border and the shapes where they are on the page', () => {
    const p = createProject('G', makeFormat(presetById('sq-20')!, 'single'), 1);
    const sheet = p.sheets.find((s) => s.kind === 'page')!;
    const region = sheet.regions[0];
    region.fill = { type: 'linear', from: '#ffffff', to: '#000000', angle: 180 };
    region.frames[0].border = { widthPt: 72 / 25.4, color: '#ff0000' }; // 1 mm
    placePhoto(p, { sheetId: sheet.id, regionId: region.id, frameId: region.frames[0].id }, photo.id);
    region.shapes.push({ id: 'l', kind: 'line', rect: { x: 0.1, y: 0.5, w: 0.8, h: 0 }, stroke: '#00ff00', strokePt: 72 / 25.4, dash: 'dashed', fill: null });
    region.shapes.push({ id: 'b', kind: 'box', rect: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }, stroke: '#0000ff', strokePt: 0, dash: 'solid', fill: '#ffff00' });
    const dpi = 25.4; // 1 px per mm, trim at the origin (no bleed)
    const spec = buildRenderSpec(p.format, sheet, { a: photo }, { dpi, includeBleed: false, splitSpreads: false });
    expect(spec.backgrounds[0].gradient).toMatchObject({ type: 'linear', from: '#ffffff', to: '#000000' });
    expect(spec.borders).toHaveLength(1);
    expect(spec.borders[0]).toMatchObject({ color: '#ff0000' });
    expect(spec.borders[0].widthPx).toBeCloseTo(1);
    expect(spec.borders[0].box).toEqual(spec.images[0].clip);
    const [line, box] = spec.shapes;
    expect(line).toMatchObject({ kind: 'line', stroke: '#00ff00', cap: 'butt' });
    if (line.kind === 'line') {
      expect(line.x1).toBeCloseTo(20);
      expect(line.x2).toBeCloseTo(180);
      expect(line.y1).toBeCloseTo(100);
    }
    expect(line.dash[0]).toBeCloseTo(3);
    expect(box).toMatchObject({ kind: 'box', fill: '#ffff00', widthPx: 0 });
    if (box.kind === 'box') expect(box.box.x).toBeCloseTo(50);
  });
});

describe('splitting and joining a spread', () => {
  it('keeps text, lines and boxes where they were, and the gradient', () => {
    const p = createProject('S', makeFormat(presetById('sq-20')!, 'spreads'), 2);
    const sheet = p.sheets.find((s) => s.kind === 'page' && s.regions.length === 2) ?? p.sheets.find((s) => s.kind === 'page')!;
    setSpreadMode(p, sheet.id, 'pages');
    const [left, right] = sheet.regions;
    right.fill = { type: 'radial', from: '#ffffff', to: '#333333', angle: 0 };
    left.fill = right.fill;
    right.shapes.push({ id: 's', kind: 'box', rect: { x: 0.5, y: 0.5, w: 0.2, h: 0.2 }, stroke: '#000', strokePt: 1, dash: 'solid', fill: null });
    setSpreadMode(p, sheet.id, 'spread');
    expect(sheet.regions).toHaveLength(1);
    const full = sheet.regions[0];
    expect(full.fill).toMatchObject({ type: 'radial' });
    expect(full.shapes).toHaveLength(1);
    expect(full.shapes[0].rect.x).toBeCloseTo(0.75);
    expect(full.shapes[0].rect.w).toBeCloseTo(0.1);
    setSpreadMode(p, sheet.id, 'pages');
    expect(sheet.regions[0].shapes).toHaveLength(0);
    expect(sheet.regions[1].shapes[0].rect.x).toBeCloseTo(0.5);
    expect(regionBoxMm(p.format, sheet, sheet.regions[1].side).x).toBeCloseTo(200);
  });
});
