import type { PaperSpec, Production, Project, TechniqueId } from './types';
import { technique, type Technique } from './techniques';
import { SHEET_SIZES, defaultProduction, maxSaddleSheets, paperById, withTechnique, type SheetPreset } from './production';
import { impose, type ImpositionPlan } from '../export/imposition';
import { bookPages } from './bookPages';
import { FORMAT_PRESETS } from './formats';
import { reflowProject, setBookPageCount } from './ops';
import type { CustomLayout } from './types';
import { isDiy, spineWidthMm } from './production';

/**
 * The guided Book step: page shape, then size, then how the book is made.
 * Everything else (print sheet, margins, page counts, sides) is derived here,
 * so a guided album can never end up with pages that do not fit the sheet.
 * Pure functions, no UI.
 */

// ------------------------------------------------------------ shapes and sizes

export type ShapeId = '1:1' | '5:4' | '4:3' | '3:2' | 'A' | '2:1';
export type Orientation = 'portrait' | 'landscape';

export interface Shape {
  id: ShapeId;
  /** Long side divided by short side. */
  ratio: number;
  label: string;
  hint: string;
}

export const SHAPES: Shape[] = [
  { id: '1:1', ratio: 1, label: 'Square', hint: '1:1' },
  { id: '5:4', ratio: 1.25, label: '5:4', hint: 'like 8 × 10 in prints' },
  { id: '4:3', ratio: 4 / 3, label: '4:3', hint: 'like phone photos' },
  { id: '3:2', ratio: 1.5, label: '3:2', hint: 'like 35 mm film' },
  { id: 'A', ratio: Math.SQRT2, label: 'A4 shape', hint: 'A5, A4, A3 (1:1.41)' },
  { id: '2:1', ratio: 2, label: 'Panorama', hint: '2:1' },
];

export function shapeById(id: ShapeId): Shape {
  return SHAPES.find((s) => s.id === id)!;
}

/** Which shape a page has (within 0.6 %: A5 at 148 × 210 mm is A-shaped, 140 × 200 is not), and its orientation. */
export function shapeOf(w: number, h: number): { shape: ShapeId | null; orientation: Orientation } {
  const ratio = Math.max(w, h) / Math.min(w, h);
  const hit = SHAPES.find((s) => Math.abs(s.ratio - ratio) / s.ratio < 0.006);
  return { shape: hit?.id ?? null, orientation: w > h ? 'landscape' : 'portrait' };
}

/** The shape of a page, allowing for whole millimetres on small pages (57 × 80 mm is A-shaped), or null for proportions of your own. */
export function matchShape(w: number, h: number): ShapeId | null {
  const exact = shapeOf(w, h).shape;
  if (exact) return exact;
  const long = Math.max(w, h);
  const short = Math.min(w, h);
  return SHAPES.find((s) => Math.abs(Math.round(long / s.ratio) - short) < 0.51)?.id ?? null;
}

export interface SizeOption {
  w: number;
  h: number;
  label: string;
  /** The smallest A sheet the page fits in, as a sense of scale. */
  ref: string;
}

const A_SIZES = [
  { name: 'A7', s: 74, l: 105 },
  { name: 'A6', s: 105, l: 148 },
  { name: 'A5', s: 148, l: 210 },
  { name: 'A4', s: 210, l: 297 },
  { name: 'A3', s: 297, l: 420 },
  { name: 'A2', s: 420, l: 594 },
];

/** Short sides (mm) offered for each shape; the long side follows from the ratio. */
const SHORT_SIDES: Record<ShapeId, number[]> = {
  '1:1': [100, 148, 200, 210, 250, 300],
  '5:4': [120, 160, 200, 240, 280],
  '4:3': [150, 180, 210, 240, 300],
  '3:2': [100, 140, 200, 240, 280],
  A: [74, 105, 148, 210, 297],
  '2:1': [100, 148, 150, 200, 210],
};

const cm = (mm: number) => {
  const v = Math.round(mm) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};

export function fitsInA(w: number, h: number): string {
  const s = Math.min(w, h);
  const l = Math.max(w, h);
  const a = A_SIZES.find((x) => s <= x.s + 0.5 && l <= x.l + 0.5);
  return a ? (Math.abs(a.s - s) < 1 && Math.abs(a.l - l) < 1 ? `Same as ${a.name}` : `Fits in ${a.name}`) : 'Larger than A2';
}

