import { gridLines, gridSlots } from '../../src/studio/book';
import { actualSize, bothSides, fixed, grid, lines, nested, strip } from '../../src/studio/designs';
import { alongStrip, foldAll, type FoldStep } from '../../src/studio/folding';
import type { Design } from '../../src/studio/types';

/**
 * One sheet, folded into a book. A negative page number is printed upside down. Backs are written as seen after
 * turning the sheet over left to right (on the printer: flip on the short edge for a landscape sheet).
 */

const oneSide = (noun: string): string => `Print ${noun} on one side, ${actualSize}. If the file has a second page, print it on the back.`;

/** Every one ends the same way. */
const letGo: FoldStep = { text: 'Let it go. The folds spring back a little: a night under heavy books keeps it shut.', moves: [{ kind: 'rest' }] };

const mini: Design = {
  id: 'mini-8',
  group: 'Zines',
  name: 'Mini zine',
  summary: '8 small pages from one sheet, one cut',
  needs: 'Scissors',
  pages: fixed(8),
  posterBack: true,
  twoSided: false,
  orientation: 'landscape',
  pageSize: (s) => grid(s, 4, 2),
  sheets: (s) => [
    {
      front: {
        slots: gridSlots(s, [
          [-5, -4, -3, -2],
          [6, 7, 8, 1],
        ]),
        lines: gridLines(s, 4, 2, [
          ['cut', 1, 1, 3, 1],
          ['fold', 0, 1, 1, 1],
          ['fold', 3, 1, 4, 1],
          ['fold', 1, 0, 1, 2],
          ['fold', 2, 0, 2, 2],
          ['fold', 3, 0, 3, 2],
        ]),
      },
      back: null,
    },
  ],
  // The cover fold wraps the six layers between; 3-4 and 7-8 are joined at the open side.
  folds: () => ({ trimmed: false, pages: [[6, null], [0, null], [0, 0], [0, 0], [0, null], [0, null], [0, 0], [6, 0]].map(([spine, open]) => ({ spine: spine!, open })) }),
  steps: () => [
    { text: oneSide('the sheet'), art: lines(4, 2, [], false, [3, 1]) },
    { text: 'Fold it in half three times: long way, short way, short way again. Press each fold hard, then open it flat.', art: lines(4, 2, [['fold', 0, 1, 4, 1], ['fold', 1, 0, 1, 2], ['fold', 2, 0, 2, 2], ['fold', 3, 0, 3, 2]]) },
    { text: 'Cut along the line in the middle, across the two centre panels only.', art: lines(4, 2, [['crease', 0, 1, 4, 1], ['crease', 1, 0, 1, 2], ['crease', 2, 0, 2, 2], ['crease', 3, 0, 3, 2], ['cut', 1, 1, 3, 1]]) },
    { text: 'Fold it the long way with the pictures outside. Hold both ends and push them together until the cut opens into a cross.', art: { kind: 'plus' } },
    { text: 'Wrap the pages round so the cover is in front, and press the zine flat.', art: { kind: 'book' } },
  ],
  folding: () => ({
    cols: 4,
    rows: 2,
    steps: [
      { text: 'Cut along the line in the middle, across the two centre panels only.', moves: [{ kind: 'cut' }] },
      { text: 'Fold it the long way, pictures outside.', moves: [foldAll('y', 1, [0])] },
      { text: 'Hold both ends and push them together, until the cut opens into a cross.', moves: [{ kind: 'push' }] },
      { text: 'Turn the pages round in order, so the back page goes last and the cover ends in front. Press it flat.', moves: [{ kind: 'wrap' }] },
      letGo,
    ],
  }),
};

const french: Design = {
  id: 'french-4',
  group: 'Zines',
  name: 'Folded card',
  summary: '4 larger pages, two folds, no cuts',
  needs: 'Nothing',
  pages: fixed(4),
  posterBack: true,
  twoSided: false,
  orientation: 'portrait',
  pageSize: (s) => grid(s, 2, 2),
  sheets: (s) => [
    {
      front: {
        slots: gridSlots(s, [
          [-3, -2],
          [4, 1],
        ]),
        lines: gridLines(s, 2, 2, [
          ['fold', 0, 1, 2, 1],
          ['fold', 1, 0, 1, 2],
        ]),
      },
      back: null,
    },
  ],
  // Folded in half first, so it is two layers inside each other, like a sheet in a sheet.
  folds: () => ({ trimmed: false, pages: [2, 0, 0, 2].map((spine) => ({ spine, open: null })) }),
  steps: () => [
    { text: oneSide('the sheet'), art: lines(2, 2, [], true, [1, 1]) },
    { text: 'Fold the top half behind the bottom half, pictures outside.', art: lines(2, 2, [['fold', 0, 1, 2, 1]], true, [1, 1]) },
    { text: 'Fold the left half behind the right, so the cover stays in front.', art: lines(2, 1, [['fold', 1, 0, 1, 1]], false, [1, 0]) },
    { text: 'Press the folds flat. Open it out fully to see the poster, if you made one.', art: { kind: 'book' } },
  ],
  folding: () => ({
    cols: 2,
    rows: 2,
    steps: [
      { text: 'Fold the top half behind the bottom half, pictures outside.', moves: [foldAll('y', 1, [0])] },
      { text: 'Fold the left half behind the right, so the cover stays in front.', moves: [foldAll('x', 1, [0])] },
      letGo,
    ],
  }),
};

