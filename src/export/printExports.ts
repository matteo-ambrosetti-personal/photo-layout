import { zlibSync } from 'fflate';
import type { Photo, Project } from '../model/types';
import { bookPages, type BookPage } from '../model/bookPages';
import { technique } from '../model/techniques';
import { creepPerSheetMm, spineWidthMm } from '../model/production';
import { impose, type ImpositionPlan, type Mark, type Side, type Slot } from './imposition';
import { buildRenderSpec, pageViewport, type RenderSpec } from './renderSpec';
import { PdfWriter, type ComposedPage, type PdfLine, type PdfMask, type PdfOptions, type PlacedImage } from './pdfWriter';
import { openOutput, renderPool, sourcesFor, type ExportResult } from './exportJob';
import { absoluteFonts } from '../ui/fonts';
import { exportFonts } from '../ui/localFonts';
import type { FontDef } from '../ui/fonts-registry';
import { safeName } from './archive';
import type { RenderPiece } from './render.worker';
import { loadCmykSetup } from './cmyk/profiles';

/**
 * Print exports for DIY binding: imposed sheets (with marks, creep and
 * labels), single pages for online printers, folding dummies, hole templates
 * and a duplex alignment test, plus PRINT-INSTRUCTIONS.txt.
 */

export interface PrintExportOptions {
  kind: 'imposed' | 'pages' | 'dummy' | 'templates' | 'shift-test';
  dpi: number;
  quality: number;
  folder: FileSystemDirectoryHandle | null;
  onProgress(done: number, total: number, label: string): void;
  signal?: AbortSignal;
}

const PT = 72 / 25.4;

export function planFor(project: Project): ImpositionPlan {
  const map = bookPages(project);
  return impose({ pageCount: map.pages.length, trimW: project.format.widthMm, trimH: project.format.heightMm, bleed: project.format.bleedMm, prod: project.production });
}

/** Where a book page lands on the printed sheets: sheet index and side. */
export function locatePage(plan: ImpositionPlan, page: number): { sheet: number; back: boolean } | null {
  for (const [i, sh] of plan.sheets.entries()) {
    if (sh.front.slots.some((s) => s.kind === 'page' && s.page === page)) return { sheet: i, back: false };
    if (sh.back?.slots.some((s) => s.kind === 'page' && s.page === page)) return { sheet: i, back: true };
  }
  return null;
}

export async function pdfOptions(project: Project): Promise<Partial<PdfOptions>> {
  const c = project.production.colour;
  if (c.mode === 'cmyk') {
    const setup = await loadCmykSetup(c.profileId);
    return { colour: 'cmyk', cmykProfile: setup.profile, profileName: setup.name, pdfx: c.pdfx, deflate: (d) => zlibSync(d) };
  }
  return { colour: 'rgb', pdfx: 'x4', deflate: (d) => zlibSync(d) };
}

// ------------------------------------------------------------ page rendering

class PageRenderer {
  // The album's fonts, plus Inter for the page numbers of the folding dummy.
  private fonts: Promise<FontDef[]> | null = null;
  private map: ReturnType<typeof bookPages>;
  constructor(
    private project: Project,
    private photos: Record<string, Photo>,
    private dpi: number,
    private quality: number,
    private dummy: boolean,
    private cmyk: { profileId: string; intent: 'relative' | 'perceptual'; profile: Uint8Array } | null,
  ) {
    this.map = bookPages(project);
  }

  page(n: number): BookPage | undefined {
    return this.map.pages.find((p) => p.number === n);
  }

  async render(n: number, spine: Slot['spine']): Promise<RenderPiece> {
    const page = this.page(n);
    const { format } = this.project;
    // Loaded first: the text is measured on this thread while the spec is built.
    this.fonts ??= exportFonts(this.project).then((f) => (f.some((x) => x.family === 'Inter') ? f : [...f, ...absoluteFonts(['Inter'])]));
    const fonts = await this.fonts;
    let spec: RenderSpec;
    let sources = {};
    if (this.dummy || !page) {
      spec = dummySpec(format.widthMm, format.heightMm, format.bleedMm, this.dpi, page ? n : null, spine);
    } else {
      const sheet = this.project.sheets[page.sheetIndex];
      spec = buildRenderSpec(format, sheet, this.photos, { dpi: this.dpi, includeBleed: true, splitSpreads: false, viewportMm: pageViewport(format, sheet, page.half) });
      sources = await sourcesFor(sheet, this.photos, false, new Set(spec.images.map((i) => i.photoId)));
    }
    const [piece] = await renderPool().run({ spec, sources, quality: this.quality, fonts, cmyk: this.cmyk ?? undefined });
    return piece;
  }
}

