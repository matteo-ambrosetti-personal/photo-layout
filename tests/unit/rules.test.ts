import { describe, expect, it } from 'vitest';
import { BOOK_KINDS, MIN_SHORT_SIDE, PRINTER_PAPERS, SIMPLE_PAPERS, allowedPages, applyBook, bookProblem, bookRules, describeFit, fitOnSheet, maxDesignSize, paperProblem, scaledPage, shapeOf, sheetOf, sheetUsage, sizeCandidates, sizeSteps, sizesForSheet, type PageOrientation } from '../../src/model/rules';
import { impose, sidePages } from '../../src/export/imposition';
import { paperById } from '../../src/model/production';
import { technique } from '../../src/model/techniques';
import { createProject } from '../../src/model/ops';
import { makeFormat, presetById } from '../../src/model/formats';
import { bookPages } from '../../src/model/bookPages';
import { bindingIssues } from '../../src/export/preflight';
import { guideSteps } from '../../src/guide/steps';
import type { TechniqueId } from '../../src/model/types';

const office = paperById('office-80')!;
const photo = paperById('lustre-260')!;
const newAlbum = () => createProject('Test', makeFormat(presetById('sq-30')!, 'spreads'), 10);

describe('shapes and sizes', () => {
  it('A sizes are the real A sizes, in both orientations', () => {
    expect(sizeCandidates('A', 'portrait').map((s) => [s.w, s.h])).toEqual([
      [74, 105],
      [105, 148],
      [148, 210],
      [210, 297],
      [297, 420],
    ]);
    expect(sizeCandidates('A', 'landscape')[2]).toMatchObject({ w: 210, h: 148, ref: 'Same as A5' });
  });

  it('recognises the shape of a page', () => {
    expect(shapeOf(300, 300)).toEqual({ shape: '1:1', orientation: 'portrait' });
    expect(shapeOf(297, 210)).toEqual({ shape: 'A', orientation: 'landscape' });
    expect(shapeOf(200, 300).shape).toBe('3:2');
    expect(shapeOf(140, 200).shape).toBeNull();
  });
});

const sheet = (id: string) => sheetOf(PRINTER_PAPERS.find((p) => p.presetId === id)!);
const A4 = sheet('A4');
const A3 = sheet('A3');
const dims = (cards: { w: number; h: number }[]) => cards.map((c) => [c.w, c.h]);

describe('which design works at which size on the paper', () => {
  it('folds the sheet as it is when the pages fill it', () => {
    expect(fitOnSheet({ w: 148, h: 210 }, 'saddle', A4, office)).toMatchObject({ ok: true, mode: 'exact', bleedMm: 0, sheet: { presetId: 'A4' } });
    expect(fitOnSheet({ w: 74, h: 105 }, 'mini-zine-8', A4, office)).toMatchObject({ ok: true, mode: 'exact', perSheet: 1, sheet: { presetId: 'A4' } });
    expect(fitOnSheet({ w: 105, h: 148 }, 'mini-zine-8', A3, office)).toMatchObject({ ok: true, mode: 'exact', sheet: { presetId: 'A3' } });
    expect(fitOnSheet({ w: 148, h: 210 }, 'stab', A4, office)).toMatchObject({ ok: true, mode: 'exact', perSheet: 2 });
  });

  it('prints larger and trims when they do not', () => {
    const f = fitOnSheet({ w: 200, h: 200 }, 'saddle', sheet('SRA3'), office);
    expect(f).toMatchObject({ ok: true, mode: 'trim', bleedMm: 3, sheet: { presetId: 'SRA3' } });
    expect(f.production.marks.crop).toBe(true);
  });

  it('the zine from the bug report: A4 pages do not fit on A4 paper, and it says how large they can be', () => {
    const f = fitOnSheet({ w: 210, h: 297 }, 'mini-zine-8', A4, office);
    expect(f.ok).toBe(false);
    expect(f.reason).toMatch(/^Too big for A4: 8 pages share one sheet, so pages can be at most/);
    expect(f.maxPage!.w).toBeLessThanOrEqual(75);
    expect(maxDesignSize({ w: 210, h: 297 }, 'mini-zine-8', A4, office)).toEqual(f.maxPage);
  });

  it('one-sided paper only where the book needs one side', () => {
    expect(paperProblem(photo, technique('saddle'))).toMatch(/one side/);
    expect(fitOnSheet({ w: 148, h: 210 }, 'saddle', A4, photo).ok).toBe(false);
    expect(fitOnSheet({ w: 148, h: 210 }, 'japanese-fold', A3, photo)).toMatchObject({ ok: true, production: { sides: 'single' } });
    expect(paperProblem(paperById('cotton-rag-300')!, technique('mini-zine-8'))).toMatch(/thick/);
  });

  it('every simple paper and kind is in the catalogue', () => {
    for (const p of SIMPLE_PAPERS) expect(paperById(p.id)).toBeTruthy();
    for (const k of BOOK_KINDS) for (const t of k.techniques) expect(technique(t.id).id).toBe(t.id);
    for (const p of PRINTER_PAPERS) expect(p).toBeTruthy();
  });
});

