import type { Production } from '../model/types';
import { technique, type Technique } from '../model/techniques';
import { creepPerSheetMm, maxSaddleSheets, recommendedSheetsPerFold, sidesConflict } from '../model/production';

/**
 * Imposition: where each book page goes on the printed sheets for a given
 * technique, so the sheets can be printed, folded, cut and bound.
 *
 * Coordinates are millimetres, origin at the top-left of the sheet (or form),
 * y downwards. Back sides are described as seen after turning the sheet over
 * left to right, like turning a page.
 */

export type Edge = 'top' | 'right' | 'bottom' | 'left';
export interface Edges {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
}

export interface Slot {
  /** Book page number, or null for a blank panel. */
  page: number | null;
  kind: 'page' | 'glue-tab' | 'spine';
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: 0 | 180;
  /** Content shift towards the spine to compensate creep (mm). */
  creepMm: number;
  /** Sideways content shift on the sheet (mm, positive = right as printed), for one-sheet zines. */
  nudgeMm?: number;
  /** Edge of the slot (as placed) facing the spine or fold, if any. */
  spine: Edge | null;
  /** Edges where the image may bleed past the trim. */
  bleed: Edges;
}

export type MarkKind = 'crop' | 'fold-valley' | 'fold-mountain' | 'cut' | 'slit' | 'glue' | 'staple';