/** A white page with a big page number, a spine bar and a "top" arrow, for folding dummies. */
export function dummySpec(W: number, H: number, b: number, dpi: number, page: number | null, spine: Slot['spine']): RenderSpec {
  const k = dpi / 25.4;
  const w = (W + 2 * b) * k;
  const h = (H + 2 * b) * k;
  const bar = 4 * k;
  const backgrounds: RenderSpec['backgrounds'] = [{ box: { x: 0, y: 0, w, h }, color: '#ffffff' }];
  if (page !== null && spine) {
    const x0 = b * k;
    const y0 = b * k;
    const boxes = { left: { x: x0, y: y0, w: bar, h: H * k }, right: { x: x0 + W * k - bar, y: y0, w: bar, h: H * k }, top: { x: x0, y: y0, w: W * k, h: bar }, bottom: { x: x0, y: y0 + H * k - bar, w: W * k, h: bar } };
    backgrounds.push({ box: boxes[spine], color: '#9cc0ff' });
  }
  const big = Math.min(W, H) * 0.35 * k;
  const small = Math.min(W, H) * 0.06 * k;
  const texts: RenderSpec['texts'] = [
    { box: { x: 0, y: h / 2 - big * 0.65, w, h: big * 1.3 }, rotation: 0, font: `700 ${big}px "Inter"`, fontPx: big, lineHeightPx: big * 1.25, color: page === null ? '#bbbbbb' : '#333333', align: 'center', lines: [page === null ? 'blank' : String(page)] },
    { box: { x: 0, y: b * k + small * 0.5, w, h: small * 1.4 }, rotation: 0, font: `400 ${small}px "Inter"`, fontPx: small, lineHeightPx: small * 1.25, color: '#666666', align: 'center', lines: ['▲ top'] },
  ];
  if (page !== null && spine) texts.push({ box: { x: 0, y: h - b * k - small * 2, w, h: small * 1.4 }, rotation: 0, font: `400 ${small}px "Inter"`, fontPx: small, lineHeightPx: small * 1.25, color: '#5577aa', align: spine === 'left' ? 'left' : spine === 'right' ? 'right' : 'center', lines: [spine === 'left' ? '   ◀ spine' : spine === 'right' ? 'spine ▶   ' : 'spine'] });
  return { widthPx: Math.round(w), heightPx: Math.round(h), backgrounds, images: [], borders: [], shapes: [], texts, pieces: [{ suffix: '', box: { x: 0, y: 0, w: Math.round(w), h: Math.round(h) }, trim: { x: b * k, y: b * k, w: W * k, h: H * k } }] };
}

// ------------------------------------------------------------ marks and labels

const MARK_LINE: Record<Mark['kind'], Omit<PdfLine, 'x1' | 'y1' | 'x2' | 'y2'>> = {
  crop: { width: 0.25 },
  cut: { width: 0.35 },
  'fold-valley': { width: 0.3, dash: [3, 2] },
  'fold-mountain': { width: 0.3, dash: [4, 1.5, 1, 1.5] },
  slit: { width: 0.3, grey: 0.55 },
  glue: { width: 0.3, grey: 0.6 },
  staple: { width: 0.6 },
};

/** Renders a line of text into a 1-bit mask (placed as an image mask, so no fonts are needed in the PDF). */
export function textMask(text: string, heightMm: number, dpi = 600): { bits: Uint8Array; widthPx: number; heightPx: number; widthMm: number } {
  const hPx = Math.max(8, Math.round((heightMm / 25.4) * dpi));
  const font = `500 ${Math.round(hPx * 0.78)}px "Inter", sans-serif`;
  const probe = new OffscreenCanvas(10, 10).getContext('2d')!;
  probe.font = font;
  const wPx = Math.max(8, Math.ceil(probe.measureText(text).width) + 4);
  const c = new OffscreenCanvas(wPx, hPx);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, wPx, hPx);
  ctx.fillStyle = '#000';
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 2, hPx / 2);
  const data = ctx.getImageData(0, 0, wPx, hPx).data;
  const rowBytes = Math.ceil(wPx / 8);
  const bits = new Uint8Array(rowBytes * hPx);
  for (let y = 0; y < hPx; y++)
    for (let x = 0; x < wPx; x++) if (data[(y * wPx + x) * 4] < 128) bits[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
  return { bits, widthPx: wPx, heightPx: hPx, widthMm: (wPx / dpi) * 25.4 };
}

function maskAt(text: string, xMm: number, yTopMm: number, heightMm: number, sheetH: number): PdfMask {
  const m = textMask(text, heightMm);
  return { bits: m.bits, widthPx: m.widthPx, heightPx: m.heightPx, place: { x: xMm * PT, y: (sheetH - yTopMm - heightMm) * PT, w: m.widthMm * PT, h: heightMm * PT } };
}

