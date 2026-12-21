import { describe, expect, it } from 'vitest';
import { zine } from '../../books/zine/kind';
import { contentOf, emptyPage, fillEmpty, fitPages, isCovered, newDoc, PAPERS, planOf, sheetSize, spreadsOf, usedPhotos, withPhoto } from '../../src/studio/book';
import { pageArt } from '../../src/studio/pageArt';
import type { BookDoc, Design, PhotoInfo, PrintSide, Slot } from '../../src/studio/types';
import { anyFolding, mid, sheetCells, type Face } from './foldsim';

const design = (id: string): Design => zine.designs.find((d) => d.id === id)!;
const measurer = { font: '', measureText: (s: string) => ({ width: s.length * 20 }) };
const photo = (id: string, width = 3000, height = 2000): PhotoInfo => ({ id, name: `${id}.jpg`, width, height, key: id });
const docWith = (id: string, photos: PhotoInfo[] = []): BookDoc => {
  const count = design(id).pages.start;
  return { ...newDoc(zine), design: id, count, pages: fitPages([], count), photos };
};

function faces(side: PrintSide, cols: number, rows: number, sheet: { w: number; h: number }): Face[][] {
  const out: Face[][] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ page: null, rot: 0 as const })));
  for (const s of side.slots) out[Math.round((s.y / sheet.h) * rows)][Math.round((s.x / sheet.w) * cols)] = { page: s.page, rot: s.turned ? 180 : 0 };
  return out;
}

/**
 * Follows the pages of a one-sided zine along the paper. Each page must be joined to the next by a
 * fold that is not cut; folding over that edge turns the next panel over, and every page must then be upright.
 */
function followsStrip(side: PrintSide, from: number, to: number): void {
  const at = (p: number) => side.slots.find((s) => s.page === p)!;
  const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
  let [sx, sy] = [1, 1];
  for (let p = from; p <= to; p++) {
    const s: Slot = at(p);
    if (p > from) {
      const prev = at(p - 1);
      const beside = near(s.y, prev.y) && near(Math.abs(s.x - prev.x), s.w);
      const stacked = near(s.x, prev.x) && near(Math.abs(s.y - prev.y), s.h);
      expect(beside || stacked, `page ${p} touches page ${p - 1}`).toBe(true);
      if (beside) sx = -sx;
      else {
        sy = -sy;
        // Facing pages must sit side by side; only the two sides of a leaf may be joined top or bottom.
        expect(p % 2, `pages ${p - 1} and ${p} open side by side`).toBe(0);
      }
      const edge = { x: Math.max(s.x, prev.x), y: Math.max(s.y, prev.y) };
      const cut = side.lines.some((l) => l.kind === 'cut' && (beside ? near(l.x1, l.x2) && near(l.x1, edge.x) && Math.min(l.y1, l.y2) < s.y + s.h / 2 && Math.max(l.y1, l.y2) > s.y + s.h / 2 : near(l.y1, l.y2) && near(l.y1, edge.y) && Math.min(l.x1, l.x2) < s.x + s.w / 2 && Math.max(l.x1, l.x2) > s.x + s.w / 2));
      expect(cut, `the paper between ${p - 1} and ${p} is not cut`).toBe(false);
    }
    // Seen from behind, a panel is mirrored left to right; what is left must be a plain half turn or nothing.
    const seen = sx * sy < 0 ? -sx : sx;
    expect(seen === -1, `page ${p} is upright`).toBe(s.turned);
  }
}

describe('zine designs', () => {
  it.each(zine.designs.map((d) => [d.id, d] as const))('%s prints every page once, on every paper', (_, d) => {
    for (const paper of PAPERS) {
      const sheet = sheetSize(d, paper.id);
      for (let n = d.pages.min; n <= d.pages.max; n += d.pages.step) {
        const slots = d.sheets(sheet, n).flatMap((s) => [...s.front.slots, ...(s.back?.slots ?? [])]);
        expect(slots.map((s) => s.page).sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_x, i) => i + 1));
        for (const s of slots) {
          expect(s.w).toBeCloseTo(d.pageSize(sheet).w);
          expect(s.h).toBeCloseTo(d.pageSize(sheet).h);
          expect(s.x + s.w).toBeLessThanOrEqual(sheet.w + 0.01);
          expect(s.y + s.h).toBeLessThanOrEqual(sheet.h + 0.01);
        }
        if (d.pages.step === 0) break;
      }
    }
  });

  it('mini zine and folded card read in order from one side', () => {
    for (const id of ['mini-8', 'french-4']) {
      const d = design(id);
      followsStrip(d.sheets(sheetSize(d, 'a4'), d.pages.start)[0].front, 1, d.pages.start);
    }
  });

  it('snake book: inner pages follow the strip and the covers back the first and last page', () => {
    const d = design('snake-18');
    const sheet = sheetSize(d, 'a4');
    const [s] = d.sheets(sheet, 18);
    followsStrip(s.front, 2, 17);
    for (const [cover, inner] of [[1, 2], [18, 17]]) {
      const c = s.back!.slots.find((x) => x.page === cover)!;
      const i = s.front.slots.find((x) => x.page === inner)!;
      expect(sheet.w - c.x - c.w).toBeCloseTo(i.x);
      expect(c.y).toBeCloseTo(i.y);
      expect(c.turned).toBe(i.turned);
    }
  });

  it('minibook folds into a book in the order of the guide: top, side, spine', () => {
    const d = design('minibook-16');
    const sheet = sheetSize(d, 'a4');
    const [s] = d.sheets(sheet, 16);
    const cells = sheetCells(faces(s.front, 4, 2, sheet), faces(s.back!, 4, 2, sheet));
    expect(anyFolding(cells, [{ axis: 'y', pos: mid('y') }, { axis: 'x', pos: mid('x') }, { axis: 'x', pos: mid('x') }], 16)).toBe(true);
  });

  it('booklets of every length fold into a book when the sheets are stacked', () => {
    const d = design('booklet');
    const sheet = sheetSize(d, 'a4');
    for (let n = 8; n <= 48; n += 4) {
      const cells = d.sheets(sheet, n).flatMap((s, i) => sheetCells(faces(s.front, 2, 1, sheet), faces(s.back!, 2, 1, sheet), -i));
      expect(anyFolding(cells, [{ axis: 'x', pos: mid('x') }], n), `${n} pages`).toBe(true);
    }
  });
});

