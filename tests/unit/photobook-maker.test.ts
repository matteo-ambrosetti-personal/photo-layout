import { describe, expect, it } from 'vitest';
import { photobook } from '../../books/photobook/kind';
import { contentOf, emptyPage, fillEmpty, fitPages, isCovered, movePage, newDoc, newFilm, ownerOf, PAPERS, planOf, sheetSize, spreadsOf, upgrade, usedPhotos, withPhoto } from '../../src/studio/book';
import { COVER_STYLES } from '../../src/studio/coverArt';
import { COUNTS, framesIn, gapsIn, hasGaps, LAYOUTS, placesIn } from '../../src/studio/layouts';
import { pageArt } from '../../src/studio/pageArt';
import { creepOf, thicknessOf } from '../../src/studio/thickness';
import { FILM_NAMES, filmPages, filmPlace } from '../../src/studio/films';
import { PEN_START, VARIES } from '../../src/studio/pens';
import type { BookDoc, Design, Mark, PageContent, Pen, PhotoInfo, PrintSide, Slot } from '../../src/studio/types';
import { anyFolding, mid, sheetCells, type Face } from './foldsim';

const design = (id: string): Design => photobook.designs.find((d) => d.id === id)!;
const measurer = { font: '', measureText: (s: string) => ({ width: s.length * 20 }) };
const photo = (id: string, width = 3000, height = 2000): PhotoInfo => ({ id, name: `${id}.jpg`, width, height, key: id });
const A4 = PAPERS.find((p) => p.id === 'a4')!;
const photosOf = (c: PageContent) => c.frames.flatMap((f) => f.photo ?? []);
/** The only photo drawn on a page. */
const picture = (...args: Parameters<typeof pageArt>) => pageArt(...args).photos[0];
const docWith = (id: string, photos: PhotoInfo[] = []): BookDoc => {
  const count = design(id).pages.start;
  return { ...newDoc(photobook), design: id, count, pages: fitPages([], count), photos };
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
  it('come in groups, each listed in one run', () => {
    const groups = photobook.designs.map((d) => d.group);
    expect(groups.filter((g, i) => g !== groups[i - 1])).toEqual(['Zines', 'Booklets', 'Fold-outs', 'Bound books']);
    expect(design('booklet').group).toBe('Booklets');
    expect(new Set(photobook.designs.map((d) => d.id)).size).toBe(photobook.designs.length);
  });

  it.each(photobook.designs.map((d) => [d.id, d] as const))('%s prints every page once, on every paper', (_, d) => {
    for (const paper of PAPERS) {
      const sheet = sheetSize(d, paper);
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
    for (const id of ['mini-8', 'french-4', 'zigzag-6', 'concertina-4']) {
      const d = design(id);
      followsStrip(d.sheets(sheetSize(d, A4), d.pages.start)[0].front, 1, d.pages.start);
    }
  });

  it.each([['snake-18', 18], ['zigzag-10', 10]])('%s: inner pages follow the strip and the covers back the first and last page', (id, n) => {
    const d = design(id);
    const sheet = sheetSize(d, A4);
    const [s] = d.sheets(sheet, n);
    followsStrip(s.front, 2, n - 1);
    for (const [cover, inner] of [[1, 2], [n, n - 1]]) {
      const c = s.back!.slots.find((x) => x.page === cover)!;
      const i = s.front.slots.find((x) => x.page === inner)!;
      expect(sheet.w - c.x - c.w).toBeCloseTo(i.x);
      expect(c.y).toBeCloseTo(i.y);
      expect(c.turned).toBe(i.turned);
    }
  });

  it('minibook folds into a book in the order of the guide: top, side, spine', () => {
    const d = design('minibook-16');
    const sheet = sheetSize(d, A4);
    const [s] = d.sheets(sheet, 16);
    const cells = sheetCells(faces(s.front, 4, 2, sheet), faces(s.back!, 4, 2, sheet));
    expect(anyFolding(cells, [{ axis: 'y', pos: mid('y') }, { axis: 'x', pos: mid('x') }, { axis: 'x', pos: mid('x') }], 16)).toBe(true);
  });

  it('quarto folds top behind, then side', () => {
    const d = design('quarto-8');
    const sheet = sheetSize(d, A4);
    const [s] = d.sheets(sheet, 8);
    const cells = sheetCells(faces(s.front, 2, 2, sheet), faces(s.back!, 2, 2, sheet));
    expect(anyFolding(cells, [{ axis: 'y', pos: mid('y') }, { axis: 'x', pos: mid('x') }], 8)).toBe(true);
  });

  it.each(['booklet-pocket', 'booklet-wide'])('%s: the cut halves fold into a book when stacked', (id) => {
    const d = design(id);
    const sheet = sheetSize(d, A4);
    for (let n = 8; n <= 48; n += 8) {
      const cells = d.sheets(sheet, n).flatMap((s, i) => {
        const [front, back] = [faces(s.front, 2, 2, sheet), faces(s.back!, 2, 2, sheet)];
        return [0, 1].flatMap((r) => sheetCells([front[r]], [back[r]], -(2 * i + r)));
      });
      expect(anyFolding(cells, [{ axis: 'x', pos: mid('x') }], n), `${n} pages`).toBe(true);
    }
  });

  it('long accordions keep page order along each strip', () => {
    for (const [id, n, per] of [['accordion', 24, 4], ['accordion-large', 12, 2]] as const) {
      const d = design(id);
      const fronts = d.sheets(sheetSize(d, A4), n).map((s) => s.front);
      for (let from = 1; from <= n; from += per) followsStrip(fronts.find((f) => f.slots.some((s) => s.page === from))!, from, from + per - 1);
    }
  });

  it('bound books put each page on the back of the one before', () => {
    for (const id of ['side-bound', 'side-bound-half']) {
      const d = design(id);
      const sheet = sheetSize(d, A4);
      for (const s of d.sheets(sheet, 16))
        for (const f of s.front.slots) {
          expect(f.page % 2).toBe(1);
          const behind = s.back!.slots.find((b) => Math.abs(sheet.w - b.x - b.w - f.x) < 0.01)!;
          expect(behind.page).toBe(f.page + 1);
        }
    }
    // Folded with the pictures out, the fold is the open side: right of odd pages, left of even ones.
    for (const s of design('japanese-fold').sheets({ w: 297, h: 210 }, 16)) expect(s.front.slots.map((x) => x.page % 2)).toEqual([1, 0]);
    // Every sheet of the flat book is one opening.
    expect(design('flat-opening').sheets({ w: 297, h: 210 }, 8).map((s) => s.front.slots.map((x) => x.page))).toEqual([[8, 1], [2, 3], [4, 5], [6, 7]]);
  });

  it('moves pages clear of a binding, away from the spine', () => {
    const { shift } = planOf(photobook, docWith('side-bound'));
    expect([shift(1).page, shift(2).page]).toEqual([5, -5]);
    expect(planOf(photobook, { ...docWith('side-bound'), compensate: false }).shift(3).page).toBe(5);
  });

  it('a custom sheet is laid the way the design needs', () => {
    const doc = { ...docWith('mini-8'), paper: 'custom', custom: { w: 200, h: 500 } };
    expect(planOf(photobook, doc).page).toEqual({ w: 125, h: 100 });
    expect(planOf(photobook, { ...doc, design: 'french-4', count: 4 }).sheet).toEqual({ w: 200, h: 500 });
  });

  it('booklets of every length fold into a book when the sheets are stacked', () => {
    const d = design('booklet');
    const sheet = sheetSize(d, A4);
    for (let n = 8; n <= 48; n += 4) {
      const cells = d.sheets(sheet, n).flatMap((s, i) => sheetCells(faces(s.front, 2, 1, sheet), faces(s.back!, 2, 1, sheet), -i));
      expect(anyFolding(cells, [{ axis: 'x', pos: mid('x') }], n), `${n} pages`).toBe(true);
    }
    const sq = design('booklet-square').sheets(sheet, 8);
    expect(sq.map((x) => [x.front, x.back!].map((y) => y.slots.map((z) => z.page)))).toEqual(d.sheets(sheet, 8).map((x) => [x.front, x.back!].map((y) => y.slots.map((z) => z.page))));
    expect(sq[0].front.slots[0]).toMatchObject({ w: 148.5, h: 148.5 });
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
    const plan = planOf(photobook, { ...docWith('mini-8'), poster: true });
    expect(plan.sheets[0].back!.slots).toMatchObject([{ page: 0, w: 297, h: 210 }]);
    expect(planOf(photobook, { ...docWith('booklet'), poster: true }).poster).toBe(false);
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
    expect(at({ side: 'top' }).photos[0].clip.y).toBeGreaterThan(plain.y);
    expect(at({ side: 'bottom' }).photos[0].clip.h).toBeLessThan(plain.h);
    expect(at({ side: 'left' }).photos[0].clip.x).toBeGreaterThan(plain.x);
    expect(at({ side: 'right' }).photos[0].clip.w).toBeLessThan(plain.w);
    // Choosing top, middle or bottom never puts them on the photo.
    for (const side of ['top', 'bottom', 'left', 'right']) for (const valign of ['top', 'middle', 'bottom']) {
      const a = at({ side, valign, room: 40 });
      const [p, t] = [a.photos[0].clip, a.texts[0].box];
      expect(t.x + t.w <= p.x || p.x + p.w <= t.x || t.y + t.h <= p.y || p.y + p.h <= t.y, `${side} ${valign}`).toBe(true);
    }
    expect(at({ place: 'over' }).photos[0].clip).toEqual(plain);
    expect(at({ place: 'over', align: 'right' }).texts[0]).toMatchObject({ align: 'right', color: '#ffffff' });
    expect(at({ background: '#111111' }).texts[0].color).toBe('#ffffff');
  });
});