const toPdfLine = (m: Mark, sheetH: number): PdfLine => ({ ...MARK_LINE[m.kind], x1: m.x1 * PT, y1: (sheetH - m.y1) * PT, x2: m.x2 * PT, y2: (sheetH - m.y2) * PT });

// ------------------------------------------------------------ composing a sheet side

async function composeSide(plan: ImpositionPlan, side: Side, label: string | null, project: Project, renderer: PageRenderer, onPage: () => void): Promise<ComposedPage> {
  const { sheetW: SW, sheetH: SH, scale } = plan;
  const b = project.format.bleedMm * scale;
  const images: PlacedImage[] = [];
  const lines: PdfLine[] = [];
  for (const s of side.slots) {
    if (s.kind === 'glue-tab') {
      // hatched glue area
      for (let x = 0; x < s.w + s.h; x += 3) lines.push({ x1: (s.x + Math.max(0, x - s.h)) * PT, y1: (SH - s.y - Math.min(s.h, x)) * PT, x2: (s.x + Math.min(s.w, x)) * PT, y2: (SH - s.y - Math.max(0, x - s.w)) * PT, width: 0.2, grey: 0.7 });
      continue;
    }
    if (s.kind === 'spine') {
      for (const [x1, y1, x2, y2] of [
        [s.x, s.y, s.x + s.w, s.y],
        [s.x + s.w, s.y, s.x + s.w, s.y + s.h],
        [s.x, s.y + s.h, s.x + s.w, s.y + s.h],
        [s.x, s.y, s.x, s.y + s.h],
      ])
        lines.push({ x1: x1 * PT, y1: (SH - y1) * PT, x2: x2 * PT, y2: (SH - y2) * PT, width: 0.25, grey: 0.6 });
      continue;
    }
    if (s.page === null) continue;
    const piece = await renderer.render(s.page, s.spine);
    onPage();
    // whole rendered page (trim + bleed), shifted towards the spine by the creep amount
    let px = s.x - b;
    let py = s.y - b;
    const shift = s.creepMm;
    if (shift) {
      if (s.spine === 'left') px -= shift;
      if (s.spine === 'right') px += shift;
      if (s.spine === 'top') py -= shift;
      if (s.spine === 'bottom') py += shift;
    }
    // one-sheet zines: the page moved sideways so it sits in the middle once folded
    px += s.nudgeMm ?? 0;
    const pw = s.w + 2 * b;
    const ph = s.h + 2 * b;
    // visible: trim plus bleed only where allowed (never across a fold)
    const cx0 = s.x - (s.bleed.left ? b : 0);
    const cx1 = s.x + s.w + (s.bleed.right ? b : 0);
    const cy0 = s.y - (s.bleed.top ? b : 0);
    const cy1 = s.y + s.h + (s.bleed.bottom ? b : 0);
    // a 180° slot has its bleed flags expressed in sheet orientation already
    images.push({
      jpeg: piece.jpeg,
      widthPx: piece.widthPx,
      heightPx: piece.heightPx,
      place: { x: px * PT, y: (SH - py - ph) * PT, w: pw * PT, h: ph * PT },
      clip: { x: cx0 * PT, y: (SH - cy1) * PT, w: (cx1 - cx0) * PT, h: (cy1 - cy0) * PT },
      rotate180: s.rotation === 180,
    });
  }
  for (const m of side.marks) lines.push(toPdfLine(m, SH));
  const masks: PdfMask[] = [];
  if (label && project.production.marks.labels) {
    const top = Math.min(...side.slots.map((s) => s.y)) - b;
    const pm = project.production.printerMarginMm;
    const room = top - pm;
    if (room >= 3.5) masks.push(maskAt(label, pm + 1, pm + Math.max(0, room - 3.2) / 2, 2.4, SH));
  }
  return { mediaW: SW * PT, mediaH: SH * PT, images, lines, masks };
}

// ------------------------------------------------------------ entry

