import type { PaperSpec, Production, SheetSize } from './types';
import { technique } from './techniques';

/**
 * Papers, printed sheet sizes and the calculations that depend on them
 * (creep, spine width, how many sheets can be folded together).
 * Paper values are typical; measuring the caliper gives better results.
 */

export const PAPERS: PaperSpec[] = [
  { id: 'office-80', name: 'Office copy paper 80 gsm', gsm: 80, caliperMm: 0.1, finish: 'uncoated', tone: '#f7f7f4', texture: 'smooth', sides: 'both', notes: 'Cheap and easy to fold: ideal for folding dummies.' },
  { id: 'cream-100', name: 'Cream book paper 100 gsm', gsm: 100, caliperMm: 0.13, finish: 'uncoated', tone: '#f3ead6', texture: 'smooth', sides: 'both', notes: 'Warm book feel; some show-through with dark photos.' },
  { id: 'uncoated-120', name: 'Uncoated offset 120 gsm', gsm: 120, caliperMm: 0.14, finish: 'uncoated', tone: '#f5f3ec', texture: 'smooth', sides: 'both', notes: 'Natural look, softer blacks.' },
  { id: 'silk-150', name: 'Silk coated 150 gsm', gsm: 150, caliperMm: 0.13, finish: 'satin', tone: '#fafaf8', texture: 'none', sides: 'both', notes: 'Common copy-shop paper for photos.' },
  { id: 'matte-170', name: 'Matte coated 170 gsm', gsm: 170, caliperMm: 0.16, finish: 'matte', tone: '#f8f8f6', texture: 'none', sides: 'both', notes: 'Score before folding to avoid cracking.' },
  { id: 'gloss-170', name: 'Gloss coated 170 gsm', gsm: 170, caliperMm: 0.15, finish: 'gloss', tone: '#fbfbfb', texture: 'none', sides: 'both', notes: 'Punchy colours. Glue adheres poorly; coating cracks on folds unless scored.' },
  { id: 'inkjet-matte-duo-230', name: 'Double-sided matte inkjet 230 gsm', gsm: 230, caliperMm: 0.25, finish: 'matte', tone: '#f6f6f2', texture: 'smooth', sides: 'both', notes: 'Inkjet paper coated on both sides for books.' },
  { id: 'fineart-duo-220', name: 'Smooth fine art matte, double-sided 220 gsm', gsm: 220, caliperMm: 0.3, finish: 'matte', tone: '#f4f1e8', texture: 'smooth', sides: 'both', notes: 'Cotton feel, printable on both sides.' },
  { id: 'lustre-260', name: 'Lustre photo paper (RC) 260 gsm', gsm: 260, caliperMm: 0.26, finish: 'lustre', tone: '#fbfbfa', texture: 'none', sides: 'one', notes: 'One-sided: use Japanese fold, drum leaf or back-to-back mounting.' },
  { id: 'baryta-315', name: 'Baryta gloss 315 gsm', gsm: 315, caliperMm: 0.33, finish: 'gloss', tone: '#f8f6f1', texture: 'fibre', sides: 'one', notes: 'Darkroom look. One-sided, stiff: score before folding.' },
  { id: 'cotton-rag-300', name: 'Textured cotton rag 300 gsm', gsm: 300, caliperMm: 0.45, finish: 'textured', tone: '#f3efe5', texture: 'watercolour', sides: 'one', notes: 'Fine art texture, one-sided. Too thick for nested folding.' },
  { id: 'washi-40', name: 'Japanese washi 40 gsm', gsm: 40, caliperMm: 0.08, finish: 'uncoated', tone: '#f1eadc', texture: 'washi', sides: 'one', notes: 'Translucent; traditionally printed on one side and folded (Japanese fold).' },
  { id: 'kraft-120', name: 'Kraft 120 gsm', gsm: 120, caliperMm: 0.16, finish: 'uncoated', tone: '#c8a47c', texture: 'fibre', sides: 'both', notes: 'Brown paper: photos print darker and warmer.' },
  { id: 'cardstock-300', name: 'Cardstock 300 gsm (covers)', gsm: 300, caliperMm: 0.38, finish: 'uncoated', tone: '#f5f3ee', texture: 'felt', sides: 'both', notes: 'For covers and accordion spines. Score before folding.' },
];

export function paperById(id: string): PaperSpec | undefined {
  return PAPERS.find((p) => p.id === id);
}

export interface SheetPreset extends SheetSize {
  presetId: string;
  name: string;
}