describe('book contents', () => {
  it('pairs the back with the cover, then the pages that face each other', () => {
    expect(spreadsOf(8)).toEqual([[8, 1], [2, 3], [4, 5], [6, 7]]);
  });

  it('fills empty pages in order and leaves the rest of the photos spare', () => {
    const photos = Array.from({ length: 10 }, (_, i) => photo(`p${i}`));
    const doc = fillEmpty(docWith('mini-8', photos), false);
    expect(doc.pages.slice(0, 8).map((p) => p.photo)).toEqual(photos.slice(0, 8).map((p) => p.id));
    expect(usedPhotos(doc, false).size).toBe(8);
  });

  it('does not put a photo under one that spans two pages, or on a page of words', () => {
    const doc = docWith('mini-8', [photo('a'), photo('b')]);
    doc.pages[1] = { ...withPhoto(emptyPage(), 'a'), wide: true };
    doc.pages[0] = { ...doc.pages[0], text: 'Title' };
    const filled = fillEmpty(doc, false);
    expect(isCovered(filled, 3)).toBe(true);
    expect(filled.pages.findIndex((p) => p.photo === 'b')).toBe(3);
  });

  it('a poster only prints where the back is free', () => {
    const plan = planOf(zine, { ...docWith('mini-8'), poster: true });
    expect(plan.sheets[0].back!.slots).toMatchObject([{ page: 0, w: 297, h: 210 }]);
    expect(planOf(zine, { ...docWith('booklet'), poster: true }).poster).toBe(false);
  });
});

describe('page art', () => {
  const page = { w: 74.25, h: 105 };

  it('keeps photos 5 mm off the edge with a border, and fills the page without', () => {
    const doc = docWith('mini-8', [photo('a')]);
    doc.pages[1] = withPhoto(emptyPage(), 'a');
    expect(pageArt(doc, 2, page, measurer).photo!.clip).toEqual({ x: 5, y: 5, w: 64.25, h: 95 });
    expect(pageArt({ ...doc, border: false }, 2, page, measurer).photo!.clip).toEqual({ x: 0, y: 0, ...page });
  });

  it('a photo across two pages continues exactly at the fold', () => {
    const doc = docWith('mini-8', [photo('a')]);
    doc.pages[1] = { ...withPhoto(emptyPage(), 'a'), wide: true };
    const left = pageArt(doc, 2, page, measurer).photo!;
    const right = pageArt(doc, 3, page, measurer).photo!;
    expect(left.clip.x + left.clip.w).toBeCloseTo(page.w);
    expect(right.clip.x).toBe(0);
    expect(left.display.x - page.w).toBeCloseTo(right.display.x);
  });

  it('the outside spread puts the cover on the right', () => {
    const doc = docWith('mini-8', [photo('a')]);
    doc.pages[0] = { ...withPhoto(contentOf(doc, 1), 'a'), wide: true };
    expect(pageArt(doc, 1, page, measurer).photo!.clip.x).toBe(0);
    expect(pageArt(doc, 8, page, measurer).photo!.clip.x).toBe(5);
  });

  it('makes room for words under a photo', () => {
    const doc = docWith('mini-8', [photo('a')]);
    doc.pages[1] = { ...withPhoto(emptyPage(), 'a'), text: 'Rome' };
    const art = pageArt(doc, 2, page, measurer);
    const textTop = art.text!.box.y + art.text!.offset;
    expect(art.photo!.clip.y + art.photo!.clip.h).toBeLessThan(textTop);
  });
});