export async function runPrintExport(project: Project, photos: Record<string, Photo>, opts: PrintExportOptions): Promise<ExportResult> {
  const base = safeName(project.name);
  const prod = project.production;
  const t = technique(prod.techniqueId);
  const out = await openOutput(`${base}-print`, { folder: opts.folder, album: project.name, kind: opts.kind });
  const files: string[] = [];
  // Printed sheets, dummies and test sheets only work at 100 %: ask viewers not to scale them.
  const pdfOpts = { ...(await pdfOptions(project)), actualSize: opts.kind !== 'pages' };
  const cmyk = prod.colour.mode === 'cmyk' && prod.colour.profileId ? { profileId: prod.colour.profileId, intent: prod.colour.intent, profile: (await loadCmykSetup(prod.colour.profileId)).profile } : null;

  const writePdf = async (name: string, fill: (w: PdfWriter) => Promise<void>) => {
    const s = await out.stream(name);
    const w = new PdfWriter((c) => s.write(c), pdfOpts);
    try {
      await w.begin();
      await fill(w);
      await w.end(`${project.name}`);
    } finally {
      await s.close();
    }
    files.push(name);
  };

  if (opts.kind === 'templates') {
    await writePdf(`${base}-templates.pdf`, (w) => writeTemplates(w, project));
    if (t.structure === 'zine-grid') await writePdf(`${base}-page-shift-test.pdf`, (w) => writeShiftTest(w, planFor(project)));
    await out.finish();
    return { files, folder: out.folderName };
  }

  if (opts.kind === 'shift-test') {
    if (t.structure !== 'zine-grid') throw new Error('The page shift test is for one-sheet zines.');
    await writePdf(`${base}-page-shift-test.pdf`, (w) => writeShiftTest(w, planFor(project)));
    await out.finish();
    return { files, folder: out.folderName };
  }

  if (opts.kind === 'pages') {
    const map = bookPages(project);
    const renderer = new PageRenderer(project, photos, opts.dpi, opts.quality, false, cmyk);
    const { widthMm: W, heightMm: H, bleedMm: b } = project.format;
    let done = 0;
    await writePdf(`${base}-pages.pdf`, async (w) => {
      for (const p of map.pages) {
        if (opts.signal?.aborted) throw new Error('Export cancelled');
        opts.onProgress(done, map.pages.length, `Rendering page ${p.number}`);
        const piece = await renderer.render(p.number, p.recto ? 'left' : 'right');
        await w.addPage({ jpeg: piece.jpeg, widthPx: piece.widthPx, heightPx: piece.heightPx, mediaW: (W + 2 * b) * PT, mediaH: (H + 2 * b) * PT, trim: { x: b * PT, y: b * PT, w: W * PT, h: H * PT } });
        done++;
      }
    });
    const blankNote = t.pageMultiple > 1 && map.pages.length % t.pageMultiple ? `\nNote: ${t.name} needs a multiple of ${t.pageMultiple} pages; ask the printer to add blank pages at the end.` : '';
    await out.write(`PRINT-INSTRUCTIONS.txt`, new Blob([pagesInstructions(project, map.pages.length) + blankNote], { type: 'text/plain' }));
    files.push('PRINT-INSTRUCTIONS.txt');
    await out.finish();
    return { files, folder: out.folderName };
  }

  // imposed sheets or folding dummy
  const plan = planFor(project);
  if (!plan.fits) throw new Error(plan.warnings.find((x) => x.includes('do not fit')) ?? 'The pages do not fit on the sheet.');
  const dummy = opts.kind === 'dummy';
  const renderer = new PageRenderer(project, photos, dummy ? 100 : opts.dpi, dummy ? 0.8 : opts.quality, dummy, dummy ? null : cmyk);
  const totalPages = plan.sheets.reduce((n, s) => n + s.front.slots.filter((x) => x.page !== null).length + (s.back?.slots.filter((x) => x.page !== null).length ?? 0), 0);
  let done = 0;
  const tick = () => opts.onProgress(++done, totalPages, `Rendering pages (${done}/${totalPages})`);
  const sideLabel = (i: number, back: boolean) => `${project.name} · ${plan.sheets[i].label} · ${back ? 'back' : 'front'} · ${t.name}${dummy ? ' · DUMMY' : ''}`;
  const suffix = dummy ? '-dummy' : '-sheets';
  const manual = plan.doubleSided && prod.duplex === 'manual';
  if (manual) {
    await writePdf(`${base}${suffix}-1-fronts.pdf`, async (w) => {
      for (const sh of plan.sheets) await w.addComposed(await composeSide(plan, sh.front, sideLabel(sh.index, false), project, renderer, tick));
    });
    const order = prod.reverseBacks ? [...plan.sheets].reverse() : plan.sheets;
    await writePdf(`${base}${suffix}-2-backs.pdf`, async (w) => {
      for (const sh of order) if (sh.back) await w.addComposed(await composeSide(plan, sh.back, sideLabel(sh.index, true), project, renderer, tick));
    });
  } else {
    await writePdf(`${base}${suffix}.pdf`, async (w) => {
      for (const sh of plan.sheets) {
        if (opts.signal?.aborted) throw new Error('Export cancelled');
        await w.addComposed(await composeSide(plan, sh.front, sideLabel(sh.index, false), project, renderer, tick));
        if (sh.back) await w.addComposed(await composeSide(plan, sh.back, sideLabel(sh.index, true), project, renderer, tick));
      }
    });
  }
  const instrName = dummy ? 'PRINT-INSTRUCTIONS-dummy.txt' : 'PRINT-INSTRUCTIONS.txt';
  await out.write(instrName, new Blob([sheetInstructions(project, plan, files, dummy)], { type: 'text/plain' }));
  files.push(instrName);
  if (!dummy) {
    const { assemblyGuideHtml } = await import('../guide/assemblyGuide');
    await out.write('assembly-guide.html', new Blob([assemblyGuideHtml(project, plan)], { type: 'text/html' }));
    files.push('assembly-guide.html');
  }
  await out.finish();
  return { files, folder: out.folderName };
}