/**
 * One winding strip folded back and forth. The 16 inner pages are printed on the front, so every
 * opening is two pages side by side; the row ends fall between pages that are back to back, where
 * the turn does not show. The covers are on the back of the first and last panels.
 */
const SNAKE = [0, 1, 2, 3].flatMap((r) => (r % 2 ? [3, 2, 1, 0] : [0, 1, 2, 3]).map((c): [number, number] => [r, c]));
const snake: Design = {
  id: 'snake-18',
  group: 'Zines',
  name: 'Snake book',
  summary: '18 tiny wide pages, three cuts, folds like an accordion',
  needs: 'Scissors, a little glue',
  pages: fixed(18),
  posterBack: false,
  twoSided: true,
  orientation: 'landscape',
  pageSize: (s) => grid(s, 4, 4),
  sheets: (s) => [
    {
      front: {
        slots: gridSlots(s, [
          [2, 3, 4, 5],
          [-9, -8, -7, -6],
          [10, 11, 12, 13],
          [-17, -16, -15, -14],
        ]),
        lines: gridLines(s, 4, 4, [
          ['cut', 0, 1, 3, 1],
          ['cut', 1, 2, 4, 2],
          ['cut', 0, 3, 3, 3],
          ['fold', 3, 1, 4, 1],
          ['fold', 0, 2, 1, 2],
          ['fold', 3, 3, 4, 3],
          ['fold', 1, 0, 1, 4],
          ['fold', 2, 0, 2, 4],
          ['fold', 3, 0, 3, 4],
        ]),
      },
      back: {
        slots: gridSlots(s, [
          [0, 0, 0, 1],
          [0, 0, 0, 0],
          [0, 0, 0, 0],
          [0, 0, 0, -18],
        ]).filter((x) => x.page !== 0),
        lines: [],
      },
    },
  ],
  steps: () => {
    const cuts: Parameters<typeof lines>[2] = [['cut', 0, 1, 3, 1], ['cut', 1, 2, 4, 2], ['cut', 0, 3, 3, 3]];
    return [
      { text: bothSides('the sheet'), art: lines(4, 4, []) },
      { text: 'Fold it into 16 equal panels, press the folds hard, and open it flat.', art: lines(4, 4, [1, 2, 3].flatMap((k): Parameters<typeof lines>[2] => [['fold', 0, k, 4, k], ['fold', k, 0, k, 4]])) },
      { text: 'Cut along the three lines. Each one stops one panel before the edge, so the paper becomes one long winding strip.', art: lines(4, 4, cuts) },
      { text: 'Start at pages 2 and 3 and fold them face to face. Then fold back and forth along the strip, following the page numbers.', art: { kind: 'zigzag' } },
      { text: 'Put a little glue between the blank backs so each pair becomes one leaf. Press the book flat.', art: { kind: 'book' } },
    ];
  },
  folds: () => strip(18, true),
  folding: () => {
    const path = SNAKE;
    return {
      glued: true,
      cols: 4,
      rows: 4,
      steps: [
        { text: 'Cut along the three lines. Each one stops one panel before the edge, so the paper becomes one long winding strip.', moves: [{ kind: 'cut' }] },
        { text: 'Fold pages 2 and 3 face to face, then go on back and forth to the end of the row.', moves: alongStrip(path, 2, 0, 3) },
        { text: 'Fold the stack down behind the next row, and go on along it.', moves: alongStrip(path, 2, 3, 7) },
        { text: 'Down again, and back along the third row.', moves: alongStrip(path, 2, 7, 11) },
        { text: 'Down once more, and along the last row. Glue the blank backs together, two by two.', moves: alongStrip(path, 2, 11, 15) },
        letGo,
      ],
    };
  },
};

