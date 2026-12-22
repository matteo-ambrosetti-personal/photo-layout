import { gridLines, gridSlots } from '../../src/studio/book';
import { actualSize, fixed, grid, lines } from '../../src/studio/designs';
import type { Design } from '../../src/studio/types';

/** Strips of pages printed on one side and folded back and forth, joined end to end to make them longer. */

const strips = (pages: number, rows: number) => Array.from({ length: rows }, (_, r) => Array.from({ length: pages }, (_x, c) => r * pages + c + 1));
const print = (n: number) => `Print ${n === 1 ? 'the sheet' : `the ${n} sheets`} on one side, ${actualSize}.`;

const accordion: Design = {
  id: 'accordion',
  group: 'Fold-outs',
  name: 'Accordion',
  summary: 'A long strip of small pages, as many as you need',
  needs: 'Scissors, tape',
  pages: { min: 8, max: 48, step: 8, start: 8 },
  posterBack: false,
  twoSided: false,
  orientation: 'landscape',
  pageSize: (s) => grid(s, 4, 2),
  sheets: (s, pages) => {
    const marks = gridLines(s, 4, 2, [
      ['cut', 0, 1, 4, 1],
      ['fold', 1, 0, 1, 2],
      ['fold', 2, 0, 2, 2],
      ['fold', 3, 0, 3, 2],
    ]);
    return Array.from({ length: pages / 8 }, (_, i) => ({ front: { slots: gridSlots(s, strips(4, 2).map((r) => r.map((p) => p + 8 * i))), lines: marks }, back: null }));
  },
  steps: (pages) => [
    { text: print(pages / 8), art: lines(4, 2, [], false, [0, 0]) },
    { text: 'Cut each sheet across the middle into two strips.', art: lines(4, 2, [['cut', 0, 1, 4, 1]]) },
    { text: 'Lay the strips end to end in page order and tape them together on the back.', art: { kind: 'join' } },
    { text: 'Fold pages 2 and 3 face to face, then back and forth to the end.', art: { kind: 'zigzag' } },
    { text: 'Press it flat. Card glued to the first and last page makes a hard cover.', art: { kind: 'book' } },
  ],
};

const concertina: Design = {
  id: 'concertina-4',
  group: 'Fold-outs',
  name: 'Tall leaflet',
  summary: '4 tall, narrow pages, three folds, no cuts',
  needs: 'Nothing',
  pages: fixed(4),
  posterBack: true,
  twoSided: false,
  orientation: 'landscape',
  pageSize: (s) => grid(s, 4, 1),
  sheets: (s) => [
    {
      front: {
        slots: gridSlots(s, strips(4, 1)),
        lines: gridLines(s, 4, 1, [
          ['fold', 1, 0, 1, 1],
          ['fold', 2, 0, 2, 1],
          ['fold', 3, 0, 3, 1],
        ]),
      },
      back: null,
    },
  ],
  steps: () => [
    { text: `${print(1)} If the file has a second page, print it on the back.`, art: lines(4, 2, [], false, [0, 0]) },
    { text: 'Fold pages 2 and 3 face to face.', art: lines(4, 1, [['fold', 2, 0, 2, 1]]) },
    { text: 'Fold pages 1 and 4 outwards, so the front ends up on top.', art: { kind: 'zigzag' } },
    { text: 'Press it flat, or stand it up open.', art: { kind: 'book' } },
  ],
};

/** Large pages, two to a sheet, taped into one long picture strip. */
const panorama: Design = {
  id: 'accordion-large',
  group: 'Fold-outs',
  name: 'Large accordion',
  summary: 'Half-sheet pages in one long strip',
  needs: 'Tape',
  pages: { min: 4, max: 24, step: 2, start: 8 },
  posterBack: false,
  twoSided: false,
  orientation: 'landscape',
  pageSize: (s) => grid(s, 2, 1),
  sheets: (s, pages) => Array.from({ length: pages / 2 }, (_, i) => ({ front: { slots: gridSlots(s, [[2 * i + 1, 2 * i + 2]]), lines: gridLines(s, 2, 1, [['fold', 1, 0, 1, 1]]) }, back: null })),
  steps: (pages) => [
    { text: print(pages / 2), art: lines(2, 1, [], false, [0, 0]) },
    { text: 'Lay the sheets end to end in page order and tape them together on the back.', art: { kind: 'join' } },
    { text: 'Fold pages 2 and 3 face to face, then back and forth to the end.', art: { kind: 'zigzag' } },
    { text: 'Press it flat. Card glued to the first and last page makes a hard cover.', art: { kind: 'book' } },
  ],
};

export const foldouts = [concertina, accordion, panorama];