// ------------------------------------------------------------ instructions

function grainSide(plan: ImpositionPlan): string {
  // folds and spines run vertically on the forms: grain should follow the sheet's vertical side
  return `${Math.round(plan.sheetH)} mm`;
}

export function sheetInstructions(project: Project, plan: ImpositionPlan, files: string[], dummy: boolean): string {
  const prod = project.production;
  const t = plan.technique;
  const sheetName = prod.sheet.presetId ?? 'Custom';
  const lines = [
    `${project.name}: print instructions${dummy ? ' (folding dummy)' : ''}`,
    ''.padEnd(60, '='),
    '',
    `Files: ${files.join(', ')}`,
    `Book: ${t.name}${prod.variant ? ` (${t.variants?.find((v) => v.id === prod.variant)?.name ?? prod.variant})` : ''}, ${plan.pages} pages of ${Math.round(project.format.widthMm * plan.scale)} × ${Math.round(project.format.heightMm * plan.scale)} mm`,
    '',
    'PRINTING',
    `- Sheet size: ${sheetName} (${Math.round(plan.sheetW)} × ${Math.round(plan.sheetH)} mm), ${plan.sheetW > plan.sheetH ? 'landscape' : 'portrait'}`,
    `- Number of sheets: ${plan.sheets.length}`,
    plan.doubleSided
      ? prod.duplex === 'manual'
        ? `- Double-sided by hand: print the "fronts" file, put the stack back in the printer${prod.reverseBacks ? ' (backs file is in reverse order)' : ''}, then print the "backs" file. Test with the duplex alignment page first.`
        : `- Double-sided, flip on the ${plan.flip?.toUpperCase()} edge`
      : '- Single-sided',
    '- Scale: 100 % / actual size (do NOT use "fit to page")',
    `- Colour: ${prod.colour.mode === 'cmyk' ? `CMYK, ${prod.colour.pdfx === 'x1a' ? 'PDF/X-1a' : 'PDF/X-4'} with the supplied profile` : 'RGB with embedded sRGB profile (PDF/X-4)'}`,
    `- Paper: ${prod.paper.name} (${prod.paper.gsm} gsm, ${prod.paper.finish}${prod.paper.sides === 'one' ? ', printable on one side' : ''})`,
    `- Grain direction: parallel to the ${grainSide(plan)} side of the sheet (folds and spine follow it)`,
    '- Quantity: 1 copy (unless agreed otherwise)',
    `- Marks: ${[prod.marks.crop && 'crop marks', prod.marks.fold && 'fold marks', prod.marks.labels && 'sheet labels'].filter(Boolean).join(', ') || 'none'} in the margin; please do not trim.`,
    '',
    'AFTER PRINTING',
  ];
  const steps: string[] = [];
  switch (t.structure) {
    case 'folio-sections':
      steps.push('Score and fold every sheet in half along the fold marks, printed page numbers outside as shown in the guide.');
      steps.push(plan.sections.length > 1 ? `Nest the sheets into ${plan.sections.length} sections (sheet labels say which).` : 'Nest all sheets inside each other, sheet 1 outermost.');
      steps.push(t.id === 'saddle' ? 'Pierce the fold and stitch or staple.' : `Pierce ${prod.sewingStations} sewing stations with the punching template, then sew the sections (${t.variants?.find((v) => v.id === prod.variant)?.name ?? 'sewing'}).`);
      if (creepPerSheetMm(prod) > 0) steps.push(`Inner sheets were shifted ${creepPerSheetMm(prod).toFixed(2)} mm per sheet for creep: trim the fore-edge flush after binding.`);
      break;
    case 'leaves':
    case 'mounted-leaves':
      if (t.structure === 'mounted-leaves' || plan.forms.some((f) => f.kind === 'mount-front')) steps.push('Cut out the leaves, then glue each "front" to its "back" (back to back), press and let dry.');
      else steps.push(`Cut the sheets along the crop marks${prod.cutAndStack ? ' and put the piles on top of each other in order (cut and stack)' : ''}.`);
      steps.push(`Stack the leaves in page order and bind along the spine edge (${t.name}).`);
      break;
    case 'fore-edge-fold':
      steps.push('Cut out each sheet, fold it in half with the printed side OUT (the fold is the fore-edge).');
      steps.push('Stack the folded leaves and bind the open edges.');
      break;
    case 'spread-sheets':
      steps.push('Cut out each spread, fold it in half with the image INSIDE.');
      steps.push('Glue consecutive folded sheets together along the spine and fore-edge (drum leaf) or over the whole back.');
      break;
    case 'accordion':
      steps.push('Cut out the strips, fold along the marks alternating mountain and valley folds.');
      steps.push('Glue each strip to the next on the glue tab.');
      break;
    case 'flag':
      steps.push('Cut out the flags and fold the accordion spine; glue flags to the folds in alternating rows.');
      break;
    case 'zine-grid':
      steps.push('Follow the fold and cut lines of the zine; print the folding dummy first and fold it to check.');
      break;
  }
  steps.push('Open assembly-guide.html for the step-by-step guide with diagrams.');
  lines.push(...steps.map((s, i) => `${i + 1}. ${s}`));
  const spine = spineWidthMm(prod, plan.pages, plan.sections.length || 1);
  lines.push('', `Estimated spine thickness: ${spine} mm.`);
  if (plan.warnings.length) lines.push('', 'NOTES', ...plan.warnings.map((w) => `- ${w}`));
  return lines.join('\n') + '\n';
}

