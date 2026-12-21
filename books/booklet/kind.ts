import { gridLines, gridSlots } from '../../src/studio/book';
import { bothSides, grid, lines, nested } from '../../src/studio/designs';
import type { BookKind, Design, PrintSheet, Size, Step } from '../../src/studio/types';

/** The stapled booklet, a kind of its own. It has no page yet: add the other files of books/zine to give it one. */
function bookletSheets(s: Size, pages: number): PrintSheet[] {
  const fold = gridLines(s, 2, 1, [['fold', 1, 0, 1, 1]]);
  return Array.from({ length: pages / 4 }, (_, i) => ({
    front: { slots: gridSlots(s, [[pages - 2 * i, 1 + 2 * i]]), lines: fold },
    back: { slots: gridSlots(s, [[2 + 2 * i, pages - 1 - 2 * i]]), lines: fold },
  }));
}

const booklet: Design = {
  id: 'booklet',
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
  steps: (pages): Step[] => [
    { text: bothSides(`the ${pages / 4} sheets`), art: lines(2, 1, [], false, [1, 0]) },
    { text: 'Fold each sheet in half, with its lowest page number on the outside.', art: lines(2, 1, [['fold', 1, 0, 1, 1]], false, [1, 0]) },
    { text: 'Slip the sheets inside each other. The cover goes on the outside and the page numbers run in order.', art: { kind: 'nest' } },
    { text: 'Put two staples through the fold from the outside. A long-reach stapler makes this easy.', art: { kind: 'staple' } },
    { text: 'Press it flat. If the inner pages stick out, trim the open edge.', art: { kind: 'book' } },
  ],
};

export const booklets: BookKind = { id: 'booklet', name: 'Booklet', noun: 'booklet', designs: [booklet] };
