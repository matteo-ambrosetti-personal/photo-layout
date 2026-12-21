import { describe, expect, it } from 'vitest';
import { booklets } from '../../books/booklet/kind';
import { zine } from '../../books/zine/kind';
import { contentOf, emptyPage, fillEmpty, fitPages, isCovered, newDoc, ownerOf, PAPERS, planOf, sheetSize, spreadsOf, upgrade, usedPhotos, withPhoto } from '../../src/studio/book';
import { COUNTS, framesIn, LAYOUTS, placesIn } from '../../src/studio/layouts';
import { pageArt } from '../../src/studio/pageArt';
import { creepOf } from '../../src/studio/thickness';
import type { BookDoc, Design, PageContent, PhotoInfo, PrintSide, Slot } from '../../src/studio/types';
import { anyFolding, mid, sheetCells, type Face } from './foldsim';

const all = { ...zine, designs: [...zine.designs, ...booklets.designs] };
const design = (id: string): Design => all.designs.find((d) => d.id === id)!;
const measurer = { font: '', measureText: (s: string) => ({ width: s.length * 20 }) };
const photo = (id: string, width = 3000, height = 2000): PhotoInfo => ({ id, name: `${id}.jpg`, width, height, key: id });
const photosOf = (c: PageContent) => c.frames.flatMap((f) => f.photo ?? []);
/** The only photo drawn on a page. */
const picture = (...args: Parameters<typeof pageArt>) => pageArt(...args).photos[0];
const docWith = (id: string, photos: PhotoInfo[] = []): BookDoc => {
  const count = design(id).pages.start;
  return { ...newDoc(all), design: id, count, pages: fitPages([], count), photos };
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
  it('has no booklet among the zines', () => {
    expect(zine.designs.map((d) => d.id)).toEqual(['mini-8', 'french-4', 'minibook-16', 'snake-18']);
  });

  it.each(all.designs.map((d) => [d.id, d] as const))('%s prints every page once, on every paper', (_, d) => {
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
    expect(doc.pages.slice(0, 8).flatMap(photosOf)).toEqual(photos.slice(0, 8).map((p) => p.id));
    expect(usedPhotos(doc, false).size).toBe(8);
  });

  it('does not put a photo under one that spans two pages, or on a page of words', () => {
    const doc = docWith('mini-8', [photo('a'), photo('b')]);
    doc.pages[1] = { ...withPhoto(emptyPage(), 'a'), across: 0 };
    doc.pages[3] = { ...doc.pages[3], text: 'A poem' };
    doc.pages[0] = withPhoto(doc.pages[0], 'a');
    const filled = fillEmpty(doc, false);
    expect(isCovered(filled, 3)).toBe(true);
    expect(filled.pages.findIndex((p) => photosOf(p).includes('b'))).toBe(4);
  });

  it('a poster only prints where the back is free', () => {
    const plan = planOf(all, { ...docWith('mini-8'), poster: true });
    expect(plan.sheets[0].back!.slots).toMatchObject([{ page: 0, w: 297, h: 210 }]);
    expect(planOf(all, { ...docWith('booklet'), poster: true }).poster).toBe(false);
  });
});