describe('moving pages', () => {
  const book = () => {
    const doc = docWith('mini-8');
    doc.pages = doc.pages.map((_, i) => withPhoto(emptyPage({ text: `t${i + 1}` }), String(i + 1)));
    return doc;
  };
  const order = (d: BookDoc) => d.pages.map((p) => photosOf(p)[0]).join('');

  it('puts the page at its new place, with its words, and the others close up', () => {
    expect(order(movePage(book(), 2, 5))).toBe('13452678');
    expect(order(movePage(book(), 7, 3))).toBe('12734568');
    expect(order(movePage(book(), 1, 8))).toBe('23456781');
    expect(movePage(book(), 2, 5).pages[4].text).toBe('t2');
    expect(order(movePage(book(), 3, 9))).toBe('12345678');
  });

  it('keeps the two pages under one photo together', () => {
    const doc = book();
    doc.pages[3] = { ...doc.pages[3], across: 0 };
    // The others move round them.
    expect(order(movePage(doc, 2, 7))).toBe('13645728');
    // Taking hold of either one trades the whole opening.
    expect(order(movePage(doc, 5, 2))).toBe('14523678');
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
    const { page, shift } = planOf(photobook, booklet);
    const wrapped = (p: number) => 3 - Math.floor((Math.min(p, 17 - p) - 1) / 2);
    for (let p = 1; p <= 16; p++) {
      const away = p % 2 ? 1 : -1;
      const middle = page.w / 2 + away * shift(p).page - quarter(wrapped(p));
      expect(middle, `page ${p}`).toBeCloseTo((page.w - quarter(3)) / 2, 6);
    }
    expect(creepOf(design('booklet'), booklet)).toBeCloseTo((3 * Math.PI * t) / 2, 6);
  });

  it('joins the halves of a photo printed on two sheets, and leaves one printed whole', () => {
    const { shift } = planOf(photobook, booklet);
    expect(shift(2).across).toBeCloseTo(-quarter(3));
    expect(shift(3).across).toBeCloseTo(quarter(2));
    expect(shift(8).across).toBe(0);
    expect(shift(9).across).toBe(0);
    expect(shift(1).across).toBe(0);
  });

  it('moves the cover of a mini zine away from its thick spine, and does nothing when switched off', () => {
    const mini = { ...docWith('mini-8'), paperMm: t };
    const { shift, sheets, sheet } = planOf(photobook, mini);
    expect(shift(1).page).toBeCloseTo(((Math.PI / 4) * 7 * t) / 2);
    expect(shift(8).page).toBeLessThan(0);
    // The pages next to the cover's fold get the paper it takes, and each row still fills the sheet.
    const wide = (p: number) => sheets[0].front.slots.find((s) => s.page === p)!.w;
    expect(wide(1) - wide(3)).toBeCloseTo((Math.PI / 4) * 5 * t);
    for (const row of [0, sheet.h / 2]) expect(sheets[0].front.slots.filter((s) => s.y === row).reduce((sum, s) => sum + s.w, 0)).toBeCloseTo(sheet.w);
    // Every picture keeps its size.
    const full = { ...mini, photos: [photo('a')], pages: mini.pages.map((c) => withPhoto(c, 'a')) };
    const widths = [1, 2, 3, 4, 5, 6].map((p) => picture(full, p, { w: wide(p), h: 105 }, measurer, shift(p)).clip.w);
    for (const w of widths) expect(w).toBeCloseTo(widths[0]);
    // Photos to the edge still cover every page, also one that runs across two.
    for (const across of [null, 0]) {
      const bare = { ...full, border: 0, pages: full.pages.map((c, i) => ({ ...c, across: i % 2 ? across : null })) };
      for (let p = 1; p <= 8; p++) {
        const { x, w } = picture(bare, p, { w: wide(p), h: 105 }, measurer, shift(p)).clip;
        expect(x).toBeCloseTo(0);
        expect(w).toBeCloseTo(wide(p));
      }
    }
    const off = planOf(photobook, { ...mini, compensate: false });
    expect(off.shift(1).page).toBe(0);
    expect(off.sheets[0].front.slots[0].w).toBe(297 / 4);
    expect(planOf(photobook, docWith('snake-18')).shift(4).page).toBeCloseTo(0);
  });

  it('still covers the whole page when a photo without a border moves', () => {
    const doc = { ...booklet, border: 0, photos: [photo('a')] };
    doc.pages = doc.pages.map((c) => withPhoto(c, 'a'));
    const { page, shift } = planOf(photobook, doc);
    for (const p of [1, 2, 8, 9]) expect(picture(doc, p, page, measurer, shift(p)).clip).toMatchObject({ x: 0, w: page.w });
  });
});

