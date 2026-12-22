import { frameBoxMm, layoutPlacement, PT_TO_MM, rectToBox, regionBoxMm, sheetSizeMm, toneFilter, type Box } from '../model/geometry';
import { fontCss, LINE_HEIGHT, textLines, valignOffset } from '../model/text';
import { dashPattern, gradientGeometry, lineEnds, type GradientGeometry } from '../model/graphics';
import type { AlbumFormat, Photo, Rotation, Sheet } from '../model/types';

/**
 * A sheet flattened into pixel-space drawing operations. Built on the main
 * thread from the same geometry the editor uses, executed in the render worker.
 */
export interface RenderSpec {
  widthPx: number;
  heightPx: number;
  /** Plain colours, or gradients when set (pixel geometry). */
  backgrounds: { box: Box; color: string; gradient?: GradientGeometry }[];
  images: {
    photoId: string;
    clip: Box;
    dst: Box;
    /** Normalised crop of the original (unrotated) image. */
    src: Box;
    rotation: Rotation;
    flipH: boolean;
    filter: string;
    /** One ink on white instead of the photo's colours: black, or any other (0 to 255 each). */
    ink?: [number, number, number];
  }[];
  /** Photo borders, drawn inside the box after the photos. */
  borders: { box: Box; widthPx: number; color: string }[];
  /** Lines and boxes, drawn after the borders and before the text. */
  shapes: ShapeOp[];
  texts: {
    box: Box;
    rotation: number;
    font: string;
    fontPx: number;
    lineHeightPx: number;
    /** Where the first line starts below the top of the (unrotated) box (0 when missing). */
    offsetPx?: number;
    color: string;
    align: 'left' | 'center' | 'right';
    lines: string[];
  }[];
  /** Where photos printed in one ink show their own colours. */
  reveal?: PathOp[];
  /** Parts of the finished photos drawn again: cut to a shape, with the photos moved under it. */
  moved?: { d: string; scale: number; move: [number, number, number, number, number, number]; opacity?: number }[];
  /** Free lines and shapes, drawn before the text. */
  paths?: PathOp[];
  /** Short pieces of text, each from its own starting point and at its own angle (radians). */
  runs?: { text: string; x: number; y: number; angle: number; font: string; color: string }[];
  /** Output pieces cut from the canvas (one, or two when a spread is split into pages). */
  pieces: { suffix: string; box: Box; trim: Box }[];
}

/** An SVG path in its own units; `scale` turns them into pixels. */
export interface PathOp {
  d: string;
  scale: number;
  fill: string | null;
  stroke: string | null;
  widthMm: number;
  cap: 'butt' | 'round';
  dash?: number[];
  blend?: 'multiply' | 'difference';
  opacity?: number;
  /** Drawn on top of this one, before `opacity` makes them see-through together. */
  over?: Omit<PathOp, 'scale'>[];
}

export type ShapeOp = ({ kind: 'line'; x1: number; y1: number; x2: number; y2: number } | { kind: 'box'; box: Box; fill: string | null }) & {
  stroke: string;
  widthPx: number;
  dash: number[];
  cap: 'butt' | 'round';
};

export interface SpecOptions {
  dpi: number;
  includeBleed: boolean;
  splitSpreads: boolean;
  /** Render only this window of the sheet (trim coordinates, mm), e.g. one page of a spread with its bleed. */
  viewportMm?: Box;
}

/** Window covering one book page of a design sheet, with bleed on every side. */
export function pageViewport(format: AlbumFormat, sheet: Sheet, half: 'L' | 'R' | 'whole'): Box {
  const b = format.bleedMm;
  const { w, h } = sheetSizeMm(format, sheet);
  if (half === 'whole') return { x: -b, y: -b, w: w + 2 * b, h: h + 2 * b };
  const x0 = half === 'L' ? 0 : format.widthMm;
  return { x: x0 - b, y: -b, w: format.widthMm + 2 * b, h: h + 2 * b };
}

