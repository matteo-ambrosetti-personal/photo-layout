import type { AlbumFormat, Frame, Photo, Placement, Rect, Region, RegionSide, Rotation, Sheet, TextBox, Tone } from './types';

/**
 * Pure geometry shared by the on-screen editor and the export renderer.
 * Because both sides compute crops from the same functions, the print
 * output matches what is shown on screen.
 */

export const EPS_MM = 0.05;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function sheetSizeMm(format: AlbumFormat, sheet: Pick<Sheet, 'kind'>): { w: number; h: number } {
  if (sheet.kind === 'cover') return { w: format.widthMm * 2 + format.spineMm, h: format.heightMm };
  return { w: format.binding === 'spreads' ? format.widthMm * 2 : format.widthMm, h: format.heightMm };
}

/** Region box in sheet trim coordinates (mm, origin at trim top-left). */
export function regionBoxMm(format: AlbumFormat, sheet: Pick<Sheet, 'kind'>, side: RegionSide): Box {
  const W = format.widthMm;
  const H = format.heightMm;
  const S = format.spineMm;
  const sheetW = sheetSizeMm(format, sheet).w;
  switch (side) {
    case 'full':
      return { x: 0, y: 0, w: sheetW, h: H };
    case 'left':
    case 'back':
      return { x: 0, y: 0, w: W, h: H };
    case 'right':
      return { x: W, y: 0, w: W, h: H };
    case 'spine':
      return { x: W, y: 0, w: S, h: H };
    case 'front':
      return { x: W + S, y: 0, w: W, h: H };
  }
}

export function regionMarginMm(format: AlbumFormat, region: Pick<Region, 'marginMm'>): number {
  return region.marginMm ?? format.marginMm;
}

/** Margins of a region, plus the binding margin on its spine side. */
export interface LayoutCtx {
  bindingMm: number;
  inner: 'left' | 'right' | 'none';
}

export const NO_BINDING: LayoutCtx = { bindingMm: 0, inner: 'none' };

export function bindingSides(ctx: LayoutCtx): { left?: number; right?: number } {
  if (ctx.inner === 'left') return { left: ctx.bindingMm };
  if (ctx.inner === 'right') return { right: ctx.bindingMm };
  return {};
}

/** The hatched binding zone of a region (region-local mm), or null. */
export function bindingZone(region: { w: number; h: number }, ctx: LayoutCtx): Box | null {
  if (ctx.inner === 'none' || ctx.bindingMm <= 0) return null;
  return ctx.inner === 'left' ? { x: 0, y: 0, w: ctx.bindingMm, h: region.h } : { x: region.w - ctx.bindingMm, y: 0, w: ctx.bindingMm, h: region.h };
}

export function regionGapMm(format: AlbumFormat, region: Pick<Region, 'gapMm'>): number {
  return region.gapMm ?? format.gapMm;
}

export function rectToBox(rect: Rect, region: Box): Box {
  return { x: region.x + rect.x * region.w, y: region.y + rect.y * region.h, w: rect.w * region.w, h: rect.h * region.h };
}

export function boxToRect(box: Box, region: Box): Rect {
  return { x: (box.x - region.x) / region.w, y: (box.y - region.y) / region.h, w: box.w / region.w, h: box.h / region.h };
}

/**
 * Frame box in sheet mm. Edges that touch the outer trim edge of the sheet are
 * pushed out into the bleed, so full-bleed photos print without white slivers.
 */
export function frameBoxMm(format: AlbumFormat, sheet: Pick<Sheet, 'kind'>, side: RegionSide, rect: Rect): Box {
  const region = regionBoxMm(format, sheet, side);
  const box = rectToBox(rect, region);
  const { w: SW, h: SH } = sheetSizeMm(format, sheet);
  const b = format.bleedMm;
  let { x, y, w, h } = box;
  if (Math.abs(x) < EPS_MM) {
    x -= b;
    w += b;
  }
  if (Math.abs(y) < EPS_MM) {
    y -= b;
    h += b;
  }
  if (Math.abs(box.x + box.w - SW) < EPS_MM) w += b;
  if (Math.abs(box.y + box.h - SH) < EPS_MM) h += b;
  return { x, y, w, h };
}

export function rotatedSize(w: number, h: number, rot: Rotation): { w: number; h: number } {
  return rot === 90 || rot === 270 ? { w: h, h: w } : { w, h };
}

export interface PlacementLayout {
  /** Displayed (rotated) image box relative to the frame's top-left corner. */
  display: Box;
  /** Part of the frame actually covered by the image. */
  visible: Box;
  /** Visible window in normalised coordinates of the ORIGINAL (unrotated) image. */
  src: Box;
  cx: number;
  cy: number;
  /** Scale of the displayed image relative to its natural size. */
  scale: number;
}

export function clampCentre(c: number, v: number): number {
  if (v <= 1) return Math.min(1 - v / 2, Math.max(v / 2, c));
  return Math.min(v / 2, Math.max(1 - v / 2, c));
}

/**
 * @param fw,fh frame size (any unit)
 * @param imgW,imgH natural size of the oriented image (before user rotation)
 */