describe('folding lines', () => {
  it('print only when asked, and line up when the sheet is turned over', () => {
    const lines = (over: object) => planOf(photobook, { ...docWith('mini-8'), ...over }).sheets[0];
    expect(lines({}).front.lines.map((l) => l.kind)).toEqual(['cut']);
    expect(lines({}).back).toBeNull();
    expect(lines({ foldFront: true }).front.lines.length).toBe(9);
    const back = lines({ foldBack: true }).back!;
    expect(back.lines).toHaveLength(9);
    const side = lines({ foldFront: true }).front.lines.find((l) => l.kind === 'fold')!;
    expect(back.lines.some((l) => l.x1 === 297 - side.x1 && l.x2 === 297 - side.x2 && l.y1 === side.y1)).toBe(true);
  });
});

describe('words in the empty places of a layout', () => {
  const page = { w: 74.25, h: 105 };

  it('never overlap a photo or each other, in any layout', () => {
    const area = { x: 5, y: 5, w: 64, h: 95 };
    const withGaps = LAYOUTS.filter((l) => hasGaps(l.id));
    expect(withGaps.length).toBeGreaterThan(7);
    for (const l of withGaps) {
      const all = [...framesIn(l.id, area, 2), ...gapsIn(l.id, area, 2)];
      all.forEach((a, i) => {
        for (const b of all.slice(i + 1)) expect(a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01, l.id).toBe(true);
      });
    }
  });

  it('put each text in its own place without moving the photos', () => {
    const doc = docWith('mini-8', [photo('a'), photo('b')]);
    const c = { ...withPhoto(withPhoto(emptyPage(), 'a', 0), 'b', 1), layout: 'p2-offset', place: 'gaps' as const };
    doc.pages[1] = c;
    const before = pageArt(doc, 2, page, measurer);
    doc.pages[1] = { ...c, text: 'One', more: ['Two'] };
    const art = pageArt(doc, 2, page, measurer);
    expect(art.photos.map((p) => p.clip)).toEqual(before.photos.map((p) => p.clip));
    expect(art.texts.map((t) => t.lines[0])).toEqual(['One', 'Two']);
    art.texts.forEach((t, i) => {
      const g = art.gaps[i];
      expect(t.box.x >= g.x && t.box.y >= g.y && t.box.x + t.box.w <= g.x + g.w && t.box.y + t.box.h <= g.y + g.h).toBe(true);
    });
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
    doc.numbers = { ...doc.numbers, on: 'page', h: 'outside', y: 1, covers: false };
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
    for (const { id: style } of COVER_STYLES) {
      doc.front = { ...doc.front, style, show: ['title', 'author', 'copies'] };
      const { texts } = pageArt(doc, 1, page, measurer);
      expect(texts.flatMap((t) => t.lines).join(' '), style).toContain('Blue hour');
      // Each text ends above the next in the same box, and inside the page.
      for (const t of texts) if (!t.rotation) expect(t.box.y + t.offset + t.lines.length * t.sizePt * 0.3528 * 1.25, `${style} ${t.lines}`).toBeLessThanOrEqual(page.h + 0.1);
      expect(texts.flatMap((t) => t.lines).join(' '), style).toContain('Edition of 50');
      for (const { box: b } of texts) expect(Math.min(b.x, b.y, page.w - b.x - b.w, page.h - b.y - b.h), style).toBeGreaterThanOrEqual(0);
    }
    expect(pageArt({ ...doc, byHand: true }, 1, page, measurer).texts.flatMap((t) => t.lines).join(' ')).toContain('No.\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0of 50');
  });
});