describe('page art', () => {
  const page = { w: 74.25, h: 105 };

  it('keeps photos inside the border, and fills the page without one or when asked to', () => {
    const doc = { ...docWith('mini-8', [photo('a')]), border: 10 };
    doc.pages[1] = withPhoto(emptyPage(), 'a');
    const inside = picture(doc, 2, page, measurer).clip;
    for (const [k, v] of Object.entries({ x: 7.425, y: 7.425, w: 59.4, h: 90.15 })) expect(inside[k as 'x']).toBeCloseTo(v);
    expect(picture({ ...doc, border: 0 }, 2, page, measurer).clip).toEqual({ x: 0, y: 0, ...page });
    doc.pages[1] = { ...doc.pages[1], bleed: true };
    expect(picture(doc, 2, page, measurer).clip).toEqual({ x: 0, y: 0, ...page });
  });

  it('a photo across two pages continues exactly at the fold', () => {
    const doc = docWith('mini-8', [photo('a')]);
    doc.pages[1] = { ...withPhoto(emptyPage(), 'a'), across: 0 };
    const left = picture(doc, 2, page, measurer);
    const right = picture(doc, 3, page, measurer);
    expect(left.clip.x + left.clip.w).toBeCloseTo(page.w);
    expect(right.clip.x).toBe(0);
    expect(left.display.x - page.w).toBeCloseTo(right.display.x);
  });

  it('the outside spread puts the cover on the right', () => {
    const doc = docWith('mini-8', [photo('a')]);
    doc.pages[0] = { ...withPhoto(contentOf(doc, 1), 'a'), across: 0 };
    expect(picture(doc, 1, page, measurer).clip.x).toBe(0);
    expect(picture(doc, 8, page, measurer).clip.x).toBeCloseTo(0.07 * page.w);
  });

  it('makes room for words under a photo', () => {
    const doc = docWith('mini-8', [photo('a')]);
    doc.pages[1] = { ...withPhoto(emptyPage(), 'a'), text: 'Rome' };
    const art = pageArt(doc, 2, page, measurer);
    const textTop = art.texts[0].box.y + art.texts[0].offset;
    expect(art.photos[0].clip.y + art.photos[0].clip.h).toBeLessThan(textTop);
  });

  it('words can sit above, under or on the photo, which makes room only when they are beside it', () => {
    const doc = docWith('mini-8', [photo('a')]);
    const at = (over: object) => {
      doc.pages[1] = { ...withPhoto(emptyPage(), 'a'), text: 'Rome', ...over };
      return pageArt(doc, 2, page, measurer);
    };
    const plain = at({ text: '' }).photos[0].clip;
    expect(at({ valign: 'top' }).photos[0].clip.y).toBeGreaterThan(plain.y);
    expect(at({ valign: 'bottom' }).photos[0].clip.h).toBeLessThan(plain.h);
    expect(at({ place: 'over' }).photos[0].clip).toEqual(plain);
    expect(at({ place: 'over', align: 'right' }).texts[0]).toMatchObject({ align: 'right', color: '#ffffff' });
    expect(at({ background: '#111111' }).texts[0].color).toBe('#ffffff');
  });
});

describe('a photo across two pages', () => {
  it('works from either page and gives the other its photo back', () => {
    const doc = docWith('mini-8', [photo('a'), photo('b')]);
    doc.pages[1] = withPhoto(emptyPage(), 'a');
    doc.pages[2] = { ...withPhoto(emptyPage(), 'b'), across: 0 };
    expect([ownerOf(doc, 2), ownerOf(doc, 3)]).toEqual([3, 3]);
    expect(picture(doc, 2, { w: 74, h: 105 }, measurer).info.id).toBe('b');
    doc.pages[2] = { ...doc.pages[2], across: null };
    expect(picture(doc, 2, { w: 74, h: 105 }, measurer).info.id).toBe('a');
  });

  it('never leaves two pages each hiding the other', () => {
    const doc = docWith('mini-8', [photo('a'), photo('b')]);
    doc.pages[1] = { ...withPhoto(emptyPage(), 'a'), across: 0 };
    doc.pages[2] = { ...withPhoto(emptyPage(), 'b'), across: 0 };
    expect([ownerOf(doc, 2), ownerOf(doc, 3)]).toEqual([2, 2]);
  });
});