describe('sizes offered for a design on a paper', () => {
  it('a mini zine on A4 paper: A7 pages fill the sheet', () => {
    const cards = sizesForSheet('mini-zine-8', A4, office, 'portrait');
    expect(cards[0]).toMatchObject({ w: 74, h: 105, kind: 'fill', note: 'Fills the A4 sheet' });
    expect(cards[0].fit).toMatchObject({ mode: 'exact', perSheet: 1 });
    // Nothing offered is larger than what fits.
    for (const c of cards) expect(c.w * c.h).toBeLessThanOrEqual(75 * 106);
  });

  it('on A3 paper the same zine fits twice, or once at A6', () => {
    const cards = sizesForSheet('mini-zine-8', A3, office, 'portrait');
    expect(dims(cards.filter((c) => c.kind === 'fill'))).toEqual([
      [105, 148],
      [74, 105],
      [52, 74],
    ]);
    expect(cards[1].note).toBe('2 per A3 sheet, no trimming');
    const two = cards.find((c) => c.w === 74)!;
    expect(two.fit).toMatchObject({ mode: 'exact', perSheet: 2, production: { copies: 2 } });
  });

  it('a folded booklet on A4 paper has A5 pages, or A6 with two per sheet', () => {
    const cards = sizesForSheet('saddle', A4, office, 'portrait');
    expect(cards[0]).toMatchObject({ w: 148, h: 210, kind: 'fill' });
    expect(cards.some((c) => c.w === 105 && c.h === 148 && c.fit.perSheet === 2)).toBe(true);
  });

  it('landscape and square pages get their own sizes', () => {
    const land = sizesForSheet('saddle', A4, office, 'landscape');
    expect(land.length).toBeGreaterThan(0);
    for (const c of land) expect(c.w).toBeGreaterThan(c.h);
    const sq = sizesForSheet('stab', A4, office, 'square');
    expect(sq.length).toBeGreaterThan(0);
    for (const c of sq) expect(c.w).toBe(c.h);
  });

  it('a lab book has no printer paper', () => {
    expect(sizesForSheet('lab', A4, office, 'portrait')).toEqual([]);
    expect(fitOnSheet({ w: 300, h: 300 }, 'lab', A4, office)).toMatchObject({ ok: true, mode: 'lab', sheet: null });
  });

  it('no size offered for any design, paper and orientation leads to pages that do not fit', () => {
    const ids = BOOK_KINDS.flatMap((k) => k.techniques.map((t) => t.id)).filter((id) => id !== 'lab') as TechniqueId[];
    let checked = 0;
    for (const id of ids)
      for (const paperSheet of ['A4', 'A3', 'Letter'].map(sheet))
        for (const o of ['portrait', 'landscape', 'square'] as PageOrientation[])
          for (const paper of [office, photo]) {
            if (paperProblem(paper, technique(id))) continue;
            for (const card of sizesForSheet(id, paperSheet, paper, o)) {
              for (const copies of [1, card.fit.perSheet]) {
                const album = newAlbum();
                applyBook(album, { w: card.w, h: card.h, techniqueId: id, paper, sheet: paperSheet, copies, pages: 16 });
                const plan = impose({ pageCount: bookPages(album).pages.length, trimW: album.format.widthMm, trimH: album.format.heightMm, bleed: album.format.bleedMm, prod: album.production });
                expect(plan.fits, `${id} ${card.w}x${card.h} on ${paperSheet.presetId}`).toBe(true);
                expect(bookProblem(album), `${id} ${card.w}x${card.h}`).toBeNull();
                const errors = bindingIssues(album).filter((i) => i.severity === 'error');
                expect(errors, `${id} ${card.w}x${card.h} ${paper.id}`).toEqual([]);
                checked++;
              }
            }
          }
    expect(checked).toBeGreaterThan(200);
  });
});

