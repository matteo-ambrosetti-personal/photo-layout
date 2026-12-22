import { zipSync } from 'fflate';
import { PdfWriter, type ComposedPage, type PdfLine } from '../export/pdfWriter';
import type { RenderPiece, RenderRequest } from '../export/render.worker';
import { WorkerPool } from '../imaging/workerPool';
import { planOf, type Plan } from './book';
import { fontForWorker } from './fonts';
import { deflate, Stencils } from './ink';
import { isBlank, pageArt, pageSpec, type PageArt } from './pageArt';
import type { Library } from './photos';
import type { BookDoc, BookKind, PrintSide, Size } from './types';

const DPI = 300;
/** Pictures of whole sheets hold tiny words only with more dots. */
const FINE_DPI = 600;
const QUALITY = 0.95;
const MAX_PIXELS = 1.2e8;
const PT = 72 / 25.4;
/** Pages overlap by a hair in the PDF (mm), or a photo across two pages prints with a pale line at the fold. */
const LAP = 0.04;

export type Output = 'pdf' | 'jpg' | 'practice';

export interface ExportResult {
  name: string;
  blob: Blob;
}

const sidesOf = (plan: Plan) => plan.sheets.flatMap((s, i) => [{ side: s.front, name: `sheet-${i + 1}-front` }, ...(s.back ? [{ side: s.back, name: `sheet-${i + 1}-back` }] : [])]);

export function fileName(kind: BookKind, doc: BookDoc, what: Output): string {
  const title = (doc.info.title.trim() || kind.name).normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase().slice(0, 40) || kind.id;
  return `${title}-${doc.paper === 'custom' ? `${doc.custom.w}x${doc.custom.h}mm` : doc.paper}${what === 'practice' ? '-practice' : ''}`;
}

/** Renders every page once at print size, then places the pages on their sheets. */
export async function exportBook(kind: BookKind, doc: BookDoc, lib: Library, what: Output, onProgress: (done: number, total: number) => void): Promise<ExportResult> {
  // The practice sheet always shows its folds.
  const plan = planOf(kind, what === 'practice' ? { ...doc, foldFront: true } : doc);
  const sides = sidesOf(plan);
  const ctx = document.createElement('canvas').getContext('2d')!;
  const name = fileName(kind, doc, what);
  const pool = new WorkerPool<RenderRequest, RenderPiece[]>(() => new Worker(new URL('../export/render.worker.ts', import.meta.url), { type: 'module' }), 1);
  const slots = sides.flatMap((s) => s.side.slots);
  // In a PDF the words are kept apart from the photos, far sharper than these.
  const stencils = what === 'pdf' ? new Stencils() : null;
  const drawn = (page: number, size: Size) => pageArt(doc, page, size, ctx, plan.shift(page));
  const dpi = what === 'practice' ? 100 : what === 'jpg' && slots.some((s) => drawn(s.page, s).fine.some((f) => f.runs.length)) ? FINE_DPI : DPI;
  let done = 0;
  const render = async (page: number, size: Size): Promise<RenderPiece | null> => {
    const art = what === 'practice' ? numberArt(page, doc.count, size) : drawn(page, size);
    const flat = stencils ? { ...art, texts: [], fine: [] } : art;
    onProgress(done++, slots.length);
    if (isBlank(flat)) return null;
    const spec = pageSpec(flat, size, dpi);
    const sources = Object.fromEntries(await Promise.all(art.photos.map(async (p) => [p.info.id, await lib.source(p.info.id)] as const)));
    return (await pool.run({ spec, sources, quality: QUALITY, fonts: fontForWorker([...flat.texts, ...flat.fine].map((t) => t.font)) }))[0];
  };
  try {
    if (what === 'jpg') {
      const files: Record<string, Uint8Array> = {};
      for (const { side, name: sideName } of sides) files[`${name}-${sideName}.jpg`] = await sideJpeg(side, plan.sheet, dpi, render);
      const names = Object.keys(files);
      if (names.length === 1) return { name: `${name}.jpg`, blob: blobOf(files[names[0]], 'image/jpeg') };
      return { name: `${name}-jpg.zip`, blob: blobOf(zipSync(files, { level: 0 }), 'application/zip') };
    }
    const chunks: Uint8Array[] = [];
    const pdf = new PdfWriter(async (c) => void chunks.push(c.slice()), { actualSize: true, creator: `${kind.name} Maker`, deflate });
    await pdf.begin();
    for (const { side } of sides) {
      const images: ComposedPage['images'] = [];
      for (const s of side.slots) {
        const p = await render(s.page, s);
        if (!p) continue;
        const place = { x: (s.x - LAP) * PT, y: (plan.sheet.h - s.y - s.h - LAP) * PT, w: (s.w + 2 * LAP) * PT, h: (s.h + 2 * LAP) * PT };
        images.push({ jpeg: p.jpeg, widthPx: p.widthPx, heightPx: p.heightPx, place, clip: place, rotate180: s.turned });
      }
      const masks = stencils ? side.slots.flatMap((s) => stencils.forPage(drawn(s.page, s), s, plan.sheet.h)) : [];
      await pdf.addComposed({ mediaW: plan.sheet.w * PT, mediaH: plan.sheet.h * PT, images, lines: pdfLines(side, plan.sheet), masks });
    }
    await pdf.end(doc.info.title.trim() || kind.name);
    return { name: `${name}.pdf`, blob: new Blob(chunks as BlobPart[], { type: 'application/pdf' }) };
  } finally {
    pool.terminate();
  }
}

