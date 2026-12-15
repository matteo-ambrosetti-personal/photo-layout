import { describe, expect, it } from 'vitest';
import { applyTemplate, createProject, dropPhotosOnRegion, isPicked, normalisePicks, photoUsage, placePhoto, setFormat, setSpreadMode, sheetLabel, swapFrames } from '../../src/model/ops';
import type { Photo } from '../../src/model/types';
import { makeFormat, presetById } from '../../src/model/formats';
import { findTemplate } from '../../src/model/templates';

const mk = () => createProject('Test', makeFormat(presetById('sq-30')!, 'spreads'), 3);

describe('project ops', () => {
  it('creates spreads with left and right regions', () => {
    const p = mk();
    expect(p.sheets).toHaveLength(3);
    expect(p.sheets[0].regions.map((r) => r.side)).toEqual(['left', 'right']);
    expect(sheetLabel(p, 1)).toBe('Pages 3-4');
  });

  it('drops several photos and switches layout to fit them', () => {
    const p = mk();
    const s = p.sheets[0];
    dropPhotosOnRegion(p, s.id, s.regions[0].id, ['a', 'b', 'c'], 'colour');
    const r = s.regions[0];
    expect(r.frames).toHaveLength(3);
    expect(r.frames.map((f) => f.placement?.photoId)).toEqual(['a', 'b', 'c']);
    expect(photoUsage(p).get('b')).toBe(1);
  });

  it('keeps photos when changing template', () => {
    const p = mk();
    const s = p.sheets[0];
    const r = s.regions[0];
    placePhoto(p, { sheetId: s.id, regionId: r.id, frameId: r.frames[0].id }, 'a');
    applyTemplate(p.format, s, r, findTemplate('p2-cols')!);
    expect(r.frames[0].placement?.photoId).toBe('a');
    expect(r.frames[1].placement).toBeNull();
  });

  it('swaps photos between frames on different sheets', () => {
    const p = mk();
    const [s1, s2] = p.sheets;
    const a = { sheetId: s1.id, regionId: s1.regions[0].id, frameId: s1.regions[0].frames[0].id };
    const b = { sheetId: s2.id, regionId: s2.regions[1].id, frameId: s2.regions[1].frames[0].id };
    placePhoto(p, a, 'x');
    swapFrames(p, a, b);
    expect(s1.regions[0].frames[0].placement).toBeNull();
    expect(s2.regions[1].frames[0].placement?.photoId).toBe('x');
  });

  it('converts a spread to one panoramic region and back', () => {
    const p = mk();
    const s = p.sheets[0];
    placePhoto(p, { sheetId: s.id, regionId: s.regions[0].id, frameId: s.regions[0].frames[0].id }, 'a');
    placePhoto(p, { sheetId: s.id, regionId: s.regions[1].id, frameId: s.regions[1].frames[0].id }, 'b');
    setSpreadMode(p, s.id, 'spread');
    expect(s.regions).toHaveLength(1);
    expect(s.regions[0].frames.map((f) => f.placement?.photoId)).toEqual(['a', 'b']);
    setSpreadMode(p, s.id, 'pages');
    expect(s.regions.map((r) => r.frames.map((f) => f.placement?.photoId))).toEqual([['a'], ['b']]);
  });

  it('reflows template frames when the format changes', () => {
    const p = mk();
    const before = p.sheets[0].regions[0].frames[0].rect.x;
    setFormat(p, { ...p.format, widthMm: 200, heightMm: 300, presetId: null });
    const after = p.sheets[0].regions[0].frames[0].rect.x;
    expect(after).toBeCloseTo(10 / 200);
    expect(before).toBeCloseTo(10 / 300);
  });
});

describe('picked photos', () => {
  const photo = (id: string, picked?: boolean) =>
    ({ id, projectId: 'p', fileName: `${id}.jpg`, stem: id, original: null, developed: null, printSource: 'original', width: 3000, height: 2000, orientation: 1, captureDate: null, camera: null, colorProfile: null, proxyWidth: 1600, proxyHeight: 1067, rating: 0, picked, importedAt: 0 }) as Photo;

  it('albums from before picking count placed photos as picked', () => {
    const p = mk();
    const sheet = p.sheets[1];
    placePhoto(p, { sheetId: sheet.id, regionId: sheet.regions[0].id, frameId: sheet.regions[0].frames[0].id }, 'a');
    const fixed = normalisePicks(p, [photo('a'), photo('b'), photo('c', true), photo('d', false)]);
    expect(fixed.map((x) => [x.id, x.picked])).toEqual([
      ['a', true],
      ['b', false],
    ]);
  });

  it('a placed photo is picked even when its flag says no', () => {
    const p = mk();
    const sheet = p.sheets[1];
    placePhoto(p, { sheetId: sheet.id, regionId: sheet.regions[0].id, frameId: sheet.regions[0].frames[0].id }, 'd');
    const used = photoUsage(p);
    expect(isPicked(photo('d', false), used)).toBe(true);
    expect(isPicked(photo('e', false), used)).toBe(false);
    expect(isPicked(photo('f', true), used)).toBe(true);
  });
});