const minibook: Design = {
  id: 'minibook-16',
  group: 'Zines',
  name: 'Minibook',
  summary: '16 small pages from one sheet, stapled',
  needs: 'Stapler, scissors',
  pages: fixed(16),
  posterBack: false,
  twoSided: true,
  orientation: 'landscape',
  pageSize: (s) => grid(s, 4, 2),
  sheets: (s) => {
    const folds = gridLines(s, 4, 2, [
      ['fold', 0, 1, 4, 1],
      ['fold', 1, 0, 1, 2],
      ['fold', 2, 0, 2, 2],
      ['fold', 3, 0, 3, 2],
    ]);
    return [
      {
        front: {
          slots: gridSlots(s, [
            [-13, -4, -5, -12],
            [16, 1, 8, 9],
          ]),
          lines: folds,
        },
        back: {
          slots: gridSlots(s, [
            [-11, -6, -3, -14],
            [10, 7, 2, 15],
          ]),
          lines: folds,
        },
      },
    ];
  },
  folds: () => nested(4, true),
  steps: () => [
    { text: bothSides('the sheet'), art: lines(4, 2, [], false, [1, 1]) },
    { text: 'Hold it with the cover facing you and fold the top half behind the bottom half.', art: lines(4, 2, [['fold', 0, 1, 4, 1]], false, [1, 1]) },
    { text: 'Fold the right half behind the left half. The cover and the back page now face you.', art: lines(4, 1, [['fold', 2, 0, 2, 1]], false, [1, 0]) },
    { text: 'Put two staples on the line between the back page and the cover, then fold along them.', art: { kind: 'staple' } },
    { text: 'Trim a thin strip off the top and the open side, so the pages come apart.', art: { kind: 'book' } },
  ],
  folding: () => ({
    cols: 4,
    rows: 2,
    steps: [
      { text: 'Fold the top half behind the bottom half, the cover facing you.', moves: [foldAll('y', 1, [0])] },
      { text: 'Fold the right half behind the left half.', moves: [foldAll('x', 2, [2, 3])] },
      { text: 'Put two staples on the line between the back page and the cover.', moves: [{ kind: 'staple' }] },
      { text: 'Fold along the staples, the back page going behind.', moves: [foldAll('x', 1, [0, 3])] },
      { text: 'Trim a thin strip off the top and the open side, so the pages come apart.', moves: [{ kind: 'trim', top: true, open: true }] },
      letGo,
    ],
  }),
};

/** A strip of six pages, cut almost apart and folded back and forth. */
const zigzag6: Design = {
  id: 'zigzag-6',
  group: 'Zines',
  name: 'Six-page zigzag',
  summary: '6 nearly square pages from one sheet, one cut',
  needs: 'Scissors',
  pages: fixed(6),
  posterBack: true,
  twoSided: false,
  orientation: 'landscape',
  pageSize: (s) => grid(s, 3, 2),
  sheets: (s) => [
    {
      front: {
        slots: gridSlots(s, [
          [1, 2, 3],
          [-6, -5, -4],
        ]),
        lines: gridLines(s, 3, 2, [
          ['cut', 0, 1, 2, 1],
          ['fold', 2, 1, 3, 1],
          ['fold', 1, 0, 1, 2],
          ['fold', 2, 0, 2, 2],
        ]),
      },
      back: null,
    },
  ],
  steps: () => [
    { text: oneSide('the sheet'), art: lines(3, 2, [], false, [0, 0]) },
    { text: 'Cut along the middle line. Stop one panel before the edge, so the paper becomes one long strip.', art: lines(3, 2, [['cut', 0, 1, 2, 1], ['crease', 1, 0, 1, 2], ['crease', 2, 0, 2, 2]]) },
    { text: 'Fold pages 2 and 3 face to face, then fold back and forth along the strip, following the page numbers.', art: { kind: 'zigzag' } },
    { text: 'Press it flat, with the front on top. It stands up like a screen too.', art: { kind: 'book' } },
  ],
  folds: () => strip(6, false),
  folding: () => {
    const path: [number, number][] = [[0, 0], [0, 1], [0, 2], [1, 2], [1, 1], [1, 0]];
    return {
      cols: 3,
      rows: 2,
      steps: [
        { text: 'Cut along the middle line. Stop one panel before the edge, so the paper becomes one long strip.', moves: [{ kind: 'cut' }] },
        { text: 'Fold the front behind page 2, then pages 2 and 3 face to face.', moves: alongStrip(path, 1, 0, 2) },
        { text: 'Fold the stack down behind page 4.', moves: alongStrip(path, 1, 2, 3) },
        { text: 'Pages 4 and 5 face to face, then behind the back page.', moves: alongStrip(path, 1, 3, 5) },
        letGo,
      ],
    };
  },
};

