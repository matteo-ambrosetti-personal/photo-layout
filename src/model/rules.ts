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

// ------------------------------------------------------------ does it fit, and on which sheet?

/** Sheets the guide may choose, smallest first: home printers, then copy shops. */
export const GUIDED_SHEETS: SheetPreset[] = ['A4', 'A3', 'SRA3', 'A3+'].map((id) => SHEET_SIZES.find((s) => s.presetId === id)!);

const LAB_BLEED = 3;
const TRIM_MARGIN = 5;

export interface TechniqueFit {
  ok: boolean;
  /**
   * lab: no sheet to plan. exact: the pages fill the sheet, so folding (and any cuts along
   * the folds) is all that is needed. trim: printed with bleed and crop marks, then cut to size.
   */
  mode: 'lab' | 'exact' | 'trim';
  sheet: SheetPreset | null;
  /** Forms (folded sheets, leaves, strips) per printed sheet. */
  perSheet: number;
  production: Production;
  bleedMm: number;
  /** Why it does not work at this size or with this paper. */
  reason?: string;
  /** Largest page of the same proportions that works (on the largest sheet). */
  maxPage?: { w: number; h: number };
}

function samplePages(t: Technique): number {
  return t.fixedPages ?? Math.max(8, t.pageMultiple * 2);
}

function planOn(prod: Production, w: number, h: number, bleed: number, t: Technique, pages?: number): ImpositionPlan {
  return impose({ pageCount: pages ?? samplePages(t), trimW: w, trimH: h, bleed, prod });
}

/**
 * Print settings for a technique at a page size. Tries the smallest sheet first, and on each
 * sheet prefers pages that fill it exactly (fold only) over printing larger and trimming.
 */
export function fitTechnique(page: { w: number; h: number }, id: TechniqueId, paper: PaperSpec, base: Production = defaultProduction(), pages?: number): TechniqueFit {
  const t = technique(id);
  const start: Production = { ...withTechnique({ ...base, paper: { ...paper } }, id), scale: 1, nUpCols: 0, nUpRows: 0, cutAndStack: false };
  // Double-sided only where the structure needs it: simpler to print, and one-sided paper works.
  start.sides = t.sides === 'both' && paper.sides === 'both' ? 'double' : 'single';
  if (id === 'lab') {
    const production: Production = { ...start, sides: 'double', marks: { crop: true, fold: true, labels: true }, printerMarginMm: TRIM_MARGIN };
    return { ok: true, mode: 'lab', sheet: null, perSheet: 0, production, bleedMm: LAB_BLEED };
  }
  const paperIssue = paperProblem(paper, t);
  for (const sheet of GUIDED_SHEETS) {
    const exact: Production = { ...start, sheet: { presetId: sheet.presetId, widthMm: sheet.widthMm, heightMm: sheet.heightMm }, printerMarginMm: 0, marks: { crop: false, fold: false, labels: false } };
    const pe = planOn(exact, page.w, page.h, 0, t, pages);
    const used = pe.forms.length ? pe.cols * pe.rows * Math.max(...pe.forms.map((f) => f.w * f.h)) : 0;
    // A one-sheet zine is one form: it must fill the sheet by itself.
    const filled = t.structure === 'zine-grid' ? pe.cols * pe.rows === 1 : true;
    if (pe.fits && filled && used >= 0.97 * sheet.widthMm * sheet.heightMm)
      return { ok: !paperIssue, mode: 'exact', sheet, perSheet: pe.cols * pe.rows, production: exact, bleedMm: 0, reason: paperIssue ? `This paper ${paperIssue}.` : undefined };
    const trim: Production = { ...start, sheet: { presetId: sheet.presetId, widthMm: sheet.widthMm, heightMm: sheet.heightMm }, printerMarginMm: TRIM_MARGIN, marks: { crop: true, fold: true, labels: true } };
    const pt = planOn(trim, page.w, page.h, LAB_BLEED, t, pages);
    if (pt.fits) return { ok: !paperIssue, mode: 'trim', sheet, perSheet: pt.cols * pt.rows, production: trim, bleedMm: LAB_BLEED, reason: paperIssue ? `This paper ${paperIssue}.` : undefined };
  }
  const largest = GUIDED_SHEETS[GUIDED_SHEETS.length - 1];
  const trim: Production = { ...start, sheet: { presetId: largest.presetId, widthMm: largest.widthMm, heightMm: largest.heightMm }, printerMarginMm: TRIM_MARGIN, marks: { crop: true, fold: true, labels: true } };
  // Largest page of the same proportions that fits: binary search on the scale.
  const fitsAt = (k: number) => planOn(trim, page.w * k, page.h * k, LAB_BLEED, t, pages).fits;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (fitsAt(mid)) lo = mid;
    else hi = mid;
  }
  const maxPage = lo > 0.05 ? { w: Math.floor(page.w * lo), h: Math.floor(page.h * lo) } : undefined;
  const what = t.structure === 'zine-grid' ? `${t.fixedPages} pages share one sheet` : t.structure === 'folio-sections' || t.structure === 'fore-edge-fold' || t.structure === 'spread-sheets' ? 'two pages share each sheet' : t.structure === 'flag' ? 'the folded spine is three pages tall' : t.structure === 'accordion' ? 'the strip is printed on sheets' : 'each page is printed on a sheet';
  const many = t.structure === 'flag' && pages ? ` with ${pages} pages` : '';
  const reason = maxPage ? `Too big${many}: ${what}, so pages can be at most ${cm(maxPage.w)} × ${cm(maxPage.h)} cm (on ${largest.presetId}).` : 'Too big for the sheets a printer takes.';
  return { ok: false, mode: 'trim', sheet: null, perSheet: 0, production: trim, bleedMm: LAB_BLEED, reason, maxPage };
}