export function sizeLabel(w: number, h: number): string {
  const a = A_SIZES.find((x) => Math.abs(x.s - Math.min(w, h)) < 1 && Math.abs(x.l - Math.max(w, h)) < 1);
  return a ? `${a.name} · ${cm(w)} × ${cm(h)} cm` : `${cm(w)} × ${cm(h)} cm`;
}

export function pageSize(shape: ShapeId, orientation: Orientation, short: number): { w: number; h: number } {
  const ratio = shapeById(shape).ratio;
  // A sizes are defined to the millimetre (148 × 210, not 148 × 209.3).
  const a = shape === 'A' ? A_SIZES.find((x) => x.s === short) : undefined;
  const long = a ? a.l : Math.round(short * ratio);
  if (shape === '1:1') return { w: short, h: short };
  return orientation === 'landscape' ? { w: long, h: short } : { w: short, h: long };
}

export function sizeCandidates(shape: ShapeId, orientation: Orientation): SizeOption[] {
  return SHORT_SIDES[shape].map((short) => {
    const { w, h } = pageSize(shape, orientation, short);
    return { w, h, label: sizeLabel(w, h), ref: fitsInA(w, h) };
  });
}

/** The matching format preset id, so lab exports keep their familiar names. */
export function presetFor(w: number, h: number): string | null {
  return FORMAT_PRESETS.find((p) => Math.abs(p.widthMm - w) < 0.5 && Math.abs(p.heightMm - h) < 0.5)?.id ?? null;
}

// ------------------------------------------------------------ ways to make the book

export interface BookKind {
  id: string;
  name: string;
  blurb: string;
  techniques: { id: TechniqueId; label: string }[];
}

export const BOOK_KINDS: BookKind[] = [
  { id: 'lab', name: 'Lab photo book', blurb: 'A lab or online printer prints and binds it. You send page files.', techniques: [{ id: 'lab', label: 'Lab photo book' }] },
  {
    id: 'zine',
    name: 'Zine from one sheet',
    blurb: 'One sheet, folded (and cut once) into a small booklet. Fixed page count.',
    techniques: [
      { id: 'mini-zine-8', label: '8 pages, one side' },
      { id: 'zine-16-minibook', label: '16 pages, stapled' },
      { id: 'zine-16-tslit', label: '16 pages, T-cut' },
    ],
  },
  { id: 'booklet', name: 'Folded booklet', blurb: 'Sheets folded in half, nested and stapled or stitched through the fold.', techniques: [{ id: 'saddle', label: 'Folded booklet' }] },
  { id: 'sewn', name: 'Sewn book', blurb: 'Several folded sections sewn together. Lies flat, takes more pages.', techniques: [{ id: 'signatures', label: 'Sewn sections' }] },
  {
    id: 'stack',
    name: 'Stack of pages',
    blurb: 'Single sheets printed on both sides, held together along one edge.',
    techniques: [
      { id: 'stab', label: 'Stitched (Japanese stab)' },
      { id: 'screw-post', label: 'Screw posts' },
      { id: 'glue', label: 'Glued spine' },
      { id: 'coil', label: 'Coil or rings' },
    ],
  },
  {
    id: 'one-sided',
    name: 'Photo paper, one side',
    blurb: 'For paper that prints on one side: sheets are folded or glued back to back.',
    techniques: [
      { id: 'japanese-fold', label: 'Japanese fold' },
      { id: 'drum-leaf', label: 'Drum leaf (no gutter)' },
      { id: 'back-to-back', label: 'Glued back to back' },
    ],
  },
  {
    id: 'accordion',
    name: 'Accordion',
    blurb: 'One long folded strip that opens like a fan.',
    techniques: [
      { id: 'accordion', label: 'Accordion' },
      { id: 'flag-book', label: 'Flag book' },
    ],
  },
];

export function kindOf(id: TechniqueId): BookKind {
  return BOOK_KINDS.find((k) => k.techniques.some((t) => t.id === id))!;
}

// ------------------------------------------------------------ papers in plain words