const blobOf = (b: Uint8Array, type: string) => new Blob([b as BlobPart], { type });

/** A page that only says its number, to try the folds on plain paper. */
function numberArt(page: number, count: number, size: Size): PageArt {
  const label = page === 0 ? 'Poster' : page === 1 ? '1\nFront' : page === count ? `${page}\nBack` : String(page);
  const lines = label.split('\n');
  const sizePt = Math.min(size.w, size.h) * 0.16 * PT;
  return { background: '#ffffff', frames: [], gaps: [], photos: [], shapes: [], pieces: [], reveal: [], paths: [], fine: [], texts: [{ lines, box: { x: 0, y: 0, ...size }, align: 'center', color: '#111111', sizePt, offset: (size.h - (lines.length * sizePt * 1.25) / PT) / 2, font: 'DM Sans', weight: 400, italic: false, rotation: 0 }] };
}

/** Every line has a white edge, so it shows on dark photos too. */
const LINES = { cut: { mm: 0.28, grey: 0.35, dash: [] as number[] }, fold: { mm: 0.14, grey: 0.5, dash: [1.4, 1.4] } };
const HALO_MM = 0.2;

function pdfLines(side: PrintSide, sheet: Size): PdfLine[] {
  return side.lines.flatMap((l) => {
    const at = { x1: l.x1 * PT, y1: (sheet.h - l.y1) * PT, x2: l.x2 * PT, y2: (sheet.h - l.y2) * PT };
    const { mm, grey, dash } = LINES[l.kind];
    return [
      { ...at, width: (mm + 2 * HALO_MM) * PT, grey: 1 },
      { ...at, width: mm * PT, grey, dash: dash.map((d) => d * PT) },
    ];
  });
}

async function sideJpeg(side: PrintSide, sheet: Size, dpi: number, render: (page: number, size: Size) => Promise<RenderPiece | null>): Promise<Uint8Array> {
  // Browsers cannot make a picture of any size: very large sheets get fewer dots per inch.
  const k = Math.min(dpi / 25.4, Math.sqrt(MAX_PIXELS / (sheet.w * sheet.h)));
  const canvas = new OffscreenCanvas(Math.round(sheet.w * k), Math.round(sheet.h * k));
  const ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const s of side.slots) {
    const p = await render(s.page, s);
    if (!p) continue;
    const bmp = await createImageBitmap(blobOf(p.jpeg, 'image/jpeg'));
    ctx.save();
    ctx.translate((s.x + s.w / 2) * k, (s.y + s.h / 2) * k);
    if (s.turned) ctx.rotate(Math.PI);
    ctx.drawImage(bmp, (-s.w / 2) * k, (-s.h / 2) * k, s.w * k, s.h * k);
    ctx.restore();
    bmp.close();
  }
  for (const l of side.lines) {
    const { mm, grey, dash } = LINES[l.kind];
    const shade = Math.round(grey * 255);
    for (const [width, colour, pattern] of [[mm + 2 * HALO_MM, '#ffffff', []], [mm, `rgb(${shade} ${shade} ${shade})`, dash]] as const) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = width * k;
      ctx.setLineDash(pattern.map((d) => d * k));
      ctx.beginPath();
      ctx.moveTo(l.x1 * k, l.y1 * k);
      ctx.lineTo(l.x2 * k, l.y2 * k);
      ctx.stroke();
    }
  }
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: QUALITY })).arrayBuffer());
}

export function saveFile(r: ExportResult): void {
  const url = URL.createObjectURL(r.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = r.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