export function layoutPlacement(fw: number, fh: number, imgW: number, imgH: number, p: Pick<Placement, 'zoom' | 'cx' | 'cy' | 'rotation' | 'flipH' | 'fit'>): PlacementLayout {
  const { w: iw, h: ih } = rotatedSize(imgW, imgH, p.rotation);
  const s0 = p.fit === 'cover' ? Math.max(fw / iw, fh / ih) : Math.min(fw / iw, fh / ih);
  const scale = s0 * Math.max(0.05, p.zoom);
  const dw = iw * scale;
  const dh = ih * scale;
  const vw = fw / dw;
  const vh = fh / dh;
  const cx = clampCentre(p.cx, vw);
  const cy = clampCentre(p.cy, vh);
  const left = fw / 2 - cx * dw;
  const top = fh / 2 - cy * dh;
  const vx0 = Math.max(0, left);
  const vy0 = Math.max(0, top);
  const vx1 = Math.min(fw, left + dw);
  const vy1 = Math.min(fh, top + dh);
  const visible = { x: vx0, y: vy0, w: Math.max(0, vx1 - vx0), h: Math.max(0, vy1 - vy0) };
  let u0 = (vx0 - left) / dw;
  let u1 = (vx1 - left) / dw;
  const v0 = (vy0 - top) / dh;
  const v1 = (vy1 - top) / dh;
  if (p.flipH) [u0, u1] = [1 - u1, 1 - u0];
  let src: Box;
  switch (p.rotation) {
    case 0:
      src = { x: u0, y: v0, w: u1 - u0, h: v1 - v0 };
      break;
    case 90:
      src = { x: v0, y: 1 - u1, w: v1 - v0, h: u1 - u0 };
      break;
    case 180:
      src = { x: 1 - u1, y: 1 - v1, w: u1 - u0, h: v1 - v0 };
      break;
    case 270:
      src = { x: 1 - v1, y: u0, w: v1 - v0, h: u1 - u0 };
      break;
  }
  return { display: { x: left, y: top, w: dw, h: dh }, visible, src, cx, cy, scale };
}

/** Effective print resolution of a placed photo (pixels per inch). */
export function effectiveDpi(frameWmm: number, frameHmm: number, imgW: number, imgH: number, p: Placement): number {
  const l = layoutPlacement(frameWmm, frameHmm, imgW, imgH, p);
  const { w: iw } = rotatedSize(imgW, imgH, p.rotation);
  return (iw * 25.4) / l.display.w;
}

/**
 * Print resolution of the photo in a frame, as the canvas badge, the inspector, preflight and the
 * export manifest all report it: the frame box includes the bleed on outer edges.
 */
export function frameDpi(format: AlbumFormat, sheet: Pick<Sheet, 'kind'>, side: RegionSide, frame: Pick<Frame, 'rect' | 'placement'>, photo: Pick<Photo, 'width' | 'height'> | undefined): number | null {
  if (!frame.placement || !photo || !photo.width || !photo.height) return null;
  const box = frameBoxMm(format, sheet, side, frame.rect);
  return effectiveDpi(box.w, box.h, photo.width, photo.height, frame.placement);
}

export type DpiLevel = 'good' | 'fair' | 'low';
export function dpiLevel(dpi: number): DpiLevel {
  if (dpi >= 290) return 'good';
  if (dpi >= 200) return 'fair';
  return 'low';
}

/** CSS / canvas filter string for a placement. Same string is used on screen and at export. */
export function toneFilter(p: Pick<Placement, 'tone' | 'brightness' | 'contrast' | 'saturation'>): string {
  const parts: string[] = [];
  if (p.brightness !== 1) parts.push(`brightness(${round3(p.brightness)})`);
  if (p.contrast !== 1) parts.push(`contrast(${round3(p.contrast)})`);
  if (p.saturation !== 1 && p.tone === 'colour') parts.push(`saturate(${round3(p.saturation)})`);
  parts.push(...TONE_FILTERS[p.tone]);
  return parts.length ? parts.join(' ') : 'none';
}

const TONE_FILTERS: Record<Tone, string[]> = {
  colour: [],
  'bw-neutral': ['grayscale(1)'],
  'bw-contrast': ['grayscale(1)', 'contrast(1.3)', 'brightness(1.02)'],
  sepia: ['grayscale(1)', 'sepia(0.55)'],
};

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function crossesFold(format: AlbumFormat, sheet: Sheet, side: RegionSide, rect: Rect): boolean {
  if (side !== 'full') return false;
  const box = rectToBox(rect, regionBoxMm(format, sheet, side));
  const folds: number[] = [];
  if (sheet.kind === 'cover') folds.push(format.widthMm, format.widthMm + format.spineMm);
  else if (format.binding === 'spreads') folds.push(format.widthMm);
  return folds.some((f) => box.x < f - 1 && box.x + box.w > f + 1);
}

/** Is the text box inside the safe area of its region? */
export function textInSafeArea(format: AlbumFormat, sheet: Sheet, side: RegionSide, t: TextBox): boolean {
  const region = regionBoxMm(format, sheet, side);
  const box = rectToBox(t.rect, region);
  const { w: SW, h: SH } = sheetSizeMm(format, sheet);
  const s = format.safeMm;
  return box.x >= s - EPS_MM && box.y >= s - EPS_MM && box.x + box.w <= SW - s + EPS_MM && box.y + box.h <= SH - s + EPS_MM;
}

export const PT_TO_MM = 25.4 / 72;

/** Default placement for a photo dropped into a frame. */
export function newPlacement(photoId: string, tone: Tone = 'colour'): Placement {
  return { photoId, zoom: 1, cx: 0.5, cy: 0.5, rotation: 0, flipH: false, fit: 'cover', tone, brightness: 1, contrast: 1, saturation: 1 };
}

export function frameAspect(format: AlbumFormat, sheet: Sheet, side: RegionSide, frame: Frame): number {
  const b = frameBoxMm(format, sheet, side, frame.rect);
  return b.w / b.h;
}