describe('work saved by earlier versions', () => {
  it('opens with its photos, words, border and colours', () => {
    const { info: _i, front: _f, back: _b, numbers: _n, gap: _g, byHand: _h, version: _v, border: _r, ...rest } = docWith('mini-8', [photo('a')]);
    const old = { photo: 'a', text: 'Hi\nthere', fit: 'full', place: 'over', wide: false, zoom: 1, cx: 0.5, cy: 0.5, turn: 0 };
    const first = upgrade(photobook, { ...rest, version: 1, border: true, pages: [{ ...old, size: 'l', ink: 'dark' }, { ...old, size: 'l', ink: 'dark' }] } as never);
    expect(first).toMatchObject({ version: 5, border: 7, compensate: true, info: { title: 'Hi' } });
    expect(first.pages[1]).toMatchObject({ frames: [{ photo: 'a' }], bleed: true, text: 'Hi\nthere', scale: 2, color: '#111111' });
    expect(upgrade(photobook, first)).toEqual(first);
  });

  it('keeps words of the third version where they were', () => {
    const doc = docWith('mini-8');
    const old = (valign: string) => {
      const { side: _s, more: _m, ...c } = emptyPage({ text: 'x', valign: valign as 'top' });
      return c;
    };
    const { custom: _c, ...rest } = doc;
    const next = upgrade(photobook, { ...rest, version: 3, pages: [old('top'), old('middle'), old('bottom')] } as never);
    expect(next.pages.map((p) => [p.side, p.place])).toEqual([['top', 'below'], ['bottom', 'over'], ['bottom', 'below']]);
    expect(next).toMatchObject({ version: 5, custom: { w: 300, h: 200 } });
    expect(next.pages[0].more).toEqual([]);
  });
});