export const SIMPLE_PAPERS: { id: string; label: string; hint: string }[] = [
  { id: 'office-80', label: 'Office paper', hint: 'Thin and cheap, any printer. Good for zines and tests.' },
  { id: 'silk-150', label: 'Silk 150 gsm', hint: 'Copy-shop paper for photos, both sides.' },
  { id: 'inkjet-matte-duo-230', label: 'Matte inkjet, both sides', hint: 'Photo quality on both sides with an inkjet printer.' },
  { id: 'lustre-260', label: 'Photo paper', hint: 'The classic photo look. Prints on one side only.' },
  { id: 'cotton-rag-300', label: 'Fine art cotton', hint: 'Textured and heavy. One side only.' },
];

/** Can this paper be used for this technique in the guided step? */
export function paperProblem(paper: PaperSpec, t: Technique): string | null {
  if (t.id === 'lab') return null;
  if (t.sides === 'both' && paper.sides === 'one') return 'prints on one side only, and this book needs both sides';
  if ((t.structure === 'folio-sections' || t.structure === 'zine-grid') && paper.caliperMm > 0.3) return 'too thick to fold neatly';
  return null;
}

/** A paper that suits the technique: the current one if it works, otherwise a sensible default. */
export function paperFor(t: Technique, current: PaperSpec): PaperSpec {
  if (!paperProblem(current, t)) return current;
  const id = t.sides === 'one' ? 'lustre-260' : t.structure === 'zine-grid' ? 'office-80' : 'silk-150';
  return { ...paperById(id)! };
}

// ------------------------------------------------------------ the paper in the printer

export type SheetChoice = Production['sheet'];

/** Paper sizes offered in the guided step: home printers first, then copy shops. */
export const PRINTER_PAPERS: SheetPreset[] = ['A4', 'A3', 'A3+', 'SRA3', 'A5', 'Letter', 'Tabloid'].map((id) => SHEET_SIZES.find((s) => s.presetId === id)!);

export function sheetOf(p: { presetId: string | null; widthMm: number; heightMm: number }): SheetChoice {
  return { presetId: p.presetId, widthMm: p.widthMm, heightMm: p.heightMm };
}

/** "A4", or "33 × 48 cm" for a custom sheet. */
export function sheetName(s: SheetChoice): string {
  return s.presetId ?? `${cm(Math.min(s.widthMm, s.heightMm))} × ${cm(Math.max(s.widthMm, s.heightMm))} cm`;
}

const sameSheet = (a: SheetChoice, b: SheetChoice) => Math.abs(Math.min(a.widthMm, a.heightMm) - Math.min(b.widthMm, b.heightMm)) < 0.5 && Math.abs(Math.max(a.widthMm, a.heightMm) - Math.max(b.widthMm, b.heightMm)) < 0.5;

/** The guided paper card a sheet matches, if any. */
export function paperPreset(s: SheetChoice): SheetPreset | undefined {
  return PRINTER_PAPERS.find((p) => sameSheet(p, s));
}

// ------------------------------------------------------------ does it fit on that paper?

const LAB_BLEED = 3;
const TRIM_MARGIN = 5;

export interface TechniqueFit {
  ok: boolean;
  /**
   * lab: no sheet to plan. exact: the pages fill the sheet, so folding (and cutting the sheet
   * apart) is all that is needed. trim: printed with bleed and crop marks, then cut to size.
   */
  mode: 'lab' | 'exact' | 'trim';
  sheet: SheetChoice | null;
  /** Pieces (folded sheets, leaves, strips, zines) per printed sheet. */
  perSheet: number;
  production: Production;
  bleedMm: number;
  /** The plan behind the fit (null for a lab book). */
  plan: ImpositionPlan | null;
  /** Why it does not work at this size or with this paper. */
  reason?: string;
  /** Largest page of the same proportions that works on this sheet. */
  maxPage?: { w: number; h: number };
}

function samplePages(t: Technique): number {
  return t.fixedPages ?? Math.max(8, t.pageMultiple * 2);
}

function planOn(prod: Production, w: number, h: number, bleed: number, t: Technique, pages?: number): ImpositionPlan {
  return impose({ pageCount: pages ?? samplePages(t), trimW: w, trimH: h, bleed, prod });
}

/** What shares a sheet, in words, for "too big" messages. */
function whatShares(t: Technique): string {
  if (t.structure === 'zine-grid') return `${t.fixedPages} pages share one sheet`;
  if (t.structure === 'folio-sections' || t.structure === 'fore-edge-fold' || t.structure === 'spread-sheets') return 'two pages share each sheet';
  if (t.structure === 'flag') return 'the folded spine is three pages tall';
  if (t.structure === 'accordion') return 'the strip is printed on sheets';
  return 'each page is printed on a sheet';
}

