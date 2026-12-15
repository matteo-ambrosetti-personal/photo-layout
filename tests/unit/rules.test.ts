import { describe, expect, it } from 'vitest';
import { BOOK_KINDS, SHAPES, SIMPLE_PAPERS, allowedPages, applyBook, bookProblem, bookRules, fitTechnique, paperProblem, shapeOf, sizeCandidates, sizesThatFit, type Orientation } from '../../src/model/rules';
import { paperById } from '../../src/model/production';
import { technique } from '../../src/model/techniques';
import { createProject } from '../../src/model/ops';
import { makeFormat, presetById } from '../../src/model/formats';
import { bookPages } from '../../src/model/bookPages';
import { bindingIssues } from '../../src/export/preflight';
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

describe('which technique works at which size', () => {
  it('fold the sheet as it is when the pages fill it', () => {
    expect(fitTechnique({ w: 148, h: 210 }, 'saddle', office)).toMatchObject({ ok: true, mode: 'exact', bleedMm: 0, sheet: { presetId: 'A4' } });
    expect(fitTechnique({ w: 74, h: 105 }, 'mini-zine-8', office)).toMatchObject({ ok: true, mode: 'exact', sheet: { presetId: 'A4' } });
    expect(fitTechnique({ w: 105, h: 148 }, 'mini-zine-8', office)).toMatchObject({ ok: true, mode: 'exact', sheet: { presetId: 'A3' } });
    expect(fitTechnique({ w: 148, h: 210 }, 'stab', office)).toMatchObject({ ok: true, mode: 'exact', perSheet: 2 });
  });

  it('print larger and trim when they do not', () => {
    const f = fitTechnique({ w: 200, h: 200 }, 'saddle', office);
    expect(f).toMatchObject({ ok: true, mode: 'trim', bleedMm: 3, sheet: { presetId: 'SRA3' } });
    expect(f.production.marks.crop).toBe(true);
  });

  it('the zine from the bug report says why and what would work', () => {
    const f = fitTechnique({ w: 297, h: 210 }, 'mini-zine-8', office);
    expect(f.ok).toBe(false);
    expect(f.reason).toMatch(/8 pages share one sheet/);
    expect(f.maxPage!.w).toBeLessThanOrEqual(115);
    expect(sizesThatFit('A', 'landscape', 'mini-zine-8', office).map((s) => [s.w, s.h])).toEqual([
      [105, 74],
    ]);
  });

  it('one-sided paper only where the book needs one side', () => {
    expect(paperProblem(photo, technique('saddle'))).toMatch(/one side/);
    expect(fitTechnique({ w: 148, h: 210 }, 'saddle', photo).ok).toBe(false);
    expect(fitTechnique({ w: 148, h: 210 }, 'japanese-fold', photo)).toMatchObject({ ok: true, production: { sides: 'single' } });
    expect(paperProblem(paperById('cotton-rag-300')!, technique('mini-zine-8'))).toMatch(/thick/);
  });

  it('every simple paper and kind is in the catalogue', () => {
    for (const p of SIMPLE_PAPERS) expect(paperById(p.id)).toBeTruthy();
    for (const k of BOOK_KINDS) for (const t of k.techniques) expect(technique(t.id).id).toBe(t.id);
  });

  it('no guided choice ever leads to pages that do not fit', () => {
    const ids = BOOK_KINDS.flatMap((k) => k.techniques.map((t) => t.id)) as TechniqueId[];
    let checked = 0;
    for (const shape of SHAPES)
      for (const orientation of ['portrait', 'landscape'] as Orientation[])
        for (const size of sizeCandidates(shape.id, orientation))
          for (const id of ids)
            for (const paper of [office, photo]) {
              const fit = fitTechnique(size, id, paper);
              if (!fit.ok) {
                expect(fit.reason, `${id} ${size.label}`).toBeTruthy();
                continue;
              }
              const album = newAlbum();
              applyBook(album, { w: size.w, h: size.h, techniqueId: id, paper, pages: 24 });
              const errors = bindingIssues(album).filter((i) => i.severity === 'error');
              expect(errors, `${id} ${size.label} ${paper.id}`).toEqual([]);
              checked++;
            }
    expect(checked).toBeGreaterThan(200);
  });
});

describe('applying a choice', () => {
  it('a zine gets its fixed page count and no bleed when it fills the sheet', () => {
    const album = newAlbum();
    applyBook(album, { w: 74, h: 105, techniqueId: 'mini-zine-8', paper: office });
    expect(bookPages(album).pages).toHaveLength(8);
    expect(album.format).toMatchObject({ widthMm: 74, heightMm: 105, bleedMm: 0 });
    expect(album.production.sheet.presetId).toBe('A4');
    expect(bookProblem(album)).toBeNull();
  });

  it('booklets come in fours; labs keep bleed', () => {
    const album = newAlbum();
    applyBook(album, { w: 148, h: 210, techniqueId: 'saddle', paper: office, pages: 10 });
    expect(bookPages(album).pages).toHaveLength(12);
    applyBook(album, { w: 200, h: 200, techniqueId: 'lab', paper: office });
    expect(album.format.bleedMm).toBe(3);
    expect(album.format.presetId).toBe('sq-20');
  });

  it('page rules per technique', () => {
    const album = newAlbum();
    expect(bookRules(album)).toMatchObject({ step: 2, crossFold: true });
    applyBook(album, { w: 148, h: 210, techniqueId: 'saddle', paper: office });
    const r = bookRules(album);
    expect(r).toMatchObject({ step: 4, crossFold: false });
    expect(allowedPages(r, 13)).toBe(16);
    expect(allowedPages(r, 400)).toBeLessThanOrEqual(r.max!);
    applyBook(album, { w: 148, h: 210, techniqueId: 'drum-leaf', paper: photo });
    expect(bookRules(album).crossFold).toBe(true);
  });

  it('flags an older album whose pages do not fit its sheet', () => {
    const album = newAlbum();
    album.production = { ...album.production, techniqueId: 'mini-zine-8', numbering: 'book' };
    album.format = { ...album.format, widthMm: 297, heightMm: 210 };
    expect(bookProblem(album)).toMatch(/do not fit/);
  });
});