function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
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
  const vp: Box = opts.viewportMm ?? { x: -b, y: -b, w: SW + 2 * b, h: SH + 2 * b };
  const X = (mm: number) => (mm - vp.x) * k;
  const Y = (mm: number) => (mm - vp.y) * k;
  const toPx = (box: Box): Box => ({ x: X(box.x), y: Y(box.y), w: box.w * k, h: box.h * k });
  const visible = (box: Box) => !opts.viewportMm || intersects(box, vp);
  const spec: RenderSpec = {
    widthPx: Math.round(vp.w * k),
    heightPx: Math.round(vp.h * k),
    backgrounds: [],
    images: [],
    borders: [],
    shapes: [],
    texts: [],
    pieces: [],
  };

  for (const region of sheet.regions) {
    const rb = regionBoxMm(format, sheet, region.side);
    const bx0 = rb.x <= 0.01 ? -format.bleedMm : rb.x;
    const bx1 = rb.x + rb.w >= SW - 0.01 ? SW + format.bleedMm : rb.x + rb.w;
    const bgBox = toPx({ x: bx0, y: -format.bleedMm, w: bx1 - bx0, h: SH + 2 * format.bleedMm });
    spec.backgrounds.push({ box: bgBox, color: region.background, ...(region.fill ? { gradient: gradientGeometry(region.fill, bgBox) } : {}) });
    for (const frame of region.frames) {
      const p = frame.placement;
      const photo = p ? photos[p.photoId] : undefined;
      if (!p || !photo) continue;
      const fb = frameBoxMm(format, sheet, region.side, frame.rect);
      if (!visible(fb)) continue;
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
      if (frame.border && frame.border.widthPt > 0) spec.borders.push({ box: toPx(fb), widthPx: frame.border.widthPt * PT_TO_MM * k, color: frame.border.color });
    }
    for (const sh of region.shapes ?? []) {
      const widthPx = sh.strokePt * PT_TO_MM * k;
      const { dash, cap } = dashPattern(sh.dash, widthPx);
      const paint = { stroke: sh.stroke, widthPx, dash, cap };
      if (sh.kind === 'line') {
        const e = lineEnds(sh.rect, rb);
        if (!visible({ x: Math.min(e.x1, e.x2), y: Math.min(e.y1, e.y2), w: Math.abs(e.x2 - e.x1), h: Math.abs(e.y2 - e.y1) })) continue;
        spec.shapes.push({ kind: 'line', x1: X(e.x1), y1: Y(e.y1), x2: X(e.x2), y2: Y(e.y2), ...paint });
      } else {
        const box = rectToBox(sh.rect, rb);
        if (!visible(box)) continue;
        spec.shapes.push({ kind: 'box', box: toPx(box), fill: sh.fill, ...paint });
      }
    }
    for (const t of region.texts) {
      if (!t.text.trim()) continue;
      const box = rectToBox(t.rect, rb);
      if (!visible(box)) continue;
      const innerW = t.rotation ? box.h : box.w;
      const innerH = t.rotation ? box.w : box.h;
      const fontPx = t.fontSizePt * PT_TO_MM * k;
      const lines = textLines(t, innerW, measurer());
      spec.texts.push({
        box: toPx(box),
        rotation: t.rotation,
        font: fontCss(t, fontPx),
        fontPx,
        lineHeightPx: fontPx * LINE_HEIGHT,
        offsetPx: valignOffset(t.valign, innerH * k, lines.length, fontPx * LINE_HEIGHT),
        color: t.color,
        align: t.align,
        lines,
      });
    }
  }

  const trimAll: Box = { x: X(0), y: Y(0), w: SW * k, h: SH * k };
  const full: Box = { x: 0, y: 0, w: spec.widthPx, h: spec.heightPx };
  if (opts.viewportMm) {
    const bv = format.bleedMm;
    spec.pieces.push({ suffix: '', box: full, trim: { x: bv * k, y: bv * k, w: (vp.w - 2 * bv) * k, h: (vp.h - 2 * bv) * k } });
    return spec;
  }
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