/**
 * Print settings for a technique at a page size on the chosen paper. Prefers pieces that fill
 * the sheet exactly (fold, or cut apart and fold) over printing with crop marks and trimming.
 * `copies` asks for that many copies of each piece; it is capped at what fits on one sheet, and
 * raised when a size only works with the sheet filled (two zines on one sheet, say).
 */
export function fitOnSheet(page: { w: number; h: number }, id: TechniqueId, sheet: SheetChoice, paper: PaperSpec, base: Production = defaultProduction(), pages?: number, copies = 1): TechniqueFit {
  const t = technique(id);
  const env = fitEnv(id, sheet, paper, base);
  if (id === 'lab') {
    const production: Production = { ...env.start, sides: 'double', marks: { crop: true, fold: true, labels: true }, printerMarginMm: TRIM_MARGIN };
    return { ok: true, mode: 'lab', sheet: null, perSheet: 0, production, bleedMm: LAB_BLEED, plan: null };
  }
  const got = fitCore(page, t, env, pages, copies);
  if (got) return got;
  // Too big: the largest page of these proportions, filling the sheet or printed with crop marks.
  const works = (w: number, h: number) => !!fitCore({ w, h }, t, env, pages, 64);
  const cands = [largestPage(page, (w, h) => planOn(env.exact, w, h, 0, t, pages).fits), largestPage(page, (w, h) => planOn(env.trim, w, h, LAB_BLEED, t, pages).fits)].filter((c): c is { w: number; h: number } => !!c && works(c.w, c.h));
  const maxPage = cands.sort((a, b) => b.w * b.h - a.w * a.h)[0];
  const many = t.structure === 'flag' && pages ? ` with ${pages} pages` : '';
  const why = maxPage ? `Too big for ${sheetName(env.sheet)}${many}: ${whatShares(t)}, so pages can be at most ${cm(maxPage.w)} × ${cm(maxPage.h)} cm.` : `Too big for ${sheetName(env.sheet)}.`;
  return { ok: false, mode: 'trim', sheet: null, perSheet: 0, production: env.trim, bleedMm: LAB_BLEED, plan: null, reason: why, maxPage };
}

interface FitEnv {
  sheet: SheetChoice;
  start: Production;
  exact: Production;
  trim: Production;
  paperIssue: string | null;
}

function fitEnv(id: TechniqueId, sheet: SheetChoice, paper: PaperSpec, base: Production): FitEnv {
  const t = technique(id);
  const start: Production = { ...withTechnique({ ...base, paper: { ...paper } }, id), scale: 1, nUpCols: 0, nUpRows: 0, cutAndStack: false, copies: 1 };
  // Double-sided only where the structure needs it: simpler to print, and one-sided paper works.
  start.sides = t.sides === 'both' && paper.sides === 'both' ? 'double' : 'single';
  const s = sheetOf(sheet);
  return {
    sheet: s,
    start,
    exact: { ...start, sheet: s, printerMarginMm: 0, marks: { crop: false, fold: false, labels: false } },
    trim: { ...start, sheet: s, printerMarginMm: TRIM_MARGIN, marks: { crop: true, fold: true, labels: true } },
    paperIssue: paperProblem(paper, t),
  };
}