function pagesInstructions(project: Project, pages: number): string {
  const { widthMm: W, heightMm: H, bleedMm: b } = project.format;
  return [
    `${project.name}: pages for an online printer`,
    ''.padEnd(60, '='),
    '',
    `- ${pages} single pages, trim ${Math.round(W)} × ${Math.round(H)} mm, ${b} mm bleed on every side (TrimBox set)`,
    `- Page 1 is a right-hand page. ${project.production.colour.mode === 'cmyk' ? 'CMYK with output profile.' : 'RGB with embedded sRGB profile, PDF/X-4.'}`,
    `- Paper requested: ${project.production.paper.name}`,
    '',
  ].join('\n');
}

// ------------------------------------------------------------ templates and duplex test

export function stationPositions(heightMm: number, n: number): number[] {
  const end = Math.min(15, heightMm * 0.1);
  if (n <= 1) return [heightMm / 2];
  return Array.from({ length: n }, (_, i) => end + ((heightMm - 2 * end) * i) / (n - 1));
}

/** Hole positions (x from the spine, y) for edge bindings. */
export function edgeHoles(project: Project): { x: number; y: number }[] {
  const prod = project.production;
  const H = project.format.heightMm;
  const t = technique(prod.techniqueId);
  const m = prod.bindingMarginMm ?? t.bindingMarginMm;
  if (t.id === 'coil') {
    const pitch = prod.variant === 'comb' ? 14.28 : 8.47;
    const n = Math.floor((H - 6) / pitch);
    const start = (H - (n - 1) * pitch) / 2;
    return Array.from({ length: n }, (_, i) => ({ x: prod.variant === 'comb' ? 6 : 5, y: start + i * pitch }));
  }
  if (t.id === 'screw-post') {
    const n = H > 220 ? 3 : 2;
    const ys = n === 2 ? [H * 0.2, H * 0.8] : stationPositions(H, n);
    return ys.map((y) => ({ x: m / 2, y }));
  }
  const d = Math.max(6, Math.min(12, m * 0.6));
  const base = [0.125, 0.375, 0.625, 0.875].map((f) => ({ x: d, y: H * f }));
  if (prod.variant === 'kikko') return [...base, { x: d * 1.8, y: H * 0.125 }, { x: d * 1.8, y: H * 0.875 }];
  if (prod.variant === 'koki') return [...base, { x: d, y: H * 0.04 }, { x: d, y: H * 0.96 }];
  if (prod.variant === 'asanoha') return [...base, { x: d * 1.9, y: H * 0.25 }, { x: d * 1.9, y: H * 0.5 }, { x: d * 1.9, y: H * 0.75 }];
  return base;
}