/** Sizes of the same shape that work with the technique, largest first. */
export function sizesThatFit(shape: ShapeId, orientation: Orientation, id: TechniqueId, paper: PaperSpec): SizeOption[] {
  return sizeCandidates(shape, orientation)
    .filter((s) => fitTechnique(s, id, paper).sheet)
    .reverse();
}

/** One sentence on how the sheets are printed and made into pages. */
export function describeFit(fit: TechniqueFit, t: Technique): string {
  if (fit.mode === 'lab') return 'The lab prints and binds it: you export page files with bleed.';
  if (!fit.sheet) return fit.reason ?? '';
  const sheet = fit.sheet.presetId;
  const sides = fit.production.sides === 'double' ? 'both sides' : 'one side';
  const n = fit.perSheet;
  const split = n === 2 ? ', two per sheet: cut each sheet in half' : n > 2 ? `, ${n} per sheet: cut each sheet into ${n}` : '';
  const end = fit.mode === 'exact' ? '. No trimming.' : ', then trimmed along the crop marks.';
  switch (t.structure) {
    case 'zine-grid':
      return `One ${sheet} sheet printed on ${sides}, folded${t.id === 'mini-zine-8' ? ' and cut once' : ''} into the zine${fit.mode === 'exact' ? '. No trimming.' : ' after trimming along the crop marks.'}`;
    case 'folio-sections':
      return `${sheet} sheets printed on both sides and folded in half${split}${end}`;
    case 'fore-edge-fold':
    case 'spread-sheets':
      return `${sheet} sheets printed on one side and folded in half${split}${end}`;
    case 'accordion':
    case 'flag':
      return `${sheet} sheets printed on ${sides}, folded into ${t.structure === 'flag' ? 'a spine and flags' : 'a strip'}${end}`;
    default:
      return `${sheet} sheets printed on ${sides}${split}${end}`;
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
  if (!plan.fits) return `The pages (${cm(project.format.widthMm)} × ${cm(project.format.heightMm)} cm) do not fit on ${prod.sheet.presetId ?? 'the chosen sheet'} with this technique.`;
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
  /** Wanted page count; rounded to what the technique allows. Defaults to the current count. */
  pages?: number;
}

/**
 * Applies a guided choice to the album: page size, derived print settings, page count.
 * Returns the fit used, and how many pages with content were kept beyond the wanted count.
 */
export function applyBook(project: Project, choice: BookChoice, customs: CustomLayout[] = []): { fit: TechniqueFit; kept: number; pages: number } {
  const size = { w: choice.w, h: choice.h };
  const first = fitTechnique(size, choice.techniqueId, choice.paper, project.production);
  const rules = bookRules({ production: first.production, format: project.format });
  // Some structures grow with the page count (a flag book's spine): drop pages until it fits.
  let pages = allowedPages(rules, choice.pages ?? bookPages(project).pages.length);
  let fit = fitTechnique(size, choice.techniqueId, choice.paper, project.production, pages);
  while (!fit.ok && !rules.fixed && pages - rules.step >= rules.min) {
    pages -= rules.step;
    fit = fitTechnique(size, choice.techniqueId, choice.paper, project.production, pages);
  }
  if (!fit.ok) throw new Error(fit.reason ?? 'This combination does not work');
  project.format = { ...project.format, widthMm: choice.w, heightMm: choice.h, presetId: presetFor(choice.w, choice.h), bleedMm: fit.bleedMm };
  project.production = { ...fit.production, preview: project.production.preview };
  const kept = Math.max(0, setBookPageCount(project, pages));
  if (project.production.autoSpine && isDiy(project.production)) project.format.spineMm = spineWidthMm(project.production, bookPages(project).pages.length);
  reflowProject(project, customs);
  return { fit, kept, pages };
}
