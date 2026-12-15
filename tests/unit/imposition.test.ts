import { describe, expect, it } from 'vitest';
import { impose, sidePages, ZINE_GRIDS, type ImpositionPlan } from '../../src/export/imposition';
import { defaultProduction, paperById, withTechnique } from '../../src/model/production';
import type { Production, TechniqueId } from '../../src/model/types';
import { anyFolding, mid, sheetCells, type Cell, type Face } from './foldsim';

function prod(id: TechniqueId, patch: Partial<Production> = {}): Production {
  return { ...withTechnique(defaultProduction(), id), ...patch };
}

const A4 = { presetId: 'A4', widthMm: 210, heightMm: 297 };
const A3 = { presetId: 'A3', widthMm: 297, heightMm: 420 };

function plan(id: TechniqueId, pages: number, patch: Partial<Production> = {}, W = 148, H = 210): ImpositionPlan {
  return impose({ pageCount: pages, trimW: W, trimH: H, bleed: 3, prod: prod(id, patch) });
}

describe('saddle stitch', () => {
  it('nests 8 pages on two sheets in booklet order', () => {
    const p = plan('saddle', 8, { sheet: A3, paper: paperById('office-80')! });
    expect(p.forms.map((f) => [sidePages({ slots: f.front, marks: [] }), sidePages({ slots: f.back!, marks: [] })])).toEqual([
      [
        [8, 1],
        [2, 7],
      ],
      [
        [6, 3],
        [4, 5],
      ],
    ]);
    expect(p.doubleSided).toBe(true);
  });

  it('pads to a multiple of four and shifts inner sheets towards the fold', () => {
    const p = plan('saddle', 10, { sheet: A3, paper: paperById('silk-150')! });
    expect(p.pages).toBe(12);
    expect(p.blanksAdded).toBe(2);
    const creep = p.forms.map((f) => f.front[0].creepMm);
    expect(creep[0]).toBe(0);
    expect(creep[2]).toBeCloseTo(2 * 0.13 * 1.2);
    // pages 11 and 12 are blanks
    expect(p.forms[0].front.map((s) => s.page)).toEqual([null, 1]);
  });

  it('A5 pages fit one folded sheet per A4 landscape side, flip on the short edge', () => {
    const p = plan('saddle', 8, { sheet: A4, printerMarginMm: 0, marks: { crop: false, fold: false, labels: false } }, 140, 200);
    expect(p.fits).toBe(true);
    expect(p.sheetW).toBe(297);
    expect(p.flip).toBe('short');
    expect(p.sheets).toHaveLength(2);
  });
});

describe('folding proofs (paper simulator)', () => {
  const face = (page: number | null, rot: 0 | 180 = 0): Face => ({ page, rot });

  it('folio sections read in order when the stack is folded once', () => {
    for (const pages of [4, 8, 12, 16]) {
      const p = plan('saddle', pages, { sheet: A3, paper: paperById('office-80')! });
      // flat stack, outer sheet first
      const cells: Cell[] = [];
      p.forms.forEach((f, i) => {
        const front = [f.front.map((s) => face(s.page))];
        const back = [f.back!.map((s) => face(s.page))];
        cells.push(...sheetCells(front, back, i));
      });
      // try both stacking orders (outer sheet at the bottom or the top)
      const reversed = cells.map((c) => ({ ...c, z: -c.z }));
      const ok = [cells, reversed].some((start) => anyFolding(start, [{ axis: 'x', pos: mid('x') }], pages));
      expect(ok, `${pages} pages`).toBe(true);
    }
  });

  it('the 16-page minibook grid folds into a book (fold, fold, fold)', () => {
    const z = ZINE_GRIDS['zine-16-minibook'];
    const toFaces = (g: typeof z.front) => g.map((row) => row.map(([p, r]) => face(p, r)));
    const cells = sheetCells(toFaces(z.front), toFaces(z.back!));
    expect(anyFolding(cells, [{ axis: 'y', pos: mid('y') }, { axis: 'x', pos: mid('x') }, { axis: 'x', pos: mid('x') }], 16)).toBe(true);
  });

  it('the simulator rejects a wrong grid', () => {
    const z = ZINE_GRIDS['zine-16-minibook'];
    const toFaces = (g: typeof z.front) => g.map((row) => row.map(([p, r]) => face(p, r)));
    const front = toFaces(z.front);
    [front[1][1], front[1][2]] = [front[1][2], front[1][1]];
    const cells = sheetCells(front, toFaces(z.back!));
    expect(anyFolding(cells, [{ axis: 'y', pos: mid('y') }, { axis: 'x', pos: mid('x') }, { axis: 'x', pos: mid('x') }], 16)).toBe(false);
  });

  it('zine grids use every page exactly once', () => {
    for (const [id, z] of Object.entries(ZINE_GRIDS)) {
      const all = [...z.front.flat(), ...(z.back ? z.back.flat() : [])].map(([p]) => p).sort((a, b) => a - b);
      const n = id === 'mini-zine-8' ? 8 : 16;
      expect(all, id).toEqual(Array.from({ length: n }, (_, i) => i + 1));
    }
  });
});

describe('signatures', () => {
  it('balances sheets across sections and numbers each section in order', () => {
    const p = plan('signatures', 20, { sheet: A3, sheetsPerSignature: 2, paper: paperById('silk-150')! });
    expect(p.sections.map((s) => s.length)).toEqual([2, 2, 1]);
    expect(p.forms[4].front.map((s) => s.page)).toEqual([20, 17]);
    expect(p.forms[4].back!.map((s) => s.page)).toEqual([18, 19]);
    expect(p.forms[2].label).toBe('Section 2, sheet 1');
  });
});