/** The fit at this size, or null when the page is too big for the sheet. */
function fitCore(page: { w: number; h: number }, t: Technique, env: FitEnv, pages: number | undefined, copies: number): TechniqueFit | null {
  const reason = env.paperIssue ? `This paper ${env.paperIssue}.` : undefined;
  const ok = !env.paperIssue;
  const exactWith = (n: number, pe: ImpositionPlan): TechniqueFit => {
    const production = { ...env.exact, copies: n };
    return { ok, mode: 'exact', sheet: env.sheet, perSheet: pe.cols * pe.rows, production, bleedMm: 0, plan: n > 1 ? planOn(production, page.w, page.h, 0, t, pages) : pe, reason };
  };
  const pe = planOn(env.exact, page.w, page.h, 0, t, pages);
  let fillOnly: TechniqueFit | null = null;
  if (pe.fits) {
    const per = pe.cols * pe.rows;
    const used = per * Math.max(...pe.forms.map((f) => f.w * f.h));
    if (used >= 0.97 * env.sheet.widthMm * env.sheet.heightMm) {
      const n = Math.max(1, Math.min(per, Math.floor(copies)));
      // Every place on the sheet gets a piece (pieces of the book, or copies of them).
      const need = Math.min(per, Math.ceil(per / pe.forms.length));
      if (n >= need) return exactWith(n, pe);
      fillOnly = exactWith(need, pe);
    }
  }
  const pt = planOn(env.trim, page.w, page.h, LAB_BLEED, t, pages);
  if (pt.fits) {
    const per = pt.cols * pt.rows;
    const production = { ...env.trim, copies: Math.max(1, Math.min(per, Math.floor(copies))) };
    return { ok, mode: 'trim', sheet: env.sheet, perSheet: per, production, bleedMm: LAB_BLEED, plan: production.copies > 1 ? planOn(production, page.w, page.h, LAB_BLEED, t, pages) : pt, reason };
  }
  // Only works with the sheet filled: print as many copies as that takes.
  return fillOnly;
}

/** Largest page of the same proportions for which `fits` holds (whole millimetres), or undefined. */
function largestPage(page: { w: number; h: number }, fits: (w: number, h: number) => boolean): { w: number; h: number } | undefined {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (fits(page.w * mid, page.h * mid)) lo = mid;
    else hi = mid;
  }
  const out = { w: Math.floor(page.w * lo), h: Math.floor(page.h * lo) };
  return lo > 0.02 && out.w >= 20 && out.h >= 20 && fits(out.w, out.h) ? out : undefined;
}

/** The largest page with these proportions for the technique on that paper. */
export function maxDesignSize(page: { w: number; h: number }, id: TechniqueId, sheet: SheetChoice, paper: PaperSpec, base?: Production, pages?: number): { w: number; h: number } | undefined {
  const big = (Math.max(sheet.widthMm, sheet.heightMm) * 2) / Math.max(page.w, page.h);
  const scaled = { w: page.w * big, h: page.h * big };
  const f = fitOnSheet(scaled, id, sheet, paper, base, pages, 64);
  return f.sheet ? { w: Math.floor(scaled.w), h: Math.floor(scaled.h) } : f.maxPage;
}

/** How much of the printed sheet the pieces take: their bounding box over the sheet's width and height (0 to 1), on the first sheet. */
export function sheetUsage(plan: Pick<ImpositionPlan, 'sheetW' | 'sheetH' | 'sheets'>): { w: number; h: number } {
  const placed = plan.sheets[0]?.placed ?? [];
  if (!placed.length) return { w: 0, h: 0 };
  const x0 = Math.min(...placed.map((p) => p.x));
  const x1 = Math.max(...placed.map((p) => p.x + p.w));
  const y0 = Math.min(...placed.map((p) => p.y));
  const y1 = Math.max(...placed.map((p) => p.y + p.h));
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  return { w: clamp((x1 - x0) / plan.sheetW), h: clamp((y1 - y0) / plan.sheetH) };
}

/** The smallest sensible page: its short side, in mm. */
export const MIN_SHORT_SIDE = 45;

/** A page with the proportions and orientation of `page` and a long side of `long` mm (A sizes snap to their exact millimetres). */
export function scaledPage(page: { w: number; h: number }, long: number): { w: number; h: number } {
  const k = Math.min(page.w, page.h) / Math.max(page.w, page.h);
  let short = Math.round(long * k);
  if (Math.abs(1 / k - Math.SQRT2) / Math.SQRT2 < 0.006) short = A_SIZES.find((a) => a.l === long)?.s ?? short;
  return page.w > page.h ? { w: long, h: short } : { w: short, h: long };
}

/**
 * Every page size with the proportions of `page` that prints on this paper, smallest first:
 * one per millimetre of the long side (coarser on very large paper), from a short side of
 * 45 mm (or the page's own, when smaller) to the largest that fits. Sizes between the largest
 * trimmed page and the pages that fill the sheet exactly do not print, so they are left out.
 */
