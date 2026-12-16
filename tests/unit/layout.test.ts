import { describe, expect, it } from 'vitest';
import { createProject, placePhoto, reflowProject } from '../../src/model/ops';
import { makeFormat, presetById } from '../../src/model/formats';
import { frameDpi } from '../../src/model/geometry';
import { activePages, bookPages, isUnprinted, printedHalf, readingOpenings, regionOfPage } from '../../src/model/bookPages';
import { preflight } from '../../src/export/preflight';
import { locatePage, planFor } from '../../src/export/printExports';
import { PRINTER_PAPERS, applyBook, sheetOf } from '../../src/model/rules';
import { paperById } from '../../src/model/production';
import { avoidZone } from '../../src/ui/editor/boxEdit';
import type { Photo } from '../../src/model/types';

const photo = (id: string, width: number, height: number) =>
  ({
    id,
    projectId: 'p',
    fileName: `${id}.jpg`,
    stem: id,
    original: null,
    developed: null,
    printSource: 'original',
    width,
    height,
    orientation: 1,
    captureDate: null,
    camera: null,
    colorProfile: 'sRGB IEC61966-2.1',
    proxyWidth: 800,
    proxyHeight: 600,
    rating: 0,
    picked: true,
    importedAt: 0,
  }) as Photo;

describe('print resolution', () => {
  it('canvas, inspector and preflight report the same dpi for a frame', () => {
    const p = createProject('Dpi', makeFormat(presetById('sq-30')!, 'spreads'), 2);
    const sheet = p.sheets[0];
    const region = sheet.regions[1];
    const frame = region.frames[0];
    placePhoto(p, { sheetId: sheet.id, regionId: region.id, frameId: frame.id }, 'a');
    const photos = { a: photo('a', 2400, 1600) };
    const dpi = frameDpi(p.format, sheet, region.side, frame, photos.a)!;
    expect(dpi).toBeGreaterThan(100);
    expect(dpi).toBeLessThan(290);
    const issue = preflight(p, photos, { a: 'linked' }).find((i) => i.frameId === frame.id && /dpi/.test(i.message));
    expect(issue?.message).toContain(`${Math.round(dpi)} dpi`);
  });

  it('has no dpi for an empty frame', () => {
    const p = createProject('Dpi', makeFormat(presetById('sq-30')!, 'spreads'), 1);
    const sheet = p.sheets[0];
    expect(frameDpi(p.format, sheet, 'left', sheet.regions[0].frames[0], photo('a', 100, 100))).toBeNull();
  });
});

describe('reading order', () => {
  it('opens on page 1 alone and ends on an even page alone', () => {
    expect(readingOpenings(8)).toEqual([
      { left: null, right: 1 },
      { left: 2, right: 3 },
      { left: 4, right: 5 },
      { left: 6, right: 7 },
      { left: 8, right: null },
    ]);
    expect(readingOpenings(3)).toEqual([
      { left: null, right: 1 },
      { left: 2, right: 3 },
    ]);
    expect(readingOpenings(0)).toEqual([]);
  });

  it('a booklet shows page 1 and the last page without the insides of the cover', () => {
    const p = createProject('Booklet', makeFormat(presetById('sq-30')!, 'spreads'), 10);
    applyBook(p, { w: 148, h: 210, techniqueId: 'saddle', paper: { ...paperById('office-80')! }, pages: 8 });
    const map = bookPages(p);
    expect(map.pages).toHaveLength(8);
    expect(printedHalf(map, 0)).toBe('right');
    expect(printedHalf(map, 1)).toBeNull();
    expect(printedHalf(map, p.sheets.length - 1)).toBe('left');
  });

  it('finds where each page prints', () => {
    const p = createProject('Booklet', makeFormat(presetById('sq-30')!, 'spreads'), 10);
    // On A4 each folded sheet holds one form: A5 pages back to back
    applyBook(p, { w: 148, h: 210, techniqueId: 'saddle', paper: { ...paperById('office-80')! }, pages: 8, sheet: sheetOf(PRINTER_PAPERS[0]) });
    reflowProject(p);
    const plan = planFor(p);
    // Sheet 1: front [8 | 1], back [2 | 7]; sheet 2: front [6 | 3], back [4 | 5]
    expect(locatePage(plan, 1)).toEqual({ sheet: 0, back: false });
    expect(locatePage(plan, 2)).toEqual({ sheet: 0, back: true });
    expect(locatePage(plan, 3)).toEqual({ sheet: 1, back: false });
    expect(locatePage(plan, 5)).toEqual({ sheet: 1, back: true });
    expect(locatePage(plan, 9)).toBeNull();
  });
});