describe('the book on its paper', () => {
  it('an A7 zine fills an A4 sheet; on A3 one zine is trimmed from the middle, and two fill it', () => {
    const a4 = sheetUsage(fitOnSheet({ w: 74, h: 105 }, 'mini-zine-8', A4, office).plan!);
    expect(a4.w).toBeCloseTo(1, 2);
    expect(a4.h).toBeCloseTo(1, 2);
    const one = sheetUsage(fitOnSheet({ w: 74, h: 105 }, 'mini-zine-8', A3, office).plan!);
    expect(one.w).toBeCloseTo(296 / 420, 2);
    expect(one.h).toBeCloseTo(210 / 297, 2);
    const two = sheetUsage(fitOnSheet({ w: 74, h: 105 }, 'mini-zine-8', A3, office, undefined, undefined, 2).plan!);
    expect(two.w).toBeCloseTo(1, 2);
    expect(two.h).toBeCloseTo(1, 1);
  });

  it('scales a page keeping its shape, with A sizes to the millimetre', () => {
    expect(scaledPage({ w: 74, h: 105 }, 148)).toEqual({ w: 105, h: 148 });
    expect(scaledPage({ w: 297, h: 210 }, 210)).toEqual({ w: 210, h: 148 });
    expect(scaledPage({ w: 100, h: 150 }, 120)).toEqual({ w: 80, h: 120 });
    expect(scaledPage({ w: 120, h: 120 }, 90)).toEqual({ w: 90, h: 90 });
  });

  it('the size slider of the zine on A4 runs from a small zine to the A7 pages that fill the sheet', () => {
    const steps = sizeSteps({ w: 74, h: 105 }, 'mini-zine-8', A4, office);
    expect(Math.min(steps[0].w, steps[0].h)).toBeGreaterThanOrEqual(MIN_SHORT_SIDE - 1);
    expect(steps.at(-1)).toEqual({ w: 74, h: 105 });
    // sizes too big to trim but too small to fill the sheet are not offered
    expect(steps.some((p) => p.h === 100)).toBe(false);
    for (let i = 1; i < steps.length; i++) expect(steps[i].h).toBeGreaterThan(steps[i - 1].h);
  });

  it('every size on the slider prints, for every design, paper and shape', () => {
    const ids = BOOK_KINDS.flatMap((k) => k.techniques.map((t) => t.id)).filter((id) => id !== 'lab') as TechniqueId[];
    const t0 = performance.now();
    let checked = 0;
    let slowest = 0;
    for (const id of ids)
      for (const paperSheet of [A4, A3])
        for (const page of [
          { w: 148, h: 210 },
          { w: 200, h: 150 },
          { w: 150, h: 150 },
        ]) {
          const paper = paperProblem(office, technique(id)) ? photo : office;
          const s0 = performance.now();
          const steps = sizeSteps(page, id, paperSheet, paper, undefined, 16);
          slowest = Math.max(slowest, performance.now() - s0);
          for (const p of steps) {
            expect(fitOnSheet(p, id, paperSheet, paper, undefined, 16).sheet, `${id} ${p.w}x${p.h} on ${paperSheet.presetId}`).not.toBeNull();
            expect(p.w > p.h).toBe(page.w > page.h);
            checked++;
          }
        }
    expect(checked).toBeGreaterThan(1000);
    // fast enough to recompute while choosing
    expect(slowest, `slowest ${slowest.toFixed(0)} ms, all ${(performance.now() - t0).toFixed(0)} ms`).toBeLessThan(400);
  });
});

