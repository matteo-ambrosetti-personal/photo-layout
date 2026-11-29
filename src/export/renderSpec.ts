import { frameBoxMm, layoutPlacement, PT_TO_MM, rectToBox, regionBoxMm, sheetSizeMm, toneFilter, type Box } from '../model/geometry';
import { fontCss, LINE_HEIGHT, textLines } from '../model/text';
import type { AlbumFormat, Photo, Rotation, Sheet } from '../model/types';

/**
 * A sheet flattened into pixel-space drawing operations. Built on the main
 * thread from the same geometry the editor uses, executed in the render worker.
 */
export interface RenderSpec {
  widthPx: number;
  heightPx: number;
  backgrounds: { box: Box; color: string }[];
  images: {
    photoId: string;
    clip: Box;
    dst: Box;
    /** Normalised crop of the original (unrotated) image. */
    src: Box;
    rotation: Rotation;
    flipH: boolean;
    filter: string;
  }[];
  texts: {
    box: Box;
    rotation: number;
    font: string;
    fontPx: number;
    lineHeightPx: number;
    color: string;
    align: 'left' | 'center' | 'right';
    lines: string[];
  }[];
  /** Output pieces cut from the canvas (one, or two when a spread is split into pages). */
  pieces: { suffix: string; box: Box; trim: Box }[];
}

export interface SpecOptions {
  dpi: number;
  includeBleed: boolean;
  splitSpreads: boolean;
}

let measure: { font: string; measureText(s: string): { width: number } } | null = null;
function measurer() {
  if (!measure) {
    const c = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1);
    measure = c.getContext('2d') as unknown as { font: string; measureText(s: string): { width: number } };
  }
  return measure;
}

export function buildRenderSpec(format: AlbumFormat, sheet: Sheet, photos: Record<string, Photo>, opts: SpecOptions): RenderSpec {
  const { w: SW, h: SH } = sheetSizeMm(format, sheet);
  const b = opts.includeBleed ? format.bleedMm : 0;
  const k = opts.dpi / 25.4;
  const X = (mm: number) => (mm + b) * k;
  const toPx = (box: Box): Box => ({ x: X(box.x), y: X(box.y), w: box.w * k, h: box.h * k });
  const spec: RenderSpec = {
    widthPx: Math.round((SW + 2 * b) * k),
    heightPx: Math.round((SH + 2 * b) * k),
    backgrounds: [],
    images: [],
    texts: [],
    pieces: [],
  };

  for (const region of sheet.regions) {
    const rb = regionBoxMm(format, sheet, region.side);
    const bx0 = rb.x <= 0.01 ? -format.bleedMm : rb.x;
    const bx1 = rb.x + rb.w >= SW - 0.01 ? SW + format.bleedMm : rb.x + rb.w;
    spec.backgrounds.push({ box: toPx({ x: bx0, y: -format.bleedMm, w: bx1 - bx0, h: SH + 2 * format.bleedMm }), color: region.background });
    for (const frame of region.frames) {
      const p = frame.placement;
      const photo = p ? photos[p.photoId] : undefined;
      if (!p || !photo) continue;
      const fb = frameBoxMm(format, sheet, region.side, frame.rect);
      const l = layoutPlacement(fb.w, fb.h, photo.width, photo.height, p);
      if (l.visible.w <= 0 || l.visible.h <= 0) continue;
      spec.images.push({
        photoId: photo.id,
        clip: toPx(fb),
        dst: toPx({ x: fb.x + l.visible.x, y: fb.y + l.visible.y, w: l.visible.w, h: l.visible.h }),
        src: l.src,
        rotation: p.rotation,
        flipH: p.flipH,
        filter: toneFilter(p),
      });
    }
    for (const t of region.texts) {
      if (!t.text.trim()) continue;
      const box = rectToBox(t.rect, rb);
      const innerW = t.rotation ? box.h : box.w;
      const fontPx = t.fontSizePt * PT_TO_MM * k;
      spec.texts.push({
        box: toPx(box),
        rotation: t.rotation,
        font: fontCss(t, fontPx),
        fontPx,
        lineHeightPx: fontPx * LINE_HEIGHT,
        color: t.color,
        align: t.align,
        lines: textLines(t, innerW, measurer()),
      });
    }
  }

  const trimAll: Box = { x: X(0), y: X(0), w: SW * k, h: SH * k };
  const full: Box = { x: 0, y: 0, w: spec.widthPx, h: spec.heightPx };
  if (opts.splitSpreads && sheet.kind === 'page' && format.binding === 'spreads') {
    const W = format.widthMm;
    for (const [suffix, x0] of [['L', 0], ['R', W]] as const) {
      const box: Box = { x: Math.round(X(x0 - b)), y: 0, w: Math.round((W + 2 * b) * k), h: spec.heightPx };
      spec.pieces.push({ suffix, box, trim: { x: b * k, y: b * k, w: W * k, h: SH * k } });
    }
  } else {
    spec.pieces.push({ suffix: '', box: full, trim: { x: trimAll.x, y: trimAll.y, w: trimAll.w, h: trimAll.h } });
  }
  return spec;
}