export interface Mark {
  kind: MarkKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Side {
  slots: Slot[];
  marks: Mark[];
}

export interface Form {
  id: number;
  kind: 'folio' | 'leaf' | 'pair' | 'spread' | 'strip' | 'card' | 'spine' | 'grid' | 'mount-front' | 'mount-back';
  label: string;
  w: number;
  h: number;
  front: Slot[];
  back: Slot[] | null;
  /** Folds and cuts inside the form, as seen on the front. */
  lines: Mark[];
  section?: number;
  /** 0 = outermost sheet of its section. */
  sheetInSection?: number;
}

export interface PrintSheet {
  index: number;
  label: string;
  front: Side;
  back: Side | null;
  formIds: number[];
  /** Where each form sits on the front, in the order of formIds (for cutting copies apart). */
  placed: { x: number; y: number; w: number; h: number }[];
}

export interface ImpositionPlan {
  technique: Technique;
  sheetW: number;
  sheetH: number;
  forms: Form[];
  sheets: PrintSheet[];
  /** Pages including added blanks. */
  pages: number;
  blanksAdded: number;
  cols: number;
  rows: number;
  /** Copies of each form (1 = one book). */
  copies: number;
  scale: number;
  fits: boolean;
  /** Largest scale at which one form fits. */
  fitScale: number;
  flip: 'long' | 'short' | null;
  doubleSided: boolean;
  sections: number[][];
  warnings: string[];
  /** Largest page size that fits the sheet with this technique, at 100 %. */
  maxPage: { w: number; h: number } | null;
}

export interface ImposeInput {
  pageCount: number;
  trimW: number;
  trimH: number;
  bleed: number;
  prod: Production;
}

const ALL: Edges = { top: true, right: true, bottom: true, left: true };
const MARK_SPACE = 7;

function edges(e: Partial<Edges>): Edges {
  return { top: !!e.top, right: !!e.right, bottom: !!e.bottom, left: !!e.left };
}

function pad(n: number, multiple: number): number {
  return Math.ceil(Math.max(n, 1) / multiple) * multiple;
}

const pg = (n: number, total: number) => (n >= 1 && n <= total ? n : null);

// ------------------------------------------------------------ forms per structure

/** Folded sheets nested in sections: each sheet carries four pages. */
function folioForms(real: number, W: number, H: number, sectionsSheets: number[], creep: number): { forms: Form[]; sections: number[][] } {
  const forms: Form[] = [];
  const sections: number[][] = [];
  let offset = 0;
  sectionsSheets.forEach((s, si) => {
    const ids: number[] = [];
    for (let i = 0; i < s; i++) {
      const c = i * creep;
      const L = (page: number): Slot => ({ page: pg(page, real), kind: 'page', x: 0, y: 0, w: W, h: H, rotation: 0, creepMm: c, spine: 'right', bleed: edges({ top: true, bottom: true, left: true }) });
      const R = (page: number): Slot => ({ page: pg(page, real), kind: 'page', x: W, y: 0, w: W, h: H, rotation: 0, creepMm: c, spine: 'left', bleed: edges({ top: true, bottom: true, right: true }) });
      const id = forms.length;
      forms.push({
        id,
        kind: 'folio',
        label: sectionsSheets.length > 1 ? `Section ${si + 1}, sheet ${i + 1}` : `Sheet ${i + 1}`,
        w: 2 * W,
        h: H,
        front: [L(offset + 4 * s - 2 * i), R(offset + 2 * i + 1)],
        back: [L(offset + 2 * i + 2), R(offset + 4 * s - 2 * i - 1)],
        lines: [{ kind: 'fold-mountain', x1: W, y1: 0, x2: W, y2: H }],
        section: si,
        sheetInSection: i,
      });
      ids.push(id);
    }
    sections.push(ids);
    offset += 4 * s;
  });
  return { forms, sections };
}

function balanceSections(totalSheets: number, perSection: number): number[] {
  const n = Math.max(1, Math.ceil(totalSheets / Math.max(1, perSection)));
  const base = Math.floor(totalSheets / n);
  const extra = totalSheets % n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

function leafForms(real: number, W: number, H: number, oneSidedBlankBacks: boolean): Form[] {
  const forms: Form[] = [];
  if (oneSidedBlankBacks) {
    for (let p = 1; p <= real; p++) forms.push({ id: forms.length, kind: 'leaf', label: `Leaf ${p}`, w: W, h: H, front: [{ page: p, kind: 'page', x: 0, y: 0, w: W, h: H, rotation: 0, creepMm: 0, spine: 'left', bleed: ALL }], back: null, lines: [] });
    return forms;
  }
  const leaves = Math.ceil(real / 2);
  for (let j = 1; j <= leaves; j++) {
    forms.push({
      id: forms.length,
      kind: 'leaf',
      label: `Leaf ${j}`,
      w: W,
      h: H,
      front: [{ page: pg(2 * j - 1, real), kind: 'page', x: 0, y: 0, w: W, h: H, rotation: 0, creepMm: 0, spine: 'left', bleed: ALL }],
      back: [{ page: pg(2 * j, real), kind: 'page', x: 0, y: 0, w: W, h: H, rotation: 0, creepMm: 0, spine: 'right', bleed: ALL }],
      lines: [],
    });
  }
  return forms;
}

function mountedForms(real: number, W: number, H: number): Form[] {
  const forms: Form[] = [];
  const leaves = Math.ceil(real / 2);
  for (let j = 1; j <= leaves; j++) {
    forms.push({ id: forms.length, kind: 'mount-front', label: `Leaf ${j} front`, w: W, h: H, front: [{ page: pg(2 * j - 1, real), kind: 'page', x: 0, y: 0, w: W, h: H, rotation: 0, creepMm: 0, spine: 'left', bleed: ALL }], back: null, lines: [] });
    forms.push({ id: forms.length, kind: 'mount-back', label: `Leaf ${j} back`, w: W, h: H, front: [{ page: pg(2 * j, real), kind: 'page', x: 0, y: 0, w: W, h: H, rotation: 0, creepMm: 0, spine: 'right', bleed: ALL }], back: null, lines: [] });
  }
  return forms;
}

/** Japanese fold: [recto | verso] printed on one side, folded print-out at the fore-edge. */
function pairForms(real: number, W: number, H: number): Form[] {
  const forms: Form[] = [];
  for (let j = 1; j <= Math.ceil(real / 2); j++) {
    forms.push({
      id: forms.length,
      kind: 'pair',
      label: `Leaf ${j}`,
      w: 2 * W,
      h: H,
      front: [
        { page: pg(2 * j - 1, real), kind: 'page', x: 0, y: 0, w: W, h: H, rotation: 0, creepMm: 0, spine: 'left', bleed: edges({ top: true, bottom: true, left: true }) },
        { page: pg(2 * j, real), kind: 'page', x: W, y: 0, w: W, h: H, rotation: 0, creepMm: 0, spine: 'right', bleed: edges({ top: true, bottom: true, right: true }) },
      ],
      back: null,
      lines: [{ kind: 'fold-mountain', x1: W, y1: 0, x2: W, y2: H }],
    });
  }
  return forms;
}

/** Drum leaf / layflat: one reader spread per sheet, folded image inside. */
function spreadForms(real: number, W: number, H: number, numbering: Production['numbering']): Form[] {
  const forms: Form[] = [];
  const pairs: [number, number][] = [];
  if (numbering === 'spread-first') for (let k = 1; k <= Math.ceil(real / 2); k++) pairs.push([2 * k - 1, 2 * k]);
  else for (let k = 0; 2 * k <= real; k++) pairs.push([2 * k, 2 * k + 1]);
  pairs.forEach(([a, b], i) =>
    forms.push({
      id: forms.length,
      kind: 'spread',
      label: `Spread ${i + 1}`,
      w: 2 * W,
      h: H,
      front: [
        { page: pg(a, real), kind: 'page', x: 0, y: 0, w: W, h: H, rotation: 0, creepMm: 0, spine: 'right', bleed: edges({ top: true, bottom: true, left: true }) },
        { page: pg(b, real), kind: 'page', x: W, y: 0, w: W, h: H, rotation: 0, creepMm: 0, spine: 'left', bleed: edges({ top: true, bottom: true, right: true }) },
      ],
      back: null,
      lines: [{ kind: 'fold-valley', x1: W, y1: 0, x2: W, y2: H }],
    }),
  );
  return forms;
}

/** Accordion: panels side by side on strips joined with glue tabs. */
function stripForms(real: number, W: number, H: number, perStrip: number, tab: number, doubleSided: boolean): Form[] {
  const panels = doubleSided ? Math.ceil(real / 2) : real;
  const n = Math.max(1, perStrip);
  const strips = Math.ceil(panels / n);
  const forms: Form[] = [];
  for (let s = 0; s < strips; s++) {
    const first = s * n;
    const count = Math.min(n, panels - first);
    const last = s === strips - 1;
    const hasTab = !last;
    const w = count * W + (hasTab ? tab : 0);
    const front: Slot[] = [];
    const back: Slot[] = [];
    const lines: Mark[] = [];
    for (let k = 0; k < count; k++) {
      const j = first + k + 1; // 1-based panel number
      const isFirst = j === 1;
      const isLast = j === panels;
      front.push({ page: pg(j, real), kind: 'page', x: k * W, y: 0, w: W, h: H, rotation: 0, creepMm: 0, spine: null, bleed: edges({ top: true, bottom: true, left: isFirst, right: isLast && !hasTab }) });
      if (doubleSided) {
        const bp = 2 * panels + 1 - j;
        // Seen from the back the strip is mirrored: panel k sits at count-1-k (tab on the left).
        back.push({ page: pg(bp, real), kind: 'page', x: (hasTab ? tab : 0) + (count - 1 - k) * W, y: 0, w: W, h: H, rotation: 0, creepMm: 0, spine: null, bleed: edges({ top: true, bottom: true, right: isFirst, left: isLast && !hasTab }) });
      }
      if (k < count - 1) lines.push({ kind: j % 2 === 1 ? 'fold-valley' : 'fold-mountain', x1: (k + 1) * W, y1: 0, x2: (k + 1) * W, y2: H });
    }
    if (hasTab) {
      front.push({ page: null, kind: 'glue-tab', x: count * W, y: 0, w: tab, h: H, rotation: 0, creepMm: 0, spine: null, bleed: edges({}) });
      lines.push({ kind: (first + count) % 2 === 1 ? 'fold-valley' : 'fold-mountain', x1: count * W, y1: 0, x2: count * W, y2: H });
      if (doubleSided) back.push({ page: null, kind: 'glue-tab', x: 0, y: 0, w: tab, h: H, rotation: 0, creepMm: 0, spine: null, bleed: edges({}) });
    }
    forms.push({ id: forms.length, kind: 'strip', label: `Strip ${s + 1}`, w, h: H, front, back: doubleSided ? back : null, lines });
  }
  return forms;
}

/** Flag book: one card per page, plus the accordion spine. */
function flagForms(real: number, W: number, H: number): Form[] {
  const forms: Form[] = [];
  for (let p = 1; p <= real; p++) forms.push({ id: forms.length, kind: 'card', label: `Flag ${p}`, w: W, h: H, front: [{ page: p, kind: 'page', x: 0, y: 0, w: W, h: H, rotation: 0, creepMm: 0, spine: null, bleed: ALL }], back: null, lines: [] });
  const columns = Math.ceil(real / 3);
  const panelW = Math.max(15, Math.min(30, W * 0.3));
  const panels = columns * 2 + 1;
  const spineH = 3 * H + 4 * 6;
  const lines: Mark[] = [];
  for (let k = 1; k < panels; k++) lines.push({ kind: k % 2 ? 'fold-mountain' : 'fold-valley', x1: k * panelW, y1: 0, x2: k * panelW, y2: spineH });
  forms.push({ id: forms.length, kind: 'spine', label: 'Accordion spine', w: panels * panelW, h: spineH, front: [{ page: null, kind: 'spine', x: 0, y: 0, w: panels * panelW, h: spineH, rotation: 0, creepMm: 0, spine: null, bleed: edges({}) }], back: null, lines });
  return forms;
}

// One-sheet zines: [page, rotation] per panel, 4 columns × 2 rows, row by row.
type Grid = [number, 0 | 180][][];
const ZINES: Record<'mini-zine-8' | 'zine-16-tslit' | 'zine-16-minibook', { front: Grid; back: Grid | null; cuts: (W: number, H: number) => Mark[]; folds: (W: number, H: number) => Mark[] }> = {
  // Classic 8-page mini zine (top row upside down, centre slit).
  'mini-zine-8': {
    front: [
      [[5, 180], [4, 180], [3, 180], [2, 180]],
      [[6, 0], [7, 0], [8, 0], [1, 0]],
    ],
    back: null,
    cuts: (W, H) => [{ kind: 'slit', x1: W, y1: H, x2: 3 * W, y2: H }],
    folds: (W, H) => [
      { kind: 'fold-mountain', x1: 0, y1: H, x2: W, y2: H },
      { kind: 'fold-mountain', x1: 3 * W, y1: H, x2: 4 * W, y2: H },
      ...[1, 2, 3].map((k) => ({ kind: (k % 2 ? 'fold-valley' : 'fold-mountain') as MarkKind, x1: k * W, y1: 0, x2: k * W, y2: 2 * H })),
    ],
  },
  // 16-page one-sheet zine with a folded spine and a T-shaped slit (Creative Market template).
  'zine-16-tslit': {
    front: [
      [[14, 180], [12, 180], [11, 180], [16, 180]],
      [[13, 0], [1, 0], [10, 0], [15, 0]],
    ],
    back: [
      [[7, 180], [6, 180], [5, 180], [4, 180]],
      [[8, 0], [9, 0], [2, 0], [3, 0]],
    ],
    cuts: (W, H) => [{ kind: 'slit', x1: 2 * W, y1: H, x2: 2 * W, y2: 2 * H }],
    folds: (W, H) => [{ kind: 'fold-valley', x1: 0, y1: H, x2: 4 * W, y2: H }, ...[1, 2, 3].map((k) => ({ kind: (k % 2 ? 'fold-mountain' : 'fold-valley') as MarkKind, x1: k * W, y1: 0, x2: k * W, y2: 2 * H }))],
  },
  // 16-page minibook: fold, fold, staple, fold, trim (octavo).
  'zine-16-minibook': {
    front: [
      [[13, 180], [4, 180], [5, 180], [12, 180]],
      [[16, 0], [1, 0], [8, 0], [9, 0]],
    ],
    back: [
      [[11, 180], [6, 180], [3, 180], [14, 180]],
      [[10, 0], [7, 0], [2, 0], [15, 0]],
    ],
    cuts: () => [],
    folds: (W, H) => [{ kind: 'fold-mountain', x1: 0, y1: H, x2: 4 * W, y2: H }, ...[1, 2, 3].map((k) => ({ kind: (k === 2 ? 'fold-valley' : 'fold-mountain') as MarkKind, x1: k * W, y1: 0, x2: k * W, y2: 2 * H }))],
  },
};

export const ZINE_GRIDS = ZINES;

function zineForm(id: keyof typeof ZINES, real: number, W: number, H: number, shifts: Record<number, number> = {}): Form {
  const z = ZINES[id];
  // A page printed upside down moves the other way on the sheet to move right as it is read.
  const nudge = (page: number, rotation: 0 | 180) => (shifts[page] ?? 0) * (rotation === 180 ? -1 : 1);
  const toSlots = (grid: Grid): Slot[] =>
    grid.flatMap((row, r) =>
      row.map(([page, rotation], c) => ({
        page: pg(page, real),
        kind: 'page' as const,
        x: c * W,
        y: r * H,
        w: W,
        h: H,
        rotation,
        creepMm: 0,
        nudgeMm: nudge(page, rotation),
        spine: null,
        bleed: edges({ top: r === 0, bottom: r === 1, left: c === 0, right: c === 3 }),
      })),
    );
  return { id: 0, kind: 'grid', label: 'Zine sheet', w: 4 * W, h: 2 * H, front: toSlots(z.front), back: z.back ? toSlots(z.back) : null, lines: [...z.folds(W, H), ...z.cuts(W, H)] };
}

// ------------------------------------------------------------ placement

interface Fit {
  cols: number;
  rows: number;
  landscape: boolean;
}

function bestFit(fw: number, fh: number, sheetW: number, sheetH: number, margin: number, bleed: number, fixed: { cols: number; rows: number }): Fit & { count: number } {
  const options: (Fit & { count: number; waste: number })[] = [];
  for (const landscape of [false, true]) {
    const sw = landscape ? Math.max(sheetW, sheetH) : Math.min(sheetW, sheetH);
    const sh = landscape ? Math.min(sheetW, sheetH) : Math.max(sheetW, sheetH);
    const aw = sw - 2 * margin;
    const ah = sh - 2 * margin;
    const cw = fw + 2 * bleed;
    const ch = fh + 2 * bleed;
    let cols = Math.floor(aw / cw + 1e-9);
    let rows = Math.floor(ah / ch + 1e-9);
    if (fixed.cols > 0) cols = Math.min(cols, fixed.cols);
    if (fixed.rows > 0) rows = Math.min(rows, fixed.rows);
    const count = Math.max(0, cols) * Math.max(0, rows);
    options.push({ cols, rows, landscape, count, waste: count ? sw * sh - count * fw * fh : Infinity });
  }
  options.sort((a, b) => b.count - a.count || a.waste - b.waste || Number(a.landscape) - Number(b.landscape));
  return options[0];
}

function fitScaleFor(fw: number, fh: number, sheetW: number, sheetH: number, margin: number, bleed: number): number {
  let best = 0;
  for (const [sw, sh] of [
    [sheetW, sheetH],
    [sheetH, sheetW],
  ]) {
    const s = Math.min((sw - 2 * margin - 2 * bleed) / fw, (sh - 2 * margin - 2 * bleed) / fh);
    best = Math.max(best, s);
  }
  return best;
}

function shift(slots: Slot[], dx: number, dy: number, scale: number): Slot[] {
  return slots.map((s) => ({ ...s, x: dx + s.x * scale, y: dy + s.y * scale, w: s.w * scale, h: s.h * scale, creepMm: s.creepMm * scale, nudgeMm: (s.nudgeMm ?? 0) * scale }));
}

function shiftMarks(marks: Mark[], dx: number, dy: number, scale: number): Mark[] {
  return marks.map((m) => ({ ...m, x1: dx + m.x1 * scale, y1: dy + m.y1 * scale, x2: dx + m.x2 * scale, y2: dy + m.y2 * scale }));
}

/** Short crop / cut / fold ticks in the sheet margin, aligned with the trim and fold lines. */
function marginMarks(placed: { x: number; y: number; w: number; h: number; lines: Mark[] }[], sheetW: number, sheetH: number, margin: number, bleed: number, prod: Production): Mark[] {
  const out: Mark[] = [];
  if (!placed.length) return out;
  const minX = Math.min(...placed.map((p) => p.x)) - bleed;
  const maxX = Math.max(...placed.map((p) => p.x + p.w)) + bleed;
  const minY = Math.min(...placed.map((p) => p.y)) - bleed;
  const maxY = Math.max(...placed.map((p) => p.y + p.h)) + bleed;
  const len = (space: number) => Math.min(5, space - 1);
  const topSpace = minY - margin;
  const botSpace = sheetH - margin - maxY;
  const leftSpace = minX - margin;
  const rightSpace = sheetW - margin - maxX;
  const xs = new Set<number>();
  const ys = new Set<number>();
  for (const p of placed) {
    xs.add(round(p.x));
    xs.add(round(p.x + p.w));
    ys.add(round(p.y));
    ys.add(round(p.y + p.h));
  }
  const gap = 2;
  if (prod.marks.crop) {
    for (const x of xs) {
      if (topSpace > 3) out.push({ kind: 'crop', x1: x, y1: minY - gap - len(topSpace - gap), x2: x, y2: minY - gap });
      if (botSpace > 3) out.push({ kind: 'crop', x1: x, y1: maxY + gap, x2: x, y2: maxY + gap + len(botSpace - gap) });
    }
    for (const y of ys) {
      if (leftSpace > 3) out.push({ kind: 'crop', x1: minX - gap - len(leftSpace - gap), y1: y, x2: minX - gap, y2: y });
      if (rightSpace > 3) out.push({ kind: 'crop', x1: maxX + gap, y1: y, x2: maxX + gap + len(rightSpace - gap), y2: y });
    }
  }
  if (prod.marks.fold) {
    for (const p of placed)
      for (const l of p.lines) {
        if (!l.kind.startsWith('fold')) continue;
        if (Math.abs(l.x1 - l.x2) < 1e-6) {
          if (topSpace > 3) out.push({ kind: l.kind, x1: l.x1, y1: minY - gap - len(topSpace - gap), x2: l.x1, y2: minY - gap });
          if (botSpace > 3) out.push({ kind: l.kind, x1: l.x1, y1: maxY + gap, x2: l.x1, y2: maxY + gap + len(botSpace - gap) });
        } else if (Math.abs(l.y1 - l.y2) < 1e-6) {
          if (leftSpace > 3) out.push({ kind: l.kind, x1: minX - gap - len(leftSpace - gap), y1: l.y1, x2: minX - gap, y2: l.y1 });
          if (rightSpace > 3) out.push({ kind: l.kind, x1: maxX + gap, y1: l.y1, x2: maxX + gap + len(rightSpace - gap), y2: l.y1 });
        }
      }
  }
  return out;
}

const round = (v: number) => Math.round(v * 1000) / 1000;

// ------------------------------------------------------------ main entry

export function impose(input: ImposeInput): ImpositionPlan {
  const { prod, bleed } = input;
  const t = technique(prod.techniqueId);
  const W = input.trimW;
  const H = input.trimH;
  const warnings: string[] = [];
  const conflict = sidesConflict(prod);
  if (conflict) warnings.push(conflict);
  const paperOneSided = prod.paper.sides === 'one' || prod.sides === 'single';
  let doubleSided = !paperOneSided;

  let real = input.pageCount;
  let forms: Form[] = [];
  let sections: number[][] = [];
  let P = real;

  switch (t.structure) {
    case 'lab':
    case 'leaves': {
      if (paperOneSided && t.sides === 'both' && prod.singleSided === 'mount') {
        P = pad(real, 2);
        forms = mountedForms(real, W, H);
        doubleSided = false;
      } else if (paperOneSided && t.sides === 'both') {
        P = real;
        forms = leafForms(real, W, H, true);
        doubleSided = false;
      } else {
        P = pad(real, 2);
        forms = leafForms(real, W, H, false);
      }
      break;
    }
    case 'mounted-leaves':
      P = pad(real, 2);
      forms = mountedForms(real, W, H);
      doubleSided = false;
      break;
    case 'folio-sections': {
      P = pad(real, 4);
      const totalSheets = P / 4;
      const per = t.id === 'saddle' ? totalSheets : Math.max(1, prod.sheetsPerSignature);
      const res = folioForms(real, W, H, balanceSections(totalSheets, per), creepPerSheetMm(prod));
      forms = res.forms;
      sections = res.sections;
      if (t.id === 'saddle' && totalSheets > maxSaddleSheets(prod.paper)) warnings.push(`${totalSheets} sheets is a lot for one stapled or sewn section with this paper (about ${maxSaddleSheets(prod.paper)} max). Consider sewn signatures.`);
      if (t.id === 'signatures' && per > recommendedSheetsPerFold(prod.paper) + 1) warnings.push(`${per} sheets per section is thick for ${prod.paper.name}; about ${recommendedSheetsPerFold(prod.paper)} fold more cleanly.`);
      if (paperOneSided) {
        warnings.push('Folded sections need double-sided printing.');
        doubleSided = true;
      }
      break;
    }
    case 'fore-edge-fold':
      P = pad(real, 2);
      forms = pairForms(real, W, H);
      doubleSided = false;
      break;
    case 'spread-sheets':
      P = pad(real, 2);
      forms = spreadForms(real, W, H, prod.numbering);
      doubleSided = false;
      break;
    case 'accordion': {
      P = real;
      // panels per strip: as many as fit along the longer side of the sheet
      const long = Math.max(prod.sheet.widthMm, prod.sheet.heightMm) - 2 * prod.printerMarginMm - 2 * bleed - (prod.marks.crop || prod.marks.fold ? 2 * MARK_SPACE : 0);
      const perStrip = Math.max(1, Math.floor((long - prod.accordionTabMm) / (W * prod.scale)));
      forms = stripForms(real, W, H, perStrip, prod.accordionTabMm, doubleSided);
      break;
    }
    case 'flag':
      P = real;
      forms = flagForms(real, W, H);
      doubleSided = false;
      break;
    case 'zine-grid': {
      const fixed = t.fixedPages ?? 8;
      P = fixed;
      if (real > fixed) warnings.push(`This zine has exactly ${fixed} pages; pages after ${fixed} are not printed.`);
      real = Math.min(real, fixed);
      forms = [zineForm(t.id as keyof typeof ZINES, real, W, H, prod.pageShiftMm)];
      doubleSided = !!forms[0].back;
      if (t.sides === 'both' && paperOneSided) warnings.push('This zine needs paper printable on both sides.');
      break;
    }
  }
  forms.forEach((f, i) => (f.id = i));
  const blanksAdded = Math.max(0, P - real);

  // ---- placement on sheets
  const scale = prod.scale;
  const markSpace = prod.marks.crop || prod.marks.fold || prod.marks.labels ? MARK_SPACE : 0;
  const margin = prod.printerMarginMm + markSpace;
  const fixed = { cols: prod.nUpCols, rows: prod.nUpRows };
  // Accordion spines and odd forms: fit by the largest form.
  const fw = Math.max(...forms.map((f) => f.w)) * scale;
  const fh = Math.max(...forms.map((f) => f.h)) * scale;
  const fit = bestFit(fw, fh, prod.sheet.widthMm, prod.sheet.heightMm, margin, bleed, fixed);
  const fitScale = fitScaleFor(fw / scale, fh / scale, prod.sheet.widthMm, prod.sheet.heightMm, margin, bleed);
  const fits = fit.count > 0;
  const sheetW = fit.landscape ? Math.max(prod.sheet.widthMm, prod.sheet.heightMm) : Math.min(prod.sheet.widthMm, prod.sheet.heightMm);
  const sheetH = fit.landscape ? Math.min(prod.sheet.widthMm, prod.sheet.heightMm) : Math.max(prod.sheet.widthMm, prod.sheet.heightMm);
  const cols = Math.max(1, fit.cols);
  const rows = Math.max(1, fit.rows);
  if (!fits) warnings.push(`The pages do not fit on ${prod.sheet.presetId ?? 'the chosen sheet'} at ${Math.round(scale * 100)} %. Choose a larger sheet, smaller pages, or print at ${Math.floor(fitScale * 100)} %.`);
  if (scale !== 1) warnings.push(`Printed at ${Math.round(scale * 100)} %: the finished book will be ${Math.round(W * scale)} × ${Math.round(H * scale)} mm per page.`);

  const perSheet = cols * rows;
  // Copies: each form repeated in a row, so copies of the same form share a sheet (step and repeat).
  const copies = Math.max(1, Math.floor(prod.copies ?? 1));
  const queue = copies > 1 ? forms.flatMap((f) => Array.from({ length: copies }, () => f)) : forms;
  const nSheets = Math.ceil(queue.length / perSheet);
  const cellW = fw + 2 * bleed;
  const cellH = fh + 2 * bleed;
  const gridW = cols * cellW;
  const gridH = rows * cellH;
  const x0 = (sheetW - gridW) / 2 + bleed;
  const y0 = (sheetH - gridH) / 2 + bleed;

  const sheets: PrintSheet[] = [];
  for (let n = 0; n < nSheets; n++) {
    const frontSlots: Slot[] = [];
    const backSlots: Slot[] = [];
    const frontMarks: Mark[] = [];
    const backMarks: Mark[] = [];
    const placedFront: { x: number; y: number; w: number; h: number; lines: Mark[] }[] = [];
    const placedBack: { x: number; y: number; w: number; h: number; lines: Mark[] }[] = [];
    const formIds: number[] = [];
    for (let k = 0; k < perSheet; k++) {
      const fi = prod.cutAndStack ? k * nSheets + n : n * perSheet + k;
      const form = queue[fi];
      if (!form) continue;
      formIds.push(form.id);
      const c = k % cols;
      const r = Math.floor(k / cols);
      const x = x0 + c * cellW + (fw - form.w * scale) / 2;
      const y = y0 + r * cellH + (fh - form.h * scale) / 2;
      frontSlots.push(...shift(form.front, x, y, scale));
      const lines = shiftMarks(form.lines, x, y, scale);
      frontMarks.push(...lines.filter((l) => l.kind === 'slit' || l.kind === 'glue'));
      placedFront.push({ x, y, w: form.w * scale, h: form.h * scale, lines });
      if (form.back && doubleSided) {
        // Turning the sheet left-right moves column c to cols-1-c.
        const bx = x0 + (cols - 1 - c) * cellW + (fw - form.w * scale) / 2 + prod.backOffsetMm.x;
        const by = y + prod.backOffsetMm.y;
        backSlots.push(...shift(form.back, bx, by, scale));
        const bl = shiftMarks(
          form.lines.map((l) => ({ ...l, x1: form.w - l.x1, x2: form.w - l.x2, kind: l.kind === 'fold-valley' ? 'fold-mountain' : l.kind === 'fold-mountain' ? 'fold-valley' : l.kind })),
          bx,
          by,
          scale,
        );
        placedBack.push({ x: bx, y: by, w: form.w * scale, h: form.h * scale, lines: bl });
      }
    }
    frontMarks.push(...marginMarks(placedFront, sheetW, sheetH, prod.printerMarginMm, bleed, prod));
    const hasBack = doubleSided && backSlots.length > 0;
    if (hasBack) backMarks.push(...marginMarks(placedBack, sheetW, sheetH, prod.printerMarginMm, bleed, prod));
    sheets.push({
      index: n,
      label: `Sheet ${n + 1} of ${nSheets}`,
      front: { slots: frontSlots, marks: frontMarks },
      back: hasBack ? { slots: backSlots, marks: backMarks } : null,
      formIds,
      placed: placedFront.map(({ x, y, w, h }) => ({ x, y, w, h })),
    });
  }

  const flip = sheets.some((s) => s.back) ? (sheetW > sheetH ? 'short' : 'long') : null;

  // Largest page that fits one form per sheet at 100 % (for the "fit page size" helper).
  const formPerPageW = forms[0] ? forms[0].w / W : 1;
  const formPerPageH = forms[0] ? forms[0].h / H : 1;
  const maxPage = (() => {
    let best: { w: number; h: number } | null = null;
    for (const [sw, sh] of [
      [prod.sheet.widthMm, prod.sheet.heightMm],
      [prod.sheet.heightMm, prod.sheet.widthMm],
    ]) {
      const aw = (sw - 2 * margin - 2 * bleed) / formPerPageW;
      const ah = (sh - 2 * margin - 2 * bleed) / formPerPageH;
      const k = Math.min(aw / W, ah / H);
      const cand = { w: Math.floor(W * k), h: Math.floor(H * k) };
      if (!best || cand.w * cand.h > best.w * best.h) best = cand;
    }
    return best;
  })();

  return {
    technique: t,
    sheetW,
    sheetH,
    forms,
    sheets,
    pages: P,
    blanksAdded,
    cols,
    rows,
    copies,
    scale,
    fits,
    fitScale,
    flip,
    doubleSided: sheets.some((s) => !!s.back),
    sections,
    warnings,
    maxPage,
  };
}

/** Page numbers in the order they are read on a sheet side (for tests and the guide). */
export function sidePages(side: Side | null): (number | null)[] {
  return side ? side.slots.filter((s) => s.kind === 'page').map((s) => s.page) : [];
}