describe('single leaves', () => {
  it('mirrors backs for left-right turning and supports cut-and-stack', () => {
    const opts = { sheet: A3, marks: { crop: false, fold: false, labels: false }, printerMarginMm: 0 };
    const p = plan('stab', 16, opts, 140, 200);
    expect(p.cols * p.rows).toBe(4);
    const s0 = p.sheets[0];
    // four leaves on A3; on the back each leaf sits in the mirrored column
    expect(s0.front.slots.map((s) => s.page)).toEqual([1, 3, 5, 7]);
    expect(s0.back!.slots.map((s) => s.page)).toEqual([2, 4, 6, 8]);
    expect(s0.back!.slots[0].x).toBeGreaterThan(s0.back!.slots[1].x);
    expect(s0.back!.slots[0].x).toBeCloseTo(s0.front.slots[1].x);
    const cs = plan('stab', 16, { ...opts, cutAndStack: true }, 140, 200);
    expect(cs.sheets[0].front.slots.map((s) => s.page)).toEqual([1, 5, 9, 13]);
    expect(cs.sheets[1].front.slots.map((s) => s.page)).toEqual([3, 7, 11, 15]);
  });

  it('one-sided paper: mounted pairs or blank backs', () => {
    const lustre = paperById('lustre-260')!;
    const m = plan('glue', 4, { paper: lustre, sides: 'single', singleSided: 'mount', sheet: A4 }, 140, 200);
    expect(m.forms.map((f) => f.label)).toEqual(['Leaf 1 front', 'Leaf 1 back', 'Leaf 2 front', 'Leaf 2 back']);
    expect(m.doubleSided).toBe(false);
    const b = plan('glue', 4, { paper: lustre, sides: 'single', singleSided: 'blank-backs', sheet: A4 }, 140, 200);
    expect(b.forms).toHaveLength(4);
    expect(b.forms.every((f) => f.back === null)).toBe(true);
  });
});

describe('one-sided structures', () => {
  it('Japanese fold prints recto and verso side by side', () => {
    const p = plan('japanese-fold', 6, { paper: paperById('washi-40')!, sheet: A3 });
    expect(p.forms.map((f) => f.front.map((s) => s.page))).toEqual([
      [1, 2],
      [3, 4],
      [5, 6],
    ]);
    expect(p.forms[0].front[0].spine).toBe('left');
    expect(p.forms[0].lines[0].kind).toBe('fold-mountain');
  });

  it('drum leaf prints reader spreads, one per sheet', () => {
    const p = plan('drum-leaf', 8, { paper: paperById('lustre-260')!, sheet: A3 });
    expect(p.forms.map((f) => f.front.map((s) => s.page))).toEqual([
      [1, 2],
      [3, 4],
      [5, 6],
      [7, 8],
    ]);
    const book = plan('drum-leaf', 6, { paper: paperById('lustre-260')!, sheet: A3, numbering: 'book' });
    expect(book.forms.map((f) => f.front.map((s) => s.page))).toEqual([
      [null, 1],
      [2, 3],
      [4, 5],
      [6, null],
    ]);
  });

  it('accordion strips continue folds and carry glue tabs', () => {
    const p = plan('accordion', 7, { sheet: A4, sides: 'single', paper: paperById('cardstock-300')! }, 60, 90);
    const perStrip = p.forms[0].front.filter((s) => s.kind === 'page').length;
    expect(perStrip).toBeGreaterThanOrEqual(3);
    expect(p.forms[0].front.some((s) => s.kind === 'glue-tab')).toBe(true);
    expect(p.forms.at(-1)!.front.some((s) => s.kind === 'glue-tab')).toBe(false);
    const allPages = p.forms.flatMap((f) => f.front.filter((s) => s.kind === 'page').map((s) => s.page));
    expect(allPages).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('double-sided accordion continues on the back', () => {
    const p = plan('accordion', 6, { sheet: A3, sides: 'double', paper: paperById('silk-150')! }, 60, 90);
    expect(p.forms[0].front.filter((s) => s.kind === 'page').map((s) => s.page)).toEqual([1, 2, 3]);
    // back, as seen after turning over: panel 3's back is first
    expect(p.forms[0].back!.filter((s) => s.kind === 'page').map((s) => s.page)).toEqual([6, 5, 4]);
  });

  it('flag book makes one card per page plus a spine', () => {
    const p = plan('flag-book', 9, { sheet: A3 }, 100, 40);
    expect(p.forms.filter((f) => f.kind === 'card')).toHaveLength(9);
    expect(p.forms.at(-1)!.kind).toBe('spine');
  });
});

describe('fit and scale', () => {
  it('reports when pages do not fit and how much to scale', () => {
    const p = plan('saddle', 8, { sheet: A4 }, 210, 297);
    expect(p.fits).toBe(false);
    expect(p.fitScale).toBeLessThan(1);
    expect(p.warnings.join(' ')).toContain('do not fit');
    expect(p.maxPage!.w).toBeLessThan(210);
  });

  it('mini zine fills a sheet as a 4 × 2 grid', () => {
    const too = plan('mini-zine-8', 8, { sheet: A4, printerMarginMm: 3, marks: { crop: false, fold: true, labels: false } }, 70, 98);
    expect(too.fits).toBe(false);
    const p = plan('mini-zine-8', 8, { sheet: A4, printerMarginMm: 3, marks: { crop: false, fold: true, labels: false } }, too.maxPage!.w, too.maxPage!.h);
    expect(p.fits).toBe(true);
    expect(p.sheets).toHaveLength(1);
    expect(p.sheets[0].back).toBeNull();
    expect(p.sheets[0].front.slots.filter((s) => s.rotation === 180)).toHaveLength(4);
    expect(p.sheets[0].front.marks.some((m) => m.kind === 'slit')).toBe(true);
  });
});
