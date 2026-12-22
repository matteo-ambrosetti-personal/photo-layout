import { gridLines, gridSlots } from '../../src/studio/book';
import { actualSize, bothSides, grid, lines } from '../../src/studio/designs';
import type { Design, Step } from '../../src/studio/types';

/** Thicker books: a stack of leaves held along one side. */

/** What the thread, wire or screws hide of each page. */
const HELD_MM = 10;

const bind = (what: string): Step[] => [
  { text: `Stack the ${what} in page order, with the front on top, and tap them level.`, art: { kind: 'stack' } },
  { text: 'Clamp the stack. Make holes about 6 mm from the spine and sew it with strong thread, or use a punch with rings, a coil or screws.', art: { kind: 'sew' } },
];

const japanese: Design = {
  id: 'japanese-fold',
  group: 'Bound books',
  name: 'Japanese fold',
  summary: 'Printed on one side only: the folded edge is the open side, the loose edges are sewn',
  needs: 'Needle and strong thread',
  pages: { min: 8, max: 80, step: 2, start: 16 },
  posterBack: false,
  twoSided: false,
  orientation: 'landscape',
  gutterMm: HELD_MM,
  pageSize: (s) => grid(s, 2, 1),
  sheets: (s, pages) => Array.from({ length: pages / 2 }, (_, i) => ({ front: { slots: gridSlots(s, [[2 * i + 1, 2 * i + 2]]), lines: gridLines(s, 2, 1, [['fold', 1, 0, 1, 1]]) }, back: null })),
  steps: (pages) => [
    { text: `Print the ${pages / 2} sheets on one side, ${actualSize}.`, art: lines(2, 1, [], false, [0, 0]) },
    { text: 'Fold each sheet in half with the pictures outside.', art: lines(2, 1, [['fold', 1, 0, 1, 1]], false, [0, 0]) },
    ...bind('folded sheets, loose edges on the left,'),
  ],
};

const flat: Design = {
  id: 'flat-opening',
  group: 'Bound books',
  name: 'Flat photo book',
  summary: 'Opens completely flat, so a photo across two pages has no gap',
  needs: 'Glue stick',
  pages: { min: 4, max: 40, step: 2, start: 12 },
  posterBack: false,
  twoSided: false,
  orientation: 'landscape',
  pageSize: (s) => grid(s, 2, 1),
  // One opening per sheet. The first sheet is the cover, which wraps round the others.
  sheets: (s, pages) => Array.from({ length: pages / 2 }, (_, i) => ({ front: { slots: gridSlots(s, [i ? [2 * i, 2 * i + 1] : [pages, 1]]), lines: gridLines(s, 2, 1, [['fold', 1, 0, 1, 1]]) }, back: null })),
  steps: (pages) => [
    { text: `Print the ${pages / 2} sheets on one side, ${actualSize}. The first one is the cover.`, art: lines(2, 1, [], false, [1, 0]) },
    { text: 'Fold every sheet in half with the pictures inside. Fold the cover the other way.', art: lines(2, 1, [['fold', 1, 0, 1, 1]]) },
    { text: 'Stack the sheets in page order with their folds together, and glue each blank back to the next.', art: { kind: 'stack' } },
    { text: 'Wrap the cover round the stack and glue it on. Dry it under heavy books.', art: { kind: 'book' } },
  ],
};

const leaves: Design = {
  id: 'side-bound',
  group: 'Bound books',
  name: 'Side-bound book',
  summary: 'Full-sheet pages, sewn or ring-bound along the side',
  needs: 'Needle and strong thread, or a hole punch',
  pages: { min: 4, max: 80, step: 2, start: 16 },
  posterBack: false,
  twoSided: true,
  orientation: 'portrait',
  gutterMm: HELD_MM,
  pageSize: (s) => s,
  sheets: (s, pages) => Array.from({ length: pages / 2 }, (_, i) => ({ front: { slots: gridSlots(s, [[2 * i + 1]]), lines: [] }, back: { slots: gridSlots(s, [[2 * i + 2]]), lines: [] } })),
  steps: (pages) => [{ text: bothSides(`the ${pages / 2} sheets`, 'portrait'), art: lines(1, 1, [], true, [0, 0]) }, ...bind('sheets')],
};

const smallLeaves: Design = {
  id: 'side-bound-half',
  group: 'Bound books',
  name: 'Small side-bound book',
  summary: 'Half-sheet pages, sewn or ring-bound along the side',
  needs: 'Scissors, needle and strong thread, or a hole punch',
  pages: { min: 8, max: 80, step: 4, start: 16 },
  posterBack: false,
  twoSided: true,
  orientation: 'landscape',
  gutterMm: HELD_MM,
  pageSize: (s) => grid(s, 2, 1),
  sheets: (s, pages) => {
    const cut = gridLines(s, 2, 1, [['cut', 1, 0, 1, 1]]);
    return Array.from({ length: pages / 4 }, (_, i) => ({ front: { slots: gridSlots(s, [[4 * i + 1, 4 * i + 3]]), lines: cut }, back: { slots: gridSlots(s, [[4 * i + 4, 4 * i + 2]]), lines: cut } }));
  },
  steps: (pages) => [{ text: bothSides(`the ${pages / 4} sheets`), art: lines(2, 1, [], false, [0, 0]) }, { text: 'Cut each sheet down the middle.', art: lines(2, 1, [['cut', 1, 0, 1, 1]], false, [0, 0]) }, ...bind('pages')],
};

export const books = [flat, japanese, leaves, smallLeaves];
