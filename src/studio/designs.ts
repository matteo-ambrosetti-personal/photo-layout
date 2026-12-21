import type { Design, Folds, Size, StepArt } from './types';

/** Helpers for writing a book kind's designs. */

export const fixed = (n: number) => ({ min: n, max: n, step: n, start: n });
export const grid = (sheet: Size, cols: number, rows: number): Size => ({ w: sheet.w / cols, h: sheet.h / rows });
export const lines = (cols: number, rows: number, list: [('fold' | 'crease' | 'cut'), number, number, number, number][], portrait = false, mark?: [number, number]): StepArt => ({
  kind: 'grid',
  cols,
  rows,
  portrait,
  mark,
  lines: list.map(([kind, x1, y1, x2, y2]) => ({ kind, from: [x1, y1], to: [x2, y2] })),
});

export const actualSize = 'at actual size (100%), not "fit to page"';
/** Backs are turned over left to right, which is the short edge of a landscape sheet and the long edge of a portrait one. */
export const bothSides = (n: string, orientation: Design['orientation'] = 'landscape') => `Print ${n} on both sides, ${actualSize}. Choose "flip on ${orientation === 'landscape' ? 'short' : 'long'} edge".`;

/** Sheets folded in half inside each other. The fold of the outermost wraps two layers of each of the others. */
export const nested = (sheets: number, trimmed: boolean): Folds => {
  const spine = (page: number) => {
    const depth = Math.floor((Math.min(page, sheets * 4 + 1 - page) - 1) / 2);
    return 2 * (sheets - 1 - depth);
  };
  return { trimmed, pages: Array.from({ length: sheets * 4 }, (_, i) => ({ spine: spine(i + 1), open: null })) };
};

