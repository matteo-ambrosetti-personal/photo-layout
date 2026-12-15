import type { CustomLayout, Rect } from './types';

/**
 * Grid templates work like CSS grid: column/row tracks with fr weights and
 * cells spanning tracks. Margin and gap are applied in millimetres, so the
 * same template looks right on a square page, a landscape page or a spread.
 */
export interface GridTemplate {
  kind: 'grid';
  id: string;
  name: string;
  scope: 'page' | 'spread';
  cols: number[];
  rows: number[];
  /** [col, row, colSpan, rowSpan] */
  cells: [number, number, number?, number?][];
  /** Multiplier of the album margin (0 = full bleed). */
  marginScale?: number;
  /** Multiplier of the album gap (0 = photos touch). */
  gapScale?: number;
}

export interface FreeTemplate {
  kind: 'free';
  id: string;
  name: string;
  scope: 'page' | 'spread';
  rects: Rect[];
}

export type Template = GridTemplate | FreeTemplate;

const g = (
  id: string,
  name: string,
  cols: number[],
  rows: number[],
  cells: GridTemplate['cells'],
  opts: Partial<Pick<GridTemplate, 'marginScale' | 'gapScale' | 'scope'>> = {},
): GridTemplate => ({ kind: 'grid', id, name, cols, rows, cells, scope: opts.scope ?? 'page', marginScale: opts.marginScale, gapScale: opts.gapScale });

export const BUILTIN_TEMPLATES: Template[] = [
  g('p0-blank', 'Blank / text only', [1], [1], []),
  // 1 photo
  g('p1-bleed', 'Full bleed', [1], [1], [[0, 0]], { marginScale: 0 }),
  g('p1-margin', 'Single with margin', [1], [1], [[0, 0]]),
  g('p1-framed', 'Single, generous margin', [1], [1], [[0, 0]], { marginScale: 2.5 }),
  g('p1-centre', 'Single, narrow centre', [1, 2.2, 1], [1], [[1, 0]]),
  g('p1-caption', 'Single with caption space', [1], [5, 1], [[0, 0]]),
  // 2 photos
  g('p2-cols', 'Two side by side', [1, 1], [1], [[0, 0], [1, 0]]),
  g('p2-rows', 'Two stacked', [1], [1, 1], [[0, 0], [0, 1]]),
  g('p2-big-left', 'Large + small', [2, 1], [1], [[0, 0], [1, 0]]),
  g('p2-mosaic', 'Two, edge to edge', [1, 1], [1], [[0, 0], [1, 0]], { marginScale: 0, gapScale: 0 }),
  g('p2-offset', 'Two, offset', [3, 2], [2, 3], [[0, 0], [1, 1]]),
  // 3 photos
  g('p3-cols', 'Three columns', [1, 1, 1], [1], [[0, 0], [1, 0], [2, 0]]),
  g('p3-rows', 'Three rows', [1], [1, 1, 1], [[0, 0], [0, 1], [0, 2]]),
  g('p3-big-left', 'Large left + two', [2, 1], [1, 1], [[0, 0, 1, 2], [1, 0], [1, 1]]),
  g('p3-big-right', 'Two + large right', [1, 2], [1, 1], [[0, 0], [0, 1], [1, 0, 1, 2]]),
  g('p3-big-top', 'Large top + two', [1, 1], [3, 2], [[0, 0, 2, 1], [0, 1], [1, 1]]),
  g('p3-big-bottom', 'Two + large bottom', [1, 1], [2, 3], [[0, 0], [1, 0], [0, 1, 2, 1]]),
  // 4 photos
  g('p4-grid', 'Grid of four', [1, 1], [1, 1], [[0, 0], [1, 0], [0, 1], [1, 1]]),
  g('p4-big-strip', 'Large + strip of three', [1, 1, 1], [3, 1], [[0, 0, 3, 1], [0, 1], [1, 1], [2, 1]]),
  g('p4-big-side', 'Large + column of three', [2, 1], [1, 1, 1], [[0, 0, 1, 3], [1, 0], [1, 1], [1, 2]]),
  g('p4-cols', 'Four columns', [1, 1, 1, 1], [1], [[0, 0], [1, 0], [2, 0], [3, 0]]),
  g('p4-mosaic', 'Four, edge to edge', [1, 1], [1, 1], [[0, 0], [1, 0], [0, 1], [1, 1]], { marginScale: 0, gapScale: 0 }),
  // 5 photos
  g('p5-2-3', 'Two over three', [1, 1, 1, 1, 1, 1], [1, 1], [[0, 0, 3, 1], [3, 0, 3, 1], [0, 1, 2, 1], [2, 1, 2, 1], [4, 1, 2, 1]]),
  g('p5-centre', 'Large centre + four', [1, 2, 1], [1, 1], [[1, 0, 1, 2], [0, 0], [0, 1], [2, 0], [2, 1]]),
  g('p5-big-top', 'Large top + four', [1, 1, 1, 1], [2.2, 1], [[0, 0, 4, 1], [0, 1], [1, 1], [2, 1], [3, 1]]),
  // 6 photos
  g('p6-3x2', 'Six, 3 × 2', [1, 1, 1], [1, 1], [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]]),
  g('p6-2x3', 'Six, 2 × 3', [1, 1], [1, 1, 1], [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]]),
  g('p6-big', 'Large + five', [1, 1, 1], [1, 1, 1], [[0, 0, 2, 2], [2, 0], [2, 1], [0, 2], [1, 2], [2, 2]]),
  // 7 to 16 photos
  g('p7-mix', 'Seven, 2 / 3 / 2', [1, 1, 1, 1, 1, 1], [1, 1, 1], [[0, 0, 3, 1], [3, 0, 3, 1], [0, 1, 2, 1], [2, 1, 2, 1], [4, 1, 2, 1], [0, 2, 3, 1], [3, 2, 3, 1]]),
  g('p8-4x2', 'Eight, 4 × 2', [1, 1, 1, 1], [1, 1], [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1], [3, 1]]),
  g('p9-3x3', 'Nine, 3 × 3', [1, 1, 1], [1, 1, 1], gridCells(3, 3)),
  g('p12-4x3', 'Twelve, 4 × 3', [1, 1, 1, 1], [1, 1, 1], gridCells(4, 3)),
  g('p16-4x4', 'Contact sheet, 4 × 4', [1, 1, 1, 1], [1, 1, 1, 1], gridCells(4, 4)),
  // Spread templates (one layout across both pages of a layflat spread)
  g('s1-bleed', 'Panorama, full bleed', [1], [1], [[0, 0]], { marginScale: 0, scope: 'spread' }),
  g('s1-margin', 'Panorama with margin', [1], [1], [[0, 0]], { scope: 'spread' }),
  g('s1-band', 'Panorama band', [1], [1, 3, 1], [[0, 1]], { marginScale: 0, scope: 'spread' }),
  g('s5-pano-strip', 'Panorama + strip of four', [1, 1, 1, 1], [2.2, 1], [[0, 0, 4, 1], [0, 1], [1, 1], [2, 1], [3, 1]], { scope: 'spread' }),
  g('s3-big-left', 'Large across + two right', [3, 1], [1, 1], [[0, 0, 1, 2], [1, 0], [1, 1]], { scope: 'spread' }),
];