export function sizeSteps(page: { w: number; h: number }, id: TechniqueId, sheet: SheetChoice, paper: PaperSpec, base?: Production, pages?: number): { w: number; h: number }[] {
  if (id === 'lab' || page.w < 1 || page.h < 1) return [];
  const long = Math.max(page.w, page.h);
  const k = Math.min(page.w, page.h) / long;
  const max = maxDesignSize(page, id, sheet, paper, base, pages);
  if (!max) return [];
  // The search for the largest page rounds down: a page filling the sheet exactly can be a millimetre larger.
  const maxL = Math.max(max.w, max.h) + 2;
  const minL = Math.max(20, Math.min(Math.ceil(MIN_SHORT_SIDE / k), Math.round(long), maxL));
  const step = Math.max(1, Math.ceil((maxL - minL) / 400));
  const longs: number[] = [];
  for (let L = minL; L < maxL; L += step) longs.push(L);
  longs.push(maxL);
  const t = technique(id);
  const env = fitEnv(id, sheet, paper, base ?? defaultProduction());
  return longs.map((L) => scaledPage(page, L)).filter((p) => !!fitCore(p, t, env, pages, 1));
}

// ------------------------------------------------------------ sizes for a design on a paper

export interface SizeCard {
  w: number;
  h: number;
  /** "Fills the sheet", "Largest 3:2", "Same as A6"... */
  note: string;
  kind: 'fill' | 'largest' | 'standard';
  /** The fit with as many copies as fit on one sheet. */
  fit: TechniqueFit;
}

/** Standard page sizes worth offering when they fit: short side, long side. */
const STANDARD_SIZES: { s: number; l: number; name: string }[] = [
  { s: 74, l: 105, name: 'A7' },
  { s: 105, l: 148, name: 'A6' },
  { s: 148, l: 210, name: 'A5' },
  { s: 210, l: 297, name: 'A4' },
  { s: 100, l: 150, name: '10 × 15 photo' },
  { s: 130, l: 180, name: '13 × 18 photo' },
  { s: 150, l: 200, name: '15 × 20' },
  { s: 200, l: 250, name: '20 × 25' },
  { s: 100, l: 100, name: 'Square' },
  { s: 150, l: 150, name: 'Square' },
  { s: 200, l: 200, name: 'Square' },
  { s: 210, l: 210, name: 'Square' },
];

export type PageOrientation = Orientation | 'square';

function oriented(short: number, long: number, o: PageOrientation): { w: number; h: number } {
  if (o === 'square') return { w: short, h: short };
  return o === 'landscape' ? { w: long, h: short } : { w: short, h: long };
}

function orientationOf(w: number, h: number): PageOrientation {
  return Math.abs(w - h) < 1 ? 'square' : w > h ? 'landscape' : 'portrait';
}

export function pageOrientation(w: number, h: number): PageOrientation {
  return orientationOf(w, h);
}

/**
 * Page sizes for a design on a paper, in one orientation: the sizes that fill the sheet
 * exactly (one, two or four pieces per sheet), the largest page of each common shape, and
 * standard sizes that fit. Each says how many pieces fit on one sheet.
 */