async function writeTemplates(w: PdfWriter, project: Project): Promise<void> {
  const prod = project.production;
  const t = technique(prod.techniqueId);
  const W = project.format.widthMm;
  const H = project.format.heightMm;
  const line = (x1: number, y1: number, x2: number, y2: number, sheetH: number, width = 0.3, dash?: number[]): PdfLine => ({ x1: x1 * PT, y1: (sheetH - y1) * PT, x2: x2 * PT, y2: (sheetH - y2) * PT, width, dash });
  const rect = (x: number, y: number, ww: number, hh: number, sheetH: number) => [line(x, y, x + ww, y, sheetH), line(x + ww, y, x + ww, y + hh, sheetH), line(x, y + hh, x + ww, y + hh, sheetH), line(x, y, x, y + hh, sheetH)];
  const pad = 15;

  if (t.holes === 'fold-stations') {
    const pw = 2 * W + 2 * pad;
    const ph = H + 2 * pad + 12;
    const stations = stationPositions(H, prod.sewingStations);
    await w.addComposed({
      mediaW: pw * PT,
      mediaH: ph * PT,
      images: [],
      lines: [...rect(pad, pad, 2 * W, H, ph), line(pad + W, pad - 5, pad + W, pad + H + 5, ph, 0.4, [3, 2]), ...stations.map((y) => line(pad + W - 4, pad + y, pad + W + 4, pad + y, ph, 0.2))],
      circles: stations.map((y) => ({ x: (pad + W) * PT, y: (ph - pad - y) * PT, r: 0.7 * PT, width: 0.4 })),
      masks: [maskAt(`Punching template: ${prod.sewingStations} stations on the fold. Fold with each section, pierce through the circles.`, pad, pad + H + 4, 3, ph)],
    });
  } else if (t.holes === 'edge') {
    const pw = W + 2 * pad;
    const ph = H + 2 * pad + 12;
    const holes = edgeHoles(project);
    await w.addComposed({
      mediaW: pw * PT,
      mediaH: ph * PT,
      images: [],
      lines: [...rect(pad, pad, W, H, ph), line(pad + (prod.bindingMarginMm ?? t.bindingMarginMm), pad, pad + (prod.bindingMarginMm ?? t.bindingMarginMm), pad + H, ph, 0.2, [2, 2])],
      circles: holes.map((h) => ({ x: (pad + h.x) * PT, y: (ph - pad - h.y) * PT, r: (t.id === 'coil' ? 2 : 1) * PT, width: 0.4 })),
      masks: [maskAt(`Hole template (${t.variants?.find((v) => v.id === prod.variant)?.name ?? t.name}, approximate pattern): spine on the left. Clamp on the stack and drill or pierce.`, pad, pad + H + 4, 3, ph)],
    });
  }

  // Duplex alignment test on the printed sheet size: crosses at the same place front and back.
  const SW = Math.min(prod.sheet.widthMm, prod.sheet.heightMm);
  const SH = Math.max(prod.sheet.widthMm, prod.sheet.heightMm);
  const inset = Math.max(prod.printerMarginMm + 12, 20);
  const points = [
    [inset, inset],
    [SW - inset, inset],
    [SW / 2, SH / 2],
    [inset, SH - inset],
    [SW - inset, SH - inset],
  ];
  const cross = (x: number, y: number, withScale: boolean): PdfLine[] => {
    const out = [line(x - 8, y, x + 8, y, SH, 0.25), line(x, y - 8, x, y + 8, SH, 0.25)];
    if (withScale)
      for (let k = -5; k <= 5; k += 0.5) {
        const len = Number.isInteger(k) ? 2 : 1;
        out.push(line(x + k, y + 10, x + k, y + 10 + len, SH, 0.15), line(x + 10, y + k, x + 10 + len, y + k, SH, 0.15));
      }
    return out;
  };
  await w.addComposed({
    mediaW: SW * PT,
    mediaH: SH * PT,
    images: [],
    lines: points.flatMap(([x, y]) => cross(x, y, true)),
    masks: [
      maskAt('Duplex alignment test: FRONT. Print both sides, hold against the light.', inset, SH / 2 + 16, 3, SH),
      maskAt('Back cross to the RIGHT by N mm (seen from the front): back offset X = +N.', inset, SH / 2 + 22, 3, SH),
      maskAt('Back cross LOWER by N mm: back offset Y = -N. Scale ticks every 0.5 mm.', inset, SH / 2 + 28, 3, SH),
    ],
  });
  await w.addComposed({
    mediaW: SW * PT,
    mediaH: SH * PT,
    images: [],
    // back side seen after turning: x mirrored
    lines: points.flatMap(([x, y]) => cross(SW - x, y, false)),
    masks: [maskAt('Duplex alignment test: BACK', inset, SH / 2 + 16, 3, SH)],
  });
}

// ------------------------------------------------------------ page shift test (one-sheet zines)

/** Inset of the test frame from each page edge (mm). */
export const SHIFT_TEST_INSET = 8;

