import type { ImpositionPlan, Side } from '../export/imposition';
import type { Photo, Project } from '../model/types';
import { bookPages } from '../model/bookPages';
import { buildRenderSpec } from '../export/renderSpec';
import { renderPool, sourcesFor } from '../export/exportJob';
import { absoluteFonts } from '../ui/fonts';

/** Page pictures for the guide: low-res renders of the album, or numbered placeholders. */

const HUES = [18, 205, 140, 42, 280, 0, 170, 320, 95, 230];

export function placeholderPage(n: number, w: number, h: number, tone = '#fbfaf7'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const s = 256 / Math.max(w, h);
  c.width = Math.round(w * s);
  c.height = Math.round(h * s);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = tone;
  ctx.fillRect(0, 0, c.width, c.height);
  const hue = HUES[n % HUES.length];
  const g = ctx.createLinearGradient(0, 0, c.width, c.height);
  g.addColorStop(0, `hsl(${hue} 45% 62%)`);
  g.addColorStop(1, `hsl(${(hue + 40) % 360} 50% 38%)`);
  const m = c.width * 0.1;
  ctx.fillStyle = g;
  ctx.fillRect(m, m, c.width - 2 * m, c.height * 0.62);
  ctx.fillStyle = '#2b2a28';
  ctx.font = `700 ${Math.round(c.width * 0.22)}px Inter, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(n), c.width / 2, c.height * 0.83);
  ctx.font = `${Math.round(c.width * 0.07)}px Inter, sans-serif`;
  ctx.fillText('▲ top', c.width / 2, c.height * 0.05);
  return c;
}

/** Renders every book page of the album from the proxies (fast, small). */
export async function albumPageImages(project: Project, photos: Record<string, Photo>, onProgress?: (done: number, total: number) => void): Promise<Map<number, HTMLCanvasElement>> {
  const map = bookPages(project);
  const out = new Map<number, HTMLCanvasElement>();
  const { format } = project;
  const dpi = (256 / Math.max(format.widthMm, format.heightMm)) * 25.4;
  const fonts = absoluteFonts();
  let done = 0;
  for (const p of map.pages) {
    const sheet = project.sheets[p.sheetIndex];
    const x0 = p.half === 'R' ? format.widthMm : 0;
    const vp = { x: x0, y: 0, w: format.widthMm, h: format.heightMm };
    const spec = buildRenderSpec(format, sheet, photos, { dpi, includeBleed: false, splitSpreads: false, viewportMm: { ...vp } });
    // viewport without bleed: trim equals the whole canvas
    spec.pieces = [{ suffix: '', box: { x: 0, y: 0, w: spec.widthPx, h: spec.heightPx }, trim: { x: 0, y: 0, w: spec.widthPx, h: spec.heightPx } }];
    const sources = await sourcesFor(sheet, photos, true, new Set(spec.images.map((i) => i.photoId)));
    const [piece] = await renderPool().run({ spec, sources, quality: 0.8, fonts });
    const bmp = await createImageBitmap(new Blob([piece.jpeg as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }));
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext('2d')!.drawImage(bmp, 0, 0);
    out.set(p.number, c);
    onProgress?.(++done, map.pages.length);
  }
  return out;
}

/** Draws a printed sheet side (pages, folds and marks) for the 3D print step. */
export function sheetCanvas(plan: ImpositionPlan, side: Side, page: (n: number | null) => CanvasImageSource | null, tone = '#fbfaf7'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const s = 512 / Math.max(plan.sheetW, plan.sheetH);
  c.width = Math.round(plan.sheetW * s);
  c.height = Math.round(plan.sheetH * s);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  for (const slot of side.slots) {
    const img = slot.kind === 'page' ? page(slot.page) : null;
    ctx.save();
    ctx.translate((slot.x + slot.w / 2) * s, (slot.y + slot.h / 2) * s);
    if (slot.rotation === 180) ctx.rotate(Math.PI);
    ctx.fillStyle = slot.kind === 'glue-tab' ? '#f3dd9a' : tone;
    ctx.fillRect((-slot.w / 2) * s, (-slot.h / 2) * s, slot.w * s, slot.h * s);
    if (img) ctx.drawImage(img, (-slot.w / 2) * s, (-slot.h / 2) * s, slot.w * s, slot.h * s);
    ctx.restore();
  }
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1;
  for (const m of side.marks) {
    ctx.beginPath();
    ctx.moveTo(m.x1 * s, m.y1 * s);
    ctx.lineTo(m.x2 * s, m.y2 * s);
    ctx.stroke();
  }
  return c;
}