/** The snake book with fewer, larger pages. */
const zigzag10: Design = {
  id: 'zigzag-10',
  group: 'Zines',
  name: 'Ten-page zigzag',
  summary: '10 small pages from one sheet, one cut',
  needs: 'Scissors, a little glue',
  pages: fixed(10),
  posterBack: false,
  twoSided: true,
  orientation: 'landscape',
  pageSize: (s) => grid(s, 4, 2),
  sheets: (s) => [
    {
      front: {
        slots: gridSlots(s, [
          [2, 3, 4, 5],
          [-9, -8, -7, -6],
        ]),
        lines: gridLines(s, 4, 2, [
          ['cut', 0, 1, 3, 1],
          ['fold', 3, 1, 4, 1],
          ['fold', 1, 0, 1, 2],
          ['fold', 2, 0, 2, 2],
          ['fold', 3, 0, 3, 2],
        ]),
      },
      back: {
        slots: gridSlots(s, [
          [0, 0, 0, 1],
          [0, 0, 0, -10],
        ]).filter((x) => x.page !== 0),
        lines: [],
      },
    },
  ],
  steps: () => [
    { text: bothSides('the sheet'), art: lines(4, 2, []) },
    { text: 'Cut along the middle line. Stop one panel before the edge, so the paper becomes one long strip.', art: lines(4, 2, [['cut', 0, 1, 3, 1], ['crease', 1, 0, 1, 2], ['crease', 2, 0, 2, 2], ['crease', 3, 0, 3, 2]]) },
    { text: 'Start at pages 2 and 3 and fold them face to face. Then fold back and forth along the strip.', art: { kind: 'zigzag' } },
    { text: 'Put a little glue between the blank backs so each pair becomes one leaf. Press the book flat.', art: { kind: 'book' } },
  ],
  folds: () => strip(10, true),
  folding: () => {
    const path: [number, number][] = [[0, 0], [0, 1], [0, 2], [0, 3], [1, 3], [1, 2], [1, 1], [1, 0]];
    return {
      glued: true,
      cols: 4,
      rows: 2,
      steps: [
        { text: 'Cut along the middle line. Stop one panel before the edge, so the paper becomes one long strip.', moves: [{ kind: 'cut' }] },
        { text: 'Fold pages 2 and 3 face to face, then go on back and forth to the end of the row.', moves: alongStrip(path, 2, 0, 3) },
        { text: 'Fold the stack down behind the other row, and go on along it. Glue the blank backs together, two by two.', moves: alongStrip(path, 2, 3, 7) },
        letGo,
      ],
    };
  },
};

/** A quarto: the sheet folded twice, then opened along its folded edge. */
const quarto: Design = {
  id: 'quarto-8',
  group: 'Zines',
  name: 'Quarto',
  summary: '8 quarter-sheet pages, two folds, stapled',
  needs: 'Stapler, scissors',
  pages: fixed(8),
  posterBack: false,
  twoSided: true,
  orientation: 'portrait',
  pageSize: (s) => grid(s, 2, 2),
  sheets: (s) => {
    const folds = gridLines(s, 2, 2, [
      ['fold', 0, 1, 2, 1],
      ['fold', 1, 0, 1, 2],
    ]);
    return [
      {
        front: {
          slots: gridSlots(s, [
            [-5, -4],
            [8, 1],
          ]),
          lines: folds,
        },
        back: {
          slots: gridSlots(s, [
            [-3, -6],
            [2, 7],
          ]),
          lines: folds,
        },
      },
    ];
  },
  folds: () => nested(2, true),
  steps: () => [
    { text: bothSides('the sheet', 'portrait'), art: lines(2, 2, [], true, [1, 1]) },
    { text: 'Hold it with the cover facing you and fold the top half behind the bottom half.', art: lines(2, 2, [['fold', 0, 1, 2, 1]], true, [1, 1]) },
    { text: 'Put two staples on the line between the back page and the cover, then fold along them.', art: { kind: 'staple' } },
    { text: 'Trim a thin strip off the top, so the pages come apart.', art: { kind: 'book' } },
  ],
  folding: () => ({
    cols: 2,
    rows: 2,
    steps: [
      { text: 'Fold the top half behind the bottom half, the cover facing you.', moves: [foldAll('y', 1, [0])] },
      { text: 'Put two staples on the line between the back page and the cover.', moves: [{ kind: 'staple' }] },
      { text: 'Fold along the staples, the back page going behind.', moves: [foldAll('x', 1, [0])] },
      { text: 'Trim a thin strip off the top, so the pages come apart.', moves: [{ kind: 'trim', top: true }] },
      letGo,
    ],
  }),
};

export const zines = [mini, french, zigzag6, quarto, zigzag10, minibook, snake];