export function sizesForSheet(id: TechniqueId, sheet: SheetChoice, paper: PaperSpec, o: PageOrientation, base?: Production, pages?: number): SizeCard[] {
  const t = technique(id);
  if (id === 'lab') return [];
  const fitMax = (w: number, h: number) => fitOnSheet({ w, h }, id, sheet, paper, base, pages, 64);
  const out: SizeCard[] = [];
  const add = (w: number, h: number, note: string, kind: SizeCard['kind']) => {
    if (w < 30 || h < 30) return;
    if (orientationOf(w, h) !== o) return;
    if (out.some((c) => Math.abs(c.w - w) < 2 && Math.abs(c.h - h) < 2)) return;
    const fit = fitMax(w, h);
    if (fit.sheet) out.push({ w, h, note, kind, fit });
  };
  // Pieces that tile the sheet: the piece's size per page, from a plan at 100 × 100 mm pages.
  if (t.structure !== 'accordion' && t.structure !== 'flag') {
    const unit = planOn({ ...withTechnique(defaultProduction(), id), sheet: sheetOf(sheet), printerMarginMm: 0, marks: { crop: false, fold: false, labels: false } }, 100, 100, 0, t, pages);
    const f = unit.forms[0];
    if (f) {
      const kw = f.w / 100;
      const kh = f.h / 100;
      const S = Math.min(sheet.widthMm, sheet.heightMm);
      const L = Math.max(sheet.widthMm, sheet.heightMm);
      for (const [cols, rows] of [
        [1, 1],
        [2, 1],
        [1, 2],
        [2, 2],
      ])
        for (const [sw, sh] of [
          [S, L],
          [L, S],
        ]) {
          const w = Math.floor(sw / cols / kw);
          const h = Math.floor(sh / rows / kh);
          const fit = fitMax(w, h);
          // Sensible pages only: not skinny strips, not stamps.
          if (Math.max(w, h) / Math.min(w, h) > 2.05 || Math.min(w, h) < 45) continue;
          if (fit.mode === 'exact' && fit.perSheet === cols * rows) add(w, h, fit.perSheet === 1 ? `Fills the ${sheetName(sheet)} sheet` : `${fit.perSheet} per ${sheetName(sheet)} sheet, no trimming`, 'fill');
        }
    }
  }
  // Largest page of each common shape.
  const shapes = o === 'square' ? SHAPES.filter((x) => x.id === '1:1') : SHAPES.filter((x) => x.id !== '1:1' && x.id !== '5:4');
  for (const shape of shapes) {
    const p = oriented(100, 100 * shape.ratio, o);
    const max = maxDesignSize(p, id, sheet, paper, base, pages);
    if (max) add(max.w, max.h, o === 'square' ? 'Largest square' : `Largest ${shape.id === 'A' ? 'A shape' : shape.label}`, 'largest');
  }
  // Standard sizes that fit.
  for (const std of STANDARD_SIZES) {
    if ((std.s === std.l) !== (o === 'square')) continue;
    const { w, h } = oriented(std.s, std.l, o);
    add(w, h, std.name.startsWith('A') ? `Same as ${std.name}` : std.name, 'standard');
  }
  const rank = { fill: 0, largest: 1, standard: 2 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || b.w * b.h - a.w * a.h);
}

/** One sentence on how the sheets are printed and made into pages. */
export function describeFit(fit: TechniqueFit, t: Technique): string {
  if (fit.mode === 'lab') return 'The lab prints and binds it: you export page files with bleed.';
  if (!fit.sheet) return fit.reason ?? '';
  const sheet = sheetName(fit.sheet);
  const sides = fit.production.sides === 'double' ? 'both sides' : 'one side';
  const n = fit.plan ? Math.min(fit.perSheet, fit.plan.forms.length * fit.production.copies) : fit.perSheet;
  const split = n === 2 ? ', two per sheet: cut each sheet in half' : n > 2 ? `, ${n} per sheet: cut each sheet into ${n}` : '';
  const k = fit.production.copies;
  const end = fit.mode === 'exact' ? '. No trimming.' : ', then trimmed along the crop marks.';
  const copies = k > 1 ? ` Each piece is printed ${k} times, to make ${k} books.` : '';
  switch (t.structure) {
    case 'zine-grid':
      if (k > 1) return `One ${sheet} sheet printed on ${sides} carries ${k} zines: cut ${k === 2 ? 'it in half' : `it into ${k}`}${fit.mode === 'exact' ? '' : ' along the crop marks'}, then fold${t.id === 'mini-zine-8' ? ' and cut' : ''} each one.`;
      return `One ${sheet} sheet printed on ${sides}, folded${t.id === 'mini-zine-8' ? ' and cut once' : ''} into the zine${fit.mode === 'exact' ? '. No trimming.' : ' after trimming along the crop marks.'}`;
    case 'folio-sections':
      return `${sheet} sheets printed on both sides and folded in half${split}${end}${copies}`;
    case 'fore-edge-fold':
    case 'spread-sheets':
      return `${sheet} sheets printed on one side and folded in half${split}${end}${copies}`;
    case 'accordion':
    case 'flag':
      return `${sheet} sheets printed on ${sides}, folded into ${t.structure === 'flag' ? 'a spine and flags' : 'a strip'}${end}${copies}`;
    default:
      return `${sheet} sheets printed on ${sides}${split}${end}${copies}`;
  }
}

// ------------------------------------------------------------ page counts and other rules

export interface BookRules {
  /** Pages come in steps of this many. */
  step: number;
  min: number;
  max: number | null;
  /** The technique has exactly this many pages. */
  fixed: number | null;
  /** A photo may run across the centre of a spread. */
  crossFold: boolean;
}

