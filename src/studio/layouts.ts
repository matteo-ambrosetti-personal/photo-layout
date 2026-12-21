import { BUILTIN_TEMPLATES, templateCount, templateRects, type GridTemplate } from '../model/templates';
import type { Box } from '../model/geometry';

export const SINGLE = 'p1-margin';

const g = (id: string, name: string, cols: number[], rows: number[], cells: GridTemplate['cells']): GridTemplate => ({ kind: 'grid', id, name, cols, rows, cells, scope: 'page' });

/** Layouts that leave a place for words. */
const WITH_WORDS = [
  g('b1-left', 'Photo left, words right', [1, 1], [1], [[0, 0]]),
  g('b1-right', 'Words left, photo right', [1, 1], [1], [[1, 0]]),
  g('b1-top', 'Photo above, words below', [1], [1, 1], [[0, 0]]),
  g('b1-corner', 'Photo in a corner, words around', [3, 2], [3, 2], [[0, 0]]),
  g('b2-offset', 'Two, offset the other way', [2, 3], [3, 2], [[1, 0], [0, 1]]),
  g('b2-column', 'Two stacked, words beside', [1, 1], [1, 1], [[0, 0], [0, 1]]),
  g('b3-steps', 'Three, left and right', [1, 1], [1, 1, 1], [[0, 0], [1, 1], [0, 2]]),
  g('b3-corner', 'Three and a place for words', [1, 1], [1, 1], [[0, 0], [1, 0], [0, 1]]),
];

/** Album Studio's page layouts, without those that only change its margins: here the border and gap do that. */
const ALBUM = BUILTIN_TEMPLATES.filter((t): t is GridTemplate => t.kind === 'grid' && t.scope === 'page' && t.marginScale !== 0 && templateCount(t) > 0 && templateCount(t) <= 9 && !['p1-framed', 'p1-caption'].includes(t.id));

export const LAYOUTS = [...ALBUM, ...WITH_WORDS].sort((a, b) => templateCount(a) - templateCount(b));

export const COUNTS = [...new Set(LAYOUTS.map(templateCount))].sort((a, b) => a - b);

export const layoutOf = (id: string): GridTemplate => LAYOUTS.find((t) => t.id === id) ?? LAYOUTS.find((t) => t.id === SINGLE)!;
export const placesIn = (id: string): number => templateCount(layoutOf(id));

const boxes = (t: GridTemplate, area: Box, gap: number): Box[] => templateRects(t, area.w, area.h, 0, gap).map((r) => ({ x: area.x + r.x * area.w, y: area.y + r.y * area.h, w: r.w * area.w, h: r.h * area.h }));

/** The frames of a layout inside an area, in the area's units. */
export const framesIn = (id: string, area: Box, gap: number): Box[] => boxes(layoutOf(id), area, gap);

/** The empty cells of a layout, joined into as few rectangles as possible, in reading order. Slivers are left out. */
function emptyCells(t: GridTemplate): GridTemplate['cells'] {
  const taken = t.rows.map(() => t.cols.map(() => false));
  const mark = ([c, r, cs = 1, rs = 1]: GridTemplate['cells'][0]) => {
    for (let y = r; y < r + rs; y++) for (let x = c; x < c + cs; x++) taken[y][x] = true;
  };
  t.cells.forEach(mark);
  const share = (list: number[], from: number, n: number) => list.slice(from, from + n).reduce((a, b) => a + b, 0) / list.reduce((a, b) => a + b, 0);
  const out: GridTemplate['cells'] = [];
  t.rows.forEach((_, r) =>
    t.cols.forEach((_c, c) => {
      if (taken[r][c]) return;
      let cs = 1;
      while (c + cs < t.cols.length && !taken[r][c + cs]) cs++;
      let rs = 1;
      while (r + rs < t.rows.length && taken[r + rs].slice(c, c + cs).every((x) => !x)) rs++;
      const cell: [number, number, number, number] = [c, r, cs, rs];
      mark(cell);
      if (share(t.cols, c, cs) >= 0.25 && share(t.rows, r, rs) >= 0.25) out.push(cell);
    }),
  );
  return out;
}

/** The places a layout leaves empty, where words can go. */
export const gapsIn = (id: string, area: Box, gap: number): Box[] => {
  const t = layoutOf(id);
  return boxes({ ...t, cells: emptyCells(t) }, area, gap);
};
export const hasGaps = (id: string): boolean => emptyCells(layoutOf(id)).length > 0;