/**
 * The zine's sheet with, on every page, a frame 8 mm inside the edges and 1 mm rulers from the
 * frame out to the left and right edges (longer every 5 mm). Folded, each page shows how many
 * millimetres of ruler are left on each side: the app turns those into page shifts. Pages
 * keep the shifts already set, so a second test measures what is left.
 */
export async function writeShiftTest(w: PdfWriter, plan: ImpositionPlan): Promise<void> {
  const SH = plan.sheetH;
  for (const sheet of plan.sheets.slice(0, 1))
    for (const side of [sheet.front, sheet.back]) {
      if (!side) continue;
      await w.addComposed({ mediaW: plan.sheetW * PT, mediaH: SH * PT, images: [], lines: [...shiftTestLines(side, SH), ...side.marks.map((m) => toPdfLine(m, SH))] });
    }
}

export function shiftTestLines(side: Side, sheetH: number): PdfLine[] {
  const out: PdfLine[] = [];
  for (const s of side.slots) {
    if (s.kind !== 'page' || s.page === null) continue;
    // page coordinates as read (u from the left, v from the top) to sheet coordinates
    const nudge = s.nudgeMm ?? 0;
    const at = (u: number, v: number): [number, number] => (s.rotation === 180 ? [s.x + s.w - u + nudge, s.y + s.h - v] : [s.x + u + nudge, s.y + v]);
    const seg = (u1: number, v1: number, u2: number, v2: number, width = 0.2, grey?: number) => {
      const [x1, y1] = at(u1, v1);
      const [x2, y2] = at(u2, v2);
      out.push({ x1: x1 * PT, y1: (sheetH - y1) * PT, x2: x2 * PT, y2: (sheetH - y2) * PT, width, grey });
    };
    const inset = Math.min(SHIFT_TEST_INSET, s.w * 0.2, s.h * 0.2);
    const W = s.w;
    const H = s.h;
    seg(inset, inset, W - inset, inset, 0.35);
    seg(W - inset, inset, W - inset, H - inset, 0.35);
    seg(W - inset, H - inset, inset, H - inset, 0.35);
    seg(inset, H - inset, inset, inset, 0.35);
    // rulers at two heights, so a skewed fold shows too
    for (const v of [H * 0.3, H * 0.7]) {
      seg(0, v, inset, v, 0.15, 0.5);
      seg(W - inset, v, W, v, 0.15, 0.5);
      for (let d = 1; d <= Math.floor(inset + 1e-6); d++) {
        const len = d % 5 === 0 ? 3 : 1.6;
        seg(inset - d, v - len / 2, inset - d, v + len / 2, 0.2);
        seg(W - inset + d, v - len / 2, W - inset + d, v + len / 2, 0.2);
      }
    }
    // the page number, drawn with strokes so it turns with the page
    const size = Math.min(W, H) * 0.22;
    out.push(...digitStrokes(String(s.page), W / 2, H / 2, size).map(([u1, v1, u2, v2]) => {
      const [x1, y1] = at(u1, v1);
      const [x2, y2] = at(u2, v2);
      return { x1: x1 * PT, y1: (sheetH - y1) * PT, x2: x2 * PT, y2: (sheetH - y2) * PT, width: Math.max(0.6, size * 0.06) };
    }));
    // a small arrow pointing up, above the number
    seg(W / 2, H / 2 - size * 0.95, W / 2 - size * 0.12, H / 2 - size * 0.8, 0.3);
    seg(W / 2, H / 2 - size * 0.95, W / 2 + size * 0.12, H / 2 - size * 0.8, 0.3);
  }
  return out;
}

/** Seven-segment strokes for a number centred at (cx, cy), `h` tall: [u1, v1, u2, v2] each. */
export function digitStrokes(text: string, cx: number, cy: number, h: number): [number, number, number, number][] {
  const SEG: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg' };
  const w = h * 0.5;
  const gap = h * 0.25;
  const total = text.length * w + (text.length - 1) * gap;
  const out: [number, number, number, number][] = [];
  [...text].forEach((ch, i) => {
    const x = cx - total / 2 + i * (w + gap);
    const top = cy - h / 2;
    const mid = cy;
    const bot = cy + h / 2;
    const segs: Record<string, [number, number, number, number]> = {
      a: [x, top, x + w, top],
      b: [x + w, top, x + w, mid],
      c: [x + w, mid, x + w, bot],
      d: [x, bot, x + w, bot],
      e: [x, mid, x, bot],
      f: [x, top, x, mid],
      g: [x, mid, x + w, mid],
    };
    for (const k of SEG[ch] ?? '') out.push(segs[k]);
  });
  return out;
}