export function bookRules(project: Pick<Project, 'production' | 'format'>): BookRules {
  const t = technique(project.production.techniqueId);
  if (t.fixedPages) return { step: t.fixedPages, min: t.fixedPages, max: t.fixedPages, fixed: t.fixedPages, crossFold: false };
  const step = t.id === 'lab' ? 2 : Math.max(2, t.pageMultiple);
  const max = t.id === 'saddle' ? 4 * maxSaddleSheets(project.production.paper) : null;
  const crossFold = t.id === 'lab' ? project.format.binding === 'spreads' : t.structure === 'spread-sheets' || t.structure === 'accordion';
  return { step, min: Math.max(step, t.id === 'lab' ? 4 : step), max, fixed: null, crossFold };
}

/** Rounds a wanted page count to what the technique allows. */
export function allowedPages(rules: BookRules, wanted: number): number {
  if (rules.fixed) return rules.fixed;
  let n = Math.max(rules.min, Math.ceil(wanted / rules.step) * rules.step);
  if (rules.max) n = Math.min(n, Math.floor(rules.max / rules.step) * rules.step);
  return n;
}

/** Problems in an album's current settings that the guided step can fix (older or hand-tuned albums). */
export function bookProblem(project: Project): string | null {
  const prod = project.production;
  if (prod.techniqueId === 'lab') return null;
  const plan = impose({ pageCount: bookPages(project).pages.length, trimW: project.format.widthMm, trimH: project.format.heightMm, bleed: project.format.bleedMm, prod });
  if (!plan.fits) return `The pages (${cm(project.format.widthMm)} × ${cm(project.format.heightMm)} cm) do not fit on ${prod.sheet.presetId ?? 'the chosen sheet'}${prod.scale !== 1 ? ` printed at ${Math.round(prod.scale * 100)} %` : ''} with this technique.`;
  const p = paperProblem(prod.paper, technique(prod.techniqueId));
  if (p) return `${prod.paper.name} ${p}.`;
  return null;
}

// ------------------------------------------------------------ applying a choice

export interface BookChoice {
  w: number;
  h: number;
  techniqueId: TechniqueId;
  paper: PaperSpec;
  /** The paper in the printer. Defaults to the album's current sheet. */
  sheet?: SheetChoice;
  /** Copies of each piece to print (capped at what fits on one sheet). Defaults to the current setting. */
  copies?: number;
  /** Wanted page count; rounded to what the technique allows. Defaults to the current count. */
  pages?: number;
}

/**
 * Applies a guided choice to the album: page size, derived print settings, page count.
 * Returns the fit used, and how many pages with content were kept beyond the wanted count.
 */
export function applyBook(project: Project, choice: BookChoice, customs: CustomLayout[] = []): { fit: TechniqueFit; kept: number; pages: number } {
  const size = { w: choice.w, h: choice.h };
  const sheet = choice.sheet ?? project.production.sheet;
  const copies = choice.copies ?? project.production.copies ?? 1;
  const fitWith = (pages?: number) => fitOnSheet(size, choice.techniqueId, sheet, choice.paper, project.production, pages, copies);
  const first = fitWith();
  const rules = bookRules({ production: first.production, format: project.format });
  // Some structures grow with the page count (a flag book's spine): drop pages until it fits.
  let pages = allowedPages(rules, choice.pages ?? bookPages(project).pages.length);
  let fit = fitWith(pages);
  while (!fit.ok && !rules.fixed && pages - rules.step >= rules.min) {
    pages -= rules.step;
    fit = fitWith(pages);
  }
  if (!fit.ok) throw new Error(fit.reason ?? 'This combination does not work');
  project.format = { ...project.format, widthMm: choice.w, heightMm: choice.h, presetId: presetFor(choice.w, choice.h), bleedMm: fit.bleedMm };
  // A lab book keeps the paper chosen for printing at home, should the album become one later.
  project.production = { ...fit.production, sheet: fit.mode === 'lab' ? project.production.sheet : fit.production.sheet, preview: project.production.preview };
  const kept = Math.max(0, setBookPageCount(project, pages));
  if (project.production.autoSpine && isDiy(project.production)) project.format.spineMm = spineWidthMm(project.production, bookPages(project).pages.length);
  reflowProject(project, customs);
  return { fit, kept, pages };
}