/** Places a photo in every frame that prints (not on the insides of the covers). */
function fillPrinted(p: ReturnType<typeof createProject>) {
  const map = bookPages(p);
  p.sheets.forEach((sheet, sheetIndex) => {
    for (const region of sheet.regions) {
      if (isUnprinted(map, sheetIndex, region.side)) continue;
      for (const frame of region.frames) placePhoto(p, { sheetId: sheet.id, regionId: region.id, frameId: frame.id }, 'a');
    }
  });
}

describe('the page being edited', () => {
  const zine = () => {
    const p = createProject('Zine', makeFormat(presetById('sq-30')!, 'spreads'), 10);
    applyBook(p, { w: 74, h: 105, techniqueId: 'mini-zine-8', paper: { ...paperById('office-80')! }, pages: 8 });
    reflowProject(p);
    return p;
  };

  it('is one page of a spread, not both', () => {
    const p = zine();
    const map = bookPages(p);
    const spread = map.pages.find((pg) => pg.number === 6)!.sheetIndex;
    expect(map.pages.find((pg) => pg.number === 7)!.sheetIndex).toBe(spread);
    const [left, right] = p.sheets[spread].regions;
    expect(activePages(p, map, spread, left.id).map((pg) => pg.number)).toEqual([6]);
    expect(activePages(p, map, spread, right.id).map((pg) => pg.number)).toEqual([7]);
    // Nothing selected: the first page of the spread.
    expect(activePages(p, map, spread, null).map((pg) => pg.number)).toEqual([6]);
    // Page 1 sits next to the inside of the front cover, which is never the page being edited.
    expect(activePages(p, map, 0, null).map((pg) => pg.number)).toEqual([1]);
  });

  it('clicking a page on the printed sheet finds its region', () => {
    const p = zine();
    const map = bookPages(p);
    const seven = map.pages.find((pg) => pg.number === 7)!;
    const region = regionOfPage(p, seven)!;
    expect(region.side).toBe('right');
    expect(activePages(p, map, seven.sheetIndex, region.id).map((pg) => pg.number)).toEqual([7]);
  });
});

describe('empty frames', () => {
  const photos = { a: photo('a', 6000, 4000) };
  const emptyIssue = (p: ReturnType<typeof createProject>) => preflight(p, photos, { a: 'linked' }).find((i) => /empty frames/.test(i.message));

  it('ignores the insides of the covers of a filled zine', () => {
    const p = createProject('Zine', makeFormat(presetById('sq-30')!, 'spreads'), 10);
    applyBook(p, { w: 74, h: 105, techniqueId: 'mini-zine-8', paper: { ...paperById('office-80')! }, pages: 8 });
    reflowProject(p);
    fillPrinted(p);
    expect(bookPages(p).unprinted).toHaveLength(2);
    expect(emptyIssue(p)).toBeUndefined();
  });

  it('ignores them on a filled folded booklet too, but still reports a page left empty', () => {
    const p = createProject('Booklet', makeFormat(presetById('sq-30')!, 'spreads'), 10);
    applyBook(p, { w: 148, h: 210, techniqueId: 'saddle', paper: { ...paperById('office-80')! }, pages: 8 });
    reflowProject(p);
    fillPrinted(p);
    expect(emptyIssue(p)).toBeUndefined();
    const spread = p.sheets[2];
    spread.regions[0].frames[0].placement = null;
    expect(emptyIssue(p)?.message).toMatch(/^Pages 4-5 has empty frames/);
  });
});

describe('binding margin', () => {
  const zoneLeft = { x: 0, y: 0, w: 12, h: 200 };
  const zoneRight = { x: 138, y: 0, w: 12, h: 200 };
  it('slides a moved frame out of the binding', () => {
    expect(avoidZone({ x: 5, y: 10, w: 50, h: 50 }, 'move', zoneLeft, 150)).toMatchObject({ x: 12, w: 50 });
    expect(avoidZone({ x: 100, y: 10, w: 50, h: 50 }, 'move', zoneRight, 150)).toMatchObject({ x: 88, w: 50 });
  });
  it('stops a resized edge at the binding', () => {
    expect(avoidZone({ x: 4, y: 10, w: 60, h: 50 }, 'w', zoneLeft, 150)).toMatchObject({ x: 12, w: 52 });
    expect(avoidZone({ x: 90, y: 10, w: 55, h: 50 }, 'e', zoneRight, 150)).toMatchObject({ x: 90, w: 48 });
  });
  it('leaves frames clear of the binding alone', () => {
    const box = { x: 20, y: 10, w: 50, h: 50 };
    expect(avoidZone(box, 'move', zoneLeft, 150)).toBe(box);
    expect(avoidZone(box, 'move', null, 150)).toBe(box);
  });
});