describe('copies on one sheet', () => {
  it('two zines on A3, each with the same pages, fronts and backs matching', () => {
    const fit = fitOnSheet({ w: 74, h: 105 }, 'zine-16-minibook', A3, office, undefined, undefined, 2);
    expect(fit).toMatchObject({ ok: true, perSheet: 2, production: { copies: 2 } });
    const plan = fit.plan!;
    expect(plan.sheets).toHaveLength(1);
    const front = sidePages(plan.sheets[0].front);
    const back = sidePages(plan.sheets[0].back);
    expect(front.length).toBe(16);
    // The two halves of the front carry the same pages, and so do the two halves of the back.
    expect(new Set(front).size).toBe(8);
    expect(new Set(back).size).toBe(8);
    expect(plan.sheets[0].formIds).toEqual([0, 0]);
    expect(describeFit(fit, technique('zine-16-minibook'))).toMatch(/carries 2 zines: cut it in half/);
    // The guide cuts the copies apart before folding each one
    const steps = guideSteps(fit.production, plan);
    const cut = steps.findIndex((s) => s.title === 'Cut each sheet in half');
    expect(cut).toBe(steps.findIndex((s) => s.kind === 'print') + 1);
    expect(steps[cut].text).toMatch(/carries 2 copies.*make each copy the same way/);
    expect(steps[cut].scene).toEqual({ type: 'cut', sheet: 0, copies: true });
    expect(plan.sheets[0].placed).toHaveLength(2);
    // and the print check names each page once
    expect(steps[cut - 1].check).not.toMatch(/(\b\d+\b).*, \1,/);
  });

  it('a single zine on its own sheet has no step to cut copies apart', () => {
    const fit = fitOnSheet({ w: 74, h: 105 }, 'mini-zine-8', A4, office);
    expect(guideSteps(fit.production, fit.plan!).some((s) => /Cut each sheet/.test(s.title))).toBe(false);
  });

  it('copies never exceed what fits on one sheet', () => {
    expect(fitOnSheet({ w: 74, h: 105 }, 'mini-zine-8', A4, office, undefined, undefined, 5).production.copies).toBe(1);
  });

  it('a booklet printed twice makes two of each folded sheet', () => {
    const album = newAlbum();
    applyBook(album, { w: 105, h: 148, techniqueId: 'saddle', paper: office, sheet: A4, copies: 2, pages: 8 });
    const plan = impose({ pageCount: 8, trimW: 105, trimH: 148, bleed: album.format.bleedMm, prod: album.production });
    expect(plan.copies).toBe(2);
    expect(plan.sheets.map((s) => s.formIds)).toEqual([
      [0, 0],
      [1, 1],
    ]);
  });
});

describe('applying a choice', () => {
  it('a zine gets its fixed page count and no bleed when it fills the sheet', () => {
    const album = newAlbum();
    applyBook(album, { w: 74, h: 105, techniqueId: 'mini-zine-8', paper: office, sheet: A4 });
    expect(bookPages(album).pages).toHaveLength(8);
    expect(album.format).toMatchObject({ widthMm: 74, heightMm: 105, bleedMm: 0 });
    expect(album.production.sheet.presetId).toBe('A4');
    expect(bookProblem(album)).toBeNull();
  });

  it('booklets come in fours; labs keep bleed', () => {
    const album = newAlbum();
    applyBook(album, { w: 148, h: 210, techniqueId: 'saddle', paper: office, sheet: A4, pages: 10 });
    expect(bookPages(album).pages).toHaveLength(12);
    applyBook(album, { w: 200, h: 200, techniqueId: 'lab', paper: office });
    expect(album.format.bleedMm).toBe(3);
    expect(album.format.presetId).toBe('sq-20');
  });

  it('page rules per technique', () => {
    const album = newAlbum();
    expect(bookRules(album)).toMatchObject({ step: 2, crossFold: true });
    applyBook(album, { w: 148, h: 210, techniqueId: 'saddle', paper: office, sheet: A4 });
    const r = bookRules(album);
    expect(r).toMatchObject({ step: 4, crossFold: false });
    expect(allowedPages(r, 13)).toBe(16);
    expect(allowedPages(r, 400)).toBeLessThanOrEqual(r.max!);
    applyBook(album, { w: 148, h: 210, techniqueId: 'drum-leaf', paper: photo, sheet: A3 });
    expect(bookRules(album).crossFold).toBe(true);
  });

  it('flags an older album whose pages do not fit its sheet', () => {
    const album = newAlbum();
    album.production = { ...album.production, techniqueId: 'mini-zine-8', numbering: 'book' };
    album.format = { ...album.format, widthMm: 297, heightMm: 210 };
    expect(bookProblem(album)).toMatch(/do not fit/);
  });
});