describe('paper thickness', () => {
  const t = 0.12;
  const booklet = { ...docWith('booklet'), count: 16, paperMm: t };
  /** What a page's spine fold takes: a quarter circle through the middle of the paper, round `wrapped` sheets. */
  const quarter = (wrapped: number) => (Math.PI / 2) * (wrapped + 0.5) * t;

  it('puts every picture of a booklet at the same distance from the spine, centred on the trimmed cover', () => {
    const { page, shift } = planOf(all, booklet);
    const wrapped = (p: number) => 3 - Math.floor((Math.min(p, 17 - p) - 1) / 2);
    for (let p = 1; p <= 16; p++) {
      const away = p % 2 ? 1 : -1;
      const middle = page.w / 2 + away * shift(p).page - quarter(wrapped(p));
      expect(middle, `page ${p}`).toBeCloseTo((page.w - quarter(3)) / 2, 6);
    }
    expect(creepOf(design('booklet'), booklet)).toBeCloseTo((3 * Math.PI * t) / 2, 6);
  });

  it('joins the halves of a photo printed on two sheets, and leaves one printed whole', () => {
    const { shift } = planOf(all, booklet);
    expect(shift(2).across).toBeCloseTo(-quarter(3));
    expect(shift(3).across).toBeCloseTo(quarter(2));
    expect(shift(8).across).toBe(0);
    expect(shift(9).across).toBe(0);
    expect(shift(1).across).toBe(0);
  });

  it('moves the cover of a mini zine away from its thick spine, and does nothing when switched off', () => {
    const mini = { ...docWith('mini-8'), paperMm: t };
    expect(planOf(all, mini).shift(1).page).toBeCloseTo(((Math.PI / 4) * 7 * t) / 2);
    expect(planOf(all, mini).shift(8).page).toBeLessThan(0);
    expect(planOf(all, { ...mini, compensate: false }).shift(1).page).toBe(0);
    expect(planOf(all, docWith('snake-18')).shift(5).page).toBe(0);
  });

  it('still covers the whole page when a photo without a border moves', () => {
    const doc = { ...booklet, border: 0, photos: [photo('a')] };
    doc.pages = doc.pages.map((c) => withPhoto(c, 'a'));
    const { page, shift } = planOf(all, doc);
    for (const p of [1, 2, 8, 9]) expect(picture(doc, p, page, measurer, shift(p)).clip).toMatchObject({ x: 0, w: page.w });
  });
});

describe('folding lines', () => {
  it('print only when asked, and line up when the sheet is turned over', () => {
    const lines = (over: object) => planOf(all, { ...docWith('mini-8'), ...over }).sheets[0];
    expect(lines({}).front.lines.map((l) => l.kind)).toEqual(['cut']);
    expect(lines({}).back).toBeNull();
    expect(lines({ foldFront: true }).front.lines.length).toBe(6);
    const back = lines({ foldBack: true }).back!;
    expect(back.lines).toHaveLength(6);
    const side = lines({ foldFront: true }).front.lines.find((l) => l.kind === 'fold')!;
    expect(back.lines.some((l) => l.x1 === 297 - side.x1 && l.x2 === 297 - side.x2 && l.y1 === side.y1)).toBe(true);
  });
});

describe('several photos on a page', () => {
  const page = { w: 74.25, h: 105 };

  it('every layout keeps its places on the page and apart', () => {
    expect(COUNTS).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    for (const l of LAYOUTS) {
      const boxes = framesIn(l.id, { x: 5, y: 5, w: 64, h: 95 }, 2);
      expect(boxes).toHaveLength(placesIn(l.id));
      boxes.forEach((a, i) => {
        expect(Math.min(a.x, a.y, 69.01 - a.x - a.w, 100.01 - a.y - a.h), l.id).toBeGreaterThan(0);
        for (const b of boxes.slice(i + 1)) expect(a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01, l.id).toBe(true);
      });
    }
  });

  it('fills every place, and keeps the photos when the page goes back to one', () => {
    const doc = docWith('mini-8', ['a', 'b', 'c'].map((id) => photo(id)));
    const layout = LAYOUTS.find((l) => placesIn(l.id) === 3)!.id;
    doc.pages[1] = { ...emptyPage(), layout };
    const filled = fillEmpty(doc, false, 2);
    expect(pageArt(filled, 2, page, measurer).photos.map((p) => p.info.id)).toEqual(['a', 'b', 'c']);
    filled.pages[1] = { ...filled.pages[1], layout: 'p1-margin' };
    expect(pageArt(filled, 2, page, measurer).photos).toHaveLength(1);
    expect(photosOf(filled.pages[1])).toHaveLength(3);
  });
});

