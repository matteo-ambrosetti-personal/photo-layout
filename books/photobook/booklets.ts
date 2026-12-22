import { gridLines, gridSlots } from '../../src/studio/book';
import { bothSides, grid, lines, nested } from '../../src/studio/designs';
import { foldAll } from '../../src/studio/folding';
import type { Design, PrintSheet, Size, Step } from '../../src/studio/types';

/** Sheets folded in half inside each other and stapled through the fold. */

const closing = (what: string): Step[] => [
  { text: `Slip the ${what} inside each other. The cover goes on the outside and the page numbers run in order.`, art: { kind: 'nest' } },
  { text: 'Put two staples through the fold from the outside, or sew through three holes with strong thread.', art: { kind: 'staple' } },
  { text: 'Fold it closed, press it under books, and trim the open side if the inner pages stick out.', art: { kind: 'book' } },
];

function bookletSheets(s: Size, pages: number): PrintSheet[] {
  const fold = gridLines(s, 2, 1, [['fold', 1, 0, 1, 1]]);
  return Array.from({ length: pages / 4 }, (_, i) => ({
    front: { slots: gridSlots(s, [[pages - 2 * i, 1 + 2 * i]]), lines: fold },
    back: { slots: gridSlots(s, [[2 + 2 * i, pages - 1 - 2 * i]]), lines: fold },
  }));
}

const booklet: Design = {
  id: 'booklet',
  group: 'Booklets',
  name: 'Stapled booklet',
  summary: 'The classic: half-sheet pages, as many as you need',
  needs: 'Stapler',
  pages: { min: 8, max: 48, step: 4, start: 16 },
  posterBack: false,
  twoSided: true,
  orientation: 'landscape',
  pageSize: (s) => grid(s, 2, 1),
  sheets: bookletSheets,
  folds: (pages) => nested(pages / 4, true),
  steps: (pages) => [
    { text: bothSides(`the ${pages / 4} sheets`), art: lines(2, 1, [], false, [1, 0]) },
    { text: 'Fold each sheet in half, with its lowest page number on the outside.', art: lines(2, 1, [['fold', 1, 0, 1, 1]], false, [1, 0]) },
    ...closing('sheets'),
  ],
  folding: () => ({
    cols: 2,
    rows: 1,
    steps: [
      { text: 'Slip the sheets inside each other, page 1 on top, and put two staples on the middle line.', moves: [{ kind: 'staple' }] },
      { text: 'Fold them all together along the staples, the back page going behind.', moves: [foldAll('x', 1, [0])] },
      { text: 'Trim the open side, where the inner pages stick out.', moves: [{ kind: 'trim', open: true }] },
      { text: 'Let it go. The folds spring back a little: a night under heavy books keeps it shut.', moves: [{ kind: 'rest' }] },
    ],
  }),
};

/** Two small folded sheets on each sheet of paper, cut apart first. */
function halvedSheets(s: Size, pages: number): PrintSheet[] {
  const marks = gridLines(s, 2, 2, [
    ['cut', 0, 1, 2, 1],
    ['fold', 1, 0, 1, 2],
  ]);
  const outer = (k: number) => [pages - 2 * k, 1 + 2 * k];
  const inner = (k: number) => [2 + 2 * k, pages - 1 - 2 * k];
  return Array.from({ length: pages / 8 }, (_, i) => ({
    front: { slots: gridSlots(s, [outer(2 * i), outer(2 * i + 1)]), lines: marks },
    back: { slots: gridSlots(s, [inner(2 * i), inner(2 * i + 1)]), lines: marks },
  }));
}

const halved = (id: string, name: string, summary: string, orientation: Design['orientation']): Design => ({
  id,
  group: 'Booklets',
  name,
  summary,
  needs: 'Scissors, stapler',
  pages: { min: 8, max: 48, step: 8, start: 16 },
  posterBack: false,
  twoSided: true,
  orientation,
  pageSize: (s) => grid(s, 2, 2),
  sheets: halvedSheets,
  folds: (pages) => nested(pages / 4, true),
  steps: (pages) => [
    { text: bothSides(pages === 8 ? 'the sheet' : `the ${pages / 8} sheets`, orientation), art: lines(2, 2, [], orientation === 'portrait', [1, 0]) },
    { text: 'Cut across the middle of each sheet.', art: lines(2, 2, [['cut', 0, 1, 2, 1], ['crease', 1, 0, 1, 2]], orientation === 'portrait', [1, 0]) },
    { text: 'Fold each half, with its lowest page number on the outside.', art: lines(2, 1, [['fold', 1, 0, 1, 1]], false, [1, 0]) },
    ...closing('folded halves'),
  ],
});

/** The two squares of a sheet: as large as fits, in the middle. */
function squares(s: Size) {
  const side = Math.min(s.w / 2, s.h);
  return { side, x: (s.w - 2 * side) / 2, y: (s.h - side) / 2 };
}

const square: Design = {
  id: 'booklet-square',
  group: 'Booklets',
  name: 'Square booklet',
  summary: 'Square pages, trimmed from half sheets',
  needs: 'Scissors or a cutter, stapler',
  pages: { min: 8, max: 48, step: 4, start: 16 },
  posterBack: false,
  twoSided: true,
  orientation: 'landscape',
  pageSize: (s) => ({ w: squares(s).side, h: squares(s).side }),
  sheets: (s, pages) => {
    const { side, x, y } = squares(s);
    const trims = [...(y > 0 ? [y, s.h - y].map((v) => ({ kind: 'cut' as const, x1: 0, y1: v, x2: s.w, y2: v })) : []), ...(x > 0 ? [x, s.w - x].map((v) => ({ kind: 'cut' as const, x1: v, y1: 0, x2: v, y2: s.h })) : [])];
    const marks = [...trims, { kind: 'fold' as const, x1: s.w / 2, y1: y, x2: s.w / 2, y2: s.h - y }];
    const pair = (l: number, r: number) => ({ slots: [l, r].map((page, i) => ({ page, turned: false, x: x + i * side, y, w: side, h: side })), lines: marks });
    return Array.from({ length: pages / 4 }, (_, i) => ({ front: pair(pages - 2 * i, 1 + 2 * i), back: pair(2 + 2 * i, pages - 1 - 2 * i) }));
  },
  folds: (pages) => nested(pages / 4, true),
  steps: (pages) => [
    { text: bothSides(`the ${pages / 4} sheets`), art: lines(2, 1, [], false, [1, 0]) },
    { text: 'Cut each sheet along the lines, so two squares stay side by side.', art: lines(8, 8, [['cut', 0, 1, 8, 1], ['cut', 0, 7, 8, 7]]) },
    { text: 'Fold each one between the squares, with its lowest page number on the outside.', art: lines(2, 1, [['fold', 1, 0, 1, 1]], false, [1, 0]) },
    ...closing('sheets'),
  ],
};

export const booklets = [booklet, halved('booklet-pocket', 'Pocket booklet', 'Small upright pages, four to a side', 'portrait'), halved('booklet-wide', 'Wide booklet', 'Small landscape pages, four to a side', 'landscape'), square];