const IN = 25.4;
export const SHEET_SIZES: SheetPreset[] = [
  { presetId: 'A5', name: 'A5', widthMm: 148, heightMm: 210 },
  { presetId: 'A4', name: 'A4', widthMm: 210, heightMm: 297 },
  { presetId: 'A3', name: 'A3', widthMm: 297, heightMm: 420 },
  { presetId: 'A3+', name: 'A3+ / Super B (329 × 483)', widthMm: 329, heightMm: 483 },
  { presetId: 'SRA3', name: 'SRA3 (320 × 450)', widthMm: 320, heightMm: 450 },
  { presetId: 'Letter', name: 'US Letter', widthMm: 8.5 * IN, heightMm: 11 * IN },
  { presetId: 'Legal', name: 'US Legal', widthMm: 8.5 * IN, heightMm: 14 * IN },
  { presetId: 'Tabloid', name: 'Tabloid 11 × 17 in', widthMm: 11 * IN, heightMm: 17 * IN },
  { presetId: '12x18', name: '12 × 18 in', widthMm: 12 * IN, heightMm: 18 * IN },
  { presetId: '13x19', name: '13 × 19 in', widthMm: 13 * IN, heightMm: 19 * IN },
];

export function defaultProduction(): Production {
  return {
    techniqueId: 'lab',
    variant: null,
    paper: { ...paperById('silk-150')! },
    coverPaper: { ...paperById('cardstock-300')! },
    sides: 'double',
    singleSided: 'mount',
    sheet: { presetId: 'A3', widthMm: 297, heightMm: 420 },
    printerMarginMm: 5,
    bindingMarginMm: null,
    numbering: 'spread-first',
    sheetsPerSignature: 4,
    creep: { mode: 'auto', manualMm: 0.2, factor: 1.2 },
    nUpCols: 0,
    nUpRows: 0,
    cutAndStack: false,
    copies: 1,
    marks: { crop: true, fold: true, labels: true },
    duplex: 'printer',
    backOffsetMm: { x: 0, y: 0 },
    reverseBacks: false,
    scale: 1,
    colour: { mode: 'rgb', profileId: null, intent: 'relative', pdfx: 'x4' },
    sewingStations: 4,
    autoSpine: true,
    accordionTabMm: 12,
    preview: false,
  };
}

/** Applies a technique's defaults (numbering, sides, variant) when it is chosen. */
export function withTechnique(p: Production, id: Production['techniqueId']): Production {
  const t = technique(id);
  return {
    ...p,
    techniqueId: id,
    variant: t.variants?.[0]?.id ?? null,
    numbering: t.numbering,
    bindingMarginMm: null,
    sides: t.sides === 'one' ? 'single' : t.sides === 'both' ? 'double' : p.paper.sides === 'one' ? 'single' : p.sides,
    sheetsPerSignature: t.id === 'signatures' ? recommendedSheetsPerFold(p.paper) : p.sheetsPerSignature,
    // Page shifts belong to one way of folding: another design starts without them.
    pageShiftMm: id === p.techniqueId ? p.pageShiftMm : undefined,
  };
}

export function isDiy(p: Production): boolean {
  return p.techniqueId !== 'lab';
}

export function bindingMarginMm(p: Production): number {
  return p.bindingMarginMm ?? technique(p.techniqueId).bindingMarginMm;
}

/** Shift applied per nested sheet to compensate creep (mm). */
export function creepPerSheetMm(p: Production): number {
  if (p.creep.mode === 'off') return 0;
  if (p.creep.mode === 'manual') return p.creep.manualMm;
  return p.paper.caliperMm * p.creep.factor;
}

/** Sheets that fold comfortably together in one section. */
export function recommendedSheetsPerFold(paper: PaperSpec): number {
  return Math.max(1, Math.min(8, Math.round(0.9 / paper.caliperMm)));
}

/** Upper limit for a single stapled or sewn section. */
export function maxSaddleSheets(paper: PaperSpec): number {
  return Math.max(1, Math.floor(2.4 / paper.caliperMm));
}

/** Thickness of the text block, for the cover spine. */
export function spineWidthMm(p: Production, pageCount: number, sections = 1): number {
  const t = technique(p.techniqueId);
  const leaves = Math.ceil(pageCount / 2);
  const block = leaves * t.layersPerLeaf * p.paper.caliperMm;
  const allowance = t.structure === 'folio-sections' ? t.spineAllowanceMm * sections : t.spineAllowanceMm;
  return Math.round((block + allowance + 2 * p.coverPaper.caliperMm) * 10) / 10;
}

/** Does the chosen paper/technique combination need special handling? */
export function sidesConflict(p: Production): string | null {
  const t = technique(p.techniqueId);
  if (t.sides === 'both' && (p.paper.sides === 'one' || p.sides === 'single'))
    return p.singleSided === 'mount'
      ? `${p.paper.name} prints on one side only: each leaf will be printed as two sheets to glue back to back.`
      : `${p.paper.name} prints on one side only: every other page will be left blank.`;
  if (p.sides === 'double' && p.paper.sides === 'one') return `${p.paper.name} cannot be printed on both sides.`;
  return null;
}

export function needsScoring(paper: PaperSpec): boolean {
  return paper.gsm > 200 || paper.finish === 'gloss' || paper.finish === 'satin' || paper.finish === 'matte';
}