describe('automatic numbers', () => {
  const page = { w: 74.25, h: 105 };
  const words = (doc: BookDoc, n: number) => pageArt(doc, n, page, measurer).texts.map((t) => [t.lines.join(' '), t.align]);

  it('number the inner pages at their outside corners', () => {
    const doc = docWith('mini-8');
    doc.numbers = { ...doc.numbers, on: 'page', h: 'outside', v: 'bottom', covers: false };
    expect(words(doc, 2)).toEqual([['2', 'left']]);
    expect(words(doc, 3)).toEqual([['3', 'right']]);
    expect(words(doc, 1)).toEqual([]);
  });

  it('number the pictures through the book', () => {
    const doc = docWith('mini-8', ['a', 'b', 'c'].map((id) => photo(id)));
    doc.numbers = { ...doc.numbers, on: 'photo', covers: false };
    doc.pages[1] = { ...withPhoto(withPhoto(emptyPage(), 'a', 0), 'b', 1), layout: LAYOUTS.find((l) => placesIn(l.id) === 2)!.id };
    doc.pages[3] = withPhoto(emptyPage(), 'c');
    expect(words(doc, 2).map((w) => w[0])).toEqual(['1', '2']);
    expect(words(doc, 4).map((w) => w[0])).toEqual(['3']);
  });
});

describe('the front and back', () => {
  const page = { w: 74.25, h: 105 };

  it('say what was written, in every style, inside the page', () => {
    const doc = docWith('mini-8');
    doc.info = { ...doc.info, title: 'Blue hour', author: 'M', copies: '50' };
    for (const style of ['middle', 'top', 'label', 'band', 'frame', 'side'] as const) {
      doc.front = { ...doc.front, style, show: ['title', 'author', 'copies'] };
      const { texts } = pageArt(doc, 1, page, measurer);
      expect(texts.flatMap((t) => t.lines).join(' '), style).toContain('Blue hour');
      expect(texts.flatMap((t) => t.lines).join(' '), style).toContain('Edition of 50');
      for (const { box: b } of texts) expect(Math.min(b.x, b.y, page.w - b.x - b.w, page.h - b.y - b.h), style).toBeGreaterThanOrEqual(0);
    }
    expect(pageArt({ ...doc, byHand: true }, 1, page, measurer).texts.flatMap((t) => t.lines).join(' ')).toContain('No. ____ / 50');
  });
});

describe('work saved by earlier versions', () => {
  it('opens with its photos, words, border and colours', () => {
    const { info: _i, front: _f, back: _b, numbers: _n, gap: _g, byHand: _h, version: _v, border: _r, ...rest } = docWith('mini-8', [photo('a')]);
    const old = { photo: 'a', text: 'Hi\nthere', fit: 'full', place: 'over', wide: false, zoom: 1, cx: 0.5, cy: 0.5, turn: 0 };
    const first = upgrade(zine, { ...rest, version: 1, border: true, pages: [{ ...old, size: 'l', ink: 'dark' }, { ...old, size: 'l', ink: 'dark' }] } as never);
    expect(first).toMatchObject({ version: 3, border: 7, compensate: true, info: { title: 'Hi' } });
    expect(first.pages[1]).toMatchObject({ frames: [{ photo: 'a' }], bleed: true, text: 'Hi\nthere', scale: 2, color: '#111111' });
    expect(upgrade(zine, first)).toEqual(first);
  });
});