function gridCells(cols: number, rows: number): GridTemplate['cells'] {
  const cells: GridTemplate['cells'] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push([c, r]);
  return cells;
}

export function templateCount(t: Template): number {
  return t.kind === 'grid' ? t.cells.length : t.rects.length;
}

export function customToTemplate(c: CustomLayout): FreeTemplate {
  return { kind: 'free', id: `custom:${c.id}`, name: c.name, scope: c.scope, rects: c.rects };
}

export interface Margins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export function uniformMargins(m: number): Margins {
  return { top: m, right: m, bottom: m, left: m };
}

/**
 * Computes frame rectangles (normalised to the region) for a template in a
 * region of the given size in millimetres. `binding` is extra space added on
 * the spine side; full-bleed templates ignore all margins.
 */
export function templateRects(t: Template, regionWmm: number, regionHmm: number, margins: number | Margins, gapMm: number, binding: Partial<Margins> = {}): Rect[] {
  if (t.kind === 'free') return t.rects.map((r) => ({ ...r }));
  const base = typeof margins === 'number' ? uniformMargins(margins) : margins;
  const k = t.marginScale ?? 1;
  const bleed = k === 0;
  const m: Margins = {
    top: base.top * k + (bleed ? 0 : binding.top ?? 0),
    right: base.right * k + (bleed ? 0 : binding.right ?? 0),
    bottom: base.bottom * k + (bleed ? 0 : binding.bottom ?? 0),
    left: base.left * k + (bleed ? 0 : binding.left ?? 0),
  };
  const gap = gapMm * (t.gapScale ?? 1);
  const cw = Math.max(1, regionWmm - m.left - m.right);
  const ch = Math.max(1, regionHmm - m.top - m.bottom);
  const colSizes = trackSizes(t.cols, cw, gap);
  const rowSizes = trackSizes(t.rows, ch, gap);
  const colStart = starts(colSizes, gap, m.left);
  const rowStart = starts(rowSizes, gap, m.top);
  return t.cells.map(([c, r, cs = 1, rs = 1]) => {
    const x = colStart[c];
    const y = rowStart[r];
    const w = colStart[c + cs - 1] + colSizes[c + cs - 1] - x;
    const h = rowStart[r + rs - 1] + rowSizes[r + rs - 1] - y;
    return { x: x / regionWmm, y: y / regionHmm, w: w / regionWmm, h: h / regionHmm };
  });
}

function trackSizes(fr: number[], total: number, gap: number): number[] {
  const avail = Math.max(0, total - gap * (fr.length - 1));
  const sum = fr.reduce((a, b) => a + b, 0);
  return fr.map((f) => (f / sum) * avail);
}

function starts(sizes: number[], gap: number, offset: number): number[] {
  const out: number[] = [];
  let pos = offset;
  for (const s of sizes) {
    out.push(pos);
    pos += s + gap;
  }
  return out;
}

export function findTemplate(id: string | null, customs: CustomLayout[] = []): Template | undefined {
  if (!id) return undefined;
  if (id.startsWith('custom:')) {
    const c = customs.find((x) => `custom:${x.id}` === id);
    return c ? customToTemplate(c) : undefined;
  }
  return BUILTIN_TEMPLATES.find((t) => t.id === id);
}