describe('special tools', () => {
  const page = { w: 74, h: 105 };
  const withExtras = (extras: PageContent['extras'], tone: 'colour' | 'mono' = 'colour') => {
    const doc = docWith('mini-8', [photo('a')]);
    doc.pages[1] = { ...withPhoto(emptyPage(), 'a'), extras };
    doc.pages[1].frames[0].tone = tone;
    return doc;
  };
  const line = (over: Partial<Mark> = {}): Mark => ({ kind: 'mark', id: 'm', pen: 'marker', color: '#ff3ea5', size: 5, points: [[0.1, 0.5], [0.5, 0.5], [0.9, 0.5]], ...over });

  it('draws every pen inside the width it was given', () => {
    for (const pen of Object.keys(PEN_START) as Pen[]) {
      const { paths } = pageArt(withExtras([line({ pen })]), 2, page, measurer);
      expect(paths.length, pen).toBeGreaterThan(0);
      expect(paths.every((p) => !p.d.includes('NaN')), pen).toBe(true);
      expect(paths.flatMap((p) => p.over ?? []).every((p) => !p.d.includes('NaN')), pen).toBe(true);
      expect(paths.map((p) => p.blend).filter(Boolean), pen).toEqual(pen === 'highlighter' || pen === 'glitch' ? ['multiply'] : pen === 'negative' ? ['difference'] : []);
      // The first touch, before the hand moves.
      expect(() => pageArt(withExtras([line({ pen, points: [[0.5, 0.5]] })]), 2, page, measurer), pen).not.toThrow();
    }
  });

  it('lets the photo show through a highlighter, and through any pen on request', () => {
    const [ink, stain] = pageArt(withExtras([line({ pen: 'highlighter' })]), 2, page, measurer).paths;
    expect(ink.opacity).toBeLessThan(0.3);
    expect(stain).toMatchObject({ blend: 'multiply' });
    // A pen made of several shapes fades as one, so its black edge does not show through its colour.
    const comic = pageArt(withExtras([line({ pen: 'comic', opacity: 0.3 })]), 2, page, measurer).paths;
    expect(comic).toHaveLength(1);
    expect(comic[0].opacity).toBe(0.3);
    expect(comic[0].over?.every((p) => p.opacity === undefined)).toBe(true);
  });

  it('brings colours back only in a photo that has none', () => {
    const brush = [line({ pen: 'colour' })];
    expect(pageArt(withExtras(brush), 2, page, measurer).reveal).toEqual([]);
    expect(pageArt(withExtras(brush, 'mono'), 2, page, measurer).reveal).toHaveLength(1);
  });

  it('writes a line of words from one end to the other', () => {
    const { fine } = pageArt(withExtras([line({ pen: 'words', text: 'look closer', size: 2 })]), 2, page, measurer);
    const { runs } = fine[0];
    expect(runs[0].x).toBeGreaterThanOrEqual(0.1 * page.w - 0.01);
    expect(runs[runs.length - 1].x).toBeGreaterThan(0.85 * page.w);
    expect(runs[runs.length - 1].x).toBeLessThan(0.9 * page.w);
    expect(runs.slice(0, 4).map((r) => r.text).join('')).toBe('look');
  });

  it('hides a secret in colours that a red film turns into its own', () => {
    const art = pageArt(withExtras([{ kind: 'secret', id: 's', text: 'Meet me', x: 0.5, y: 0.5, size: 60 }]), 2, page, measurer);
    const red = (c: string) => parseInt(c.slice(1, 3), 16);
    const words = art.texts.filter((t) => t.lines.join(' ').includes('Meet'));
    expect(words).toHaveLength(1);
    expect(red(words[0].color)).toBeLessThan(140);
    for (const c of art.paths.map((p) => p.stroke ?? p.fill!)) expect(red(c), c).toBe(255);
  });

  it('plays a film on one side of the book only, and leaves the covers alone', () => {
    const drawn = (films: Partial<BookDoc['films']>) => {
      const doc = { ...withExtras([]), films: { odd: null, even: null, ...films } };
      return Array.from({ length: doc.count }, (_, i) => JSON.stringify(pageArt(doc, i + 1, page, measurer).paths));
    };
    const pages = (list: string[]) => list.flatMap((p, i) => (p === '[]' ? [] : [i + 1]));
    const [moon, tree] = [newFilm('moon'), newFilm('tree')];
    expect(pages(drawn({ odd: moon }))).toEqual([3, 5, 7]);
    expect(pages(drawn({ even: tree }))).toEqual([2, 4, 6]);
    const both = drawn({ odd: moon, even: tree });
    expect(pages(both)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(new Set(both.slice(1, -1)).size).toBe(6);
    // Left pages are flicked from the back of the book.
    expect(filmPages('odd', 8)).toEqual([3, 5, 7]);
    expect(filmPages('even', 8)).toEqual([6, 4, 2]);
  });

  it.each(FILM_NAMES.map(([k]) => k))('draws the %s film in the same way every time, and differently for another seed', (kind) => {
    const art = (seed: string) => {
      const doc = { ...withExtras([]), films: { odd: { ...newFilm(kind), seed }, even: null } };
      return [3, 5, 7].map((p) => JSON.stringify(pageArt(doc, p, page, measurer).paths));
    };
    expect(art('a')).toEqual(art('a'));
    expect(art('a')).not.toEqual(art('b'));
    expect(new Set(art('a')).size).toBe(3);
    expect(art('a').join('')).not.toMatch(/NaN|Infinity/);
  });

  it('keeps a film in one place by the outer edge', () => {
    const film = { ...newFilm('shutter'), x: 0.2, y: 0.3 };
    expect(filmPlace(film, 3, page).x).toBeCloseTo(page.w * 0.8);
    expect(filmPlace(film, 4, page).x).toBeCloseTo(page.w * 0.2);
  });

  it('opens a film and numbers saved by an earlier version', () => {
    const { films: _, ...rest } = newDoc(photobook);
    const { y: __, ...numbers } = rest.numbers;
    const now = upgrade(photobook, { ...rest, numbers: { ...numbers, v: 'top' }, flick: { on: 'moon', v: 'bottom', color: null } } as never);
    expect(now.films.odd).toMatchObject({ kind: 'moon', y: 0.85 });
    expect(now.films.even).toBeNull();
    expect(now.numbers.y).toBe(0);
    expect(now.numbers).not.toHaveProperty('v');
  });

  it('draws a changing pen the same way for the same line, and another way for the next', () => {
    const look = (pen: Pen, seed: string) => {
      const { pieces, paths } = pageArt(withExtras([line({ pen, seed })]), 2, page, measurer);
      return JSON.stringify([pieces, paths]);
    };
    for (const pen of VARIES) {
      expect(look(pen, 'a'), pen).toBe(look(pen, 'a'));
      expect(look(pen, 'a'), pen).not.toBe(look(pen, 'b'));
      expect(look(pen, 'a'), pen).not.toMatch(/NaN|null,null/);
    }
  });

  it('breaks only what there is: no photo, no pieces', () => {
    const doc = docWith('mini-8');
    doc.pages[1] = { ...emptyPage(), extras: [line({ pen: 'shatter' })] };
    expect(pageArt(doc, 2, page, measurer).pieces).toEqual([]);
    expect(pageArt(withExtras([line({ pen: 'shatter' })]), 2, page, measurer).pieces.length).toBeGreaterThan(5);
  });

  it('knows how thick a paper is from its weight, and reads books that only knew the thickness', () => {
    expect(thicknessOf(80, 'plain')).toBe(0.1);
    expect(thicknessOf(170, 'photo')).toBe(0.17);
    expect(thicknessOf(300, 'art')).toBeGreaterThan(thicknessOf(300, 'plain'));
    const { paperGsm: _gsm, paperSort: _sort, ...old } = { ...newDoc(photobook), paperMm: 0.15 };
    expect(upgrade(photobook, old as never)).toMatchObject({ paperGsm: 120, paperSort: 'plain', paperMm: 0.15 });
  });

  it('leaves both numbers blank when there is no total', () => {
    const doc = { ...docWith('mini-8'), front: { ...newDoc(photobook).front, show: ['copies' as const] } };
    expect(pageArt(doc, 1, page, measurer).texts.flatMap((t) => t.lines).join('')).toMatch(/^No\.\u00a0+of$/);
  });

  it('does not start printing copies on books saved before they could be blank', () => {
    const old = { ...newDoc(photobook), back: { ...newDoc(photobook).back, show: ['about', 'copies', 'link'] } };
    expect(upgrade(photobook, { ...old, version: 4 } as never).back.show).toEqual(['about', 'link']);
    expect(upgrade(photobook, { ...old, version: 4, byHand: true } as never).back.show).toContain('copies');
  });
});
