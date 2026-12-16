import type { Box } from './geometry';
import type { Dash, Gradient, Rect, Region, Shape, TextBox } from './types';
import { DEFAULT_FONT } from './text';

/** A gentle top-to-bottom fade, the starting point when a page switches to a gradient. */
export function defaultGradient(background: string): Gradient {
  const dark = isDark(background);
  return { type: 'linear', from: background, to: dark ? '#4a4a4c' : '#d9d6cf', angle: 180 };
}

export const GRADIENT_PRESETS: { name: string; g: Gradient }[] = [
  { name: 'Paper', g: { type: 'linear', from: '#ffffff', to: '#e6dfd0', angle: 180 } },
  { name: 'Dusk', g: { type: 'linear', from: '#2b3245', to: '#c98b6b', angle: 180 } },
  { name: 'Sea', g: { type: 'linear', from: '#dfeef0', to: '#5d8aa0', angle: 160 } },
  { name: 'Ink', g: { type: 'radial', from: '#3a3a3c', to: '#0b0b0b', angle: 0 } },
  { name: 'Glow', g: { type: 'radial', from: '#fff8e8', to: '#d6c3a0', angle: 0 } },
  { name: 'Grey', g: { type: 'linear', from: '#f2f2f2', to: '#8c8a86', angle: 90 } },
];

export function isDark(color: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return lum < 110;
}

/** The CSS background of a region: its gradient, or its plain colour. */
export function backgroundCss(r: Pick<Region, 'background' | 'fill'>): string {
  const g = r.fill;
  if (!g) return r.background;
  return g.type === 'radial' ? `radial-gradient(circle farthest-corner at 50% 50%, ${g.from}, ${g.to})` : `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})`;
}

export type GradientGeometry = { type: 'linear'; x0: number; y0: number; x1: number; y1: number; from: string; to: string } | { type: 'radial'; cx: number; cy: number; r: number; from: string; to: string };

/**
 * Where a canvas gradient starts and ends so that it matches the CSS one over the same box:
 * a linear CSS gradient runs through the centre and just reaches the corners; a radial one is a
 * circle reaching the farthest corner.
 */
export function gradientGeometry(g: Gradient, box: Box): GradientGeometry {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  if (g.type === 'radial') return { type: 'radial', cx, cy, r: Math.hypot(box.w / 2, box.h / 2), from: g.from, to: g.to };
  const a = (g.angle * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const half = (Math.abs(box.w * dx) + Math.abs(box.h * dy)) / 2;
  return { type: 'linear', x0: cx - dx * half, y0: cy - dy * half, x1: cx + dx * half, y1: cy + dy * half, from: g.from, to: g.to };
}

/** The two ends of a line, in the same units as the region box. */
export function lineEnds(rect: Rect, rb: Box): { x1: number; y1: number; x2: number; y2: number } {
  return { x1: rb.x + rect.x * rb.w, y1: rb.y + rect.y * rb.h, x2: rb.x + (rect.x + rect.w) * rb.w, y2: rb.y + (rect.y + rect.h) * rb.h };
}

/** Dash pattern and line cap for a stroke of the given width (same units). */
export function dashPattern(dash: Dash, width: number): { dash: number[]; cap: 'butt' | 'round' } {
  if (dash === 'dashed') return { dash: [width * 3, width * 2], cap: 'butt' };
  // Round caps on zero-length dashes draw dots.
  if (dash === 'dotted') return { dash: [0.001, width * 2], cap: 'round' };
  return { dash: [], cap: 'butt' };
}

/** A new line across the middle of the page, or a box in its centre. */
export function newShape(kind: Shape['kind'], id: string, rb: { w: number; h: number }, dark: boolean): Shape {
  const stroke = dark ? '#f2f0ea' : '#222222';
  if (kind === 'line') return { id, kind, rect: { x: 0.2, y: 0.5, w: 0.6, h: 0 }, stroke, strokePt: 1, dash: 'solid', fill: null };
  const side = Math.min(0.4 * rb.w, 0.4 * rb.h);
  const w = side / rb.w;
  const h = side / rb.h;
  return { id, kind, rect: { x: 0.5 - w / 2, y: 0.5 - h / 2, w, h }, stroke, strokePt: 1, dash: 'solid', fill: null };
}

/**
 * A new text box in the default font. Without `at` it sits across the middle of the page; with
 * `at` (a point on the page, 0 to 1) it is centred there, kept inside the page.
 */
export function newTextBox(id: string, region: Pick<Region, 'side' | 'background' | 'fill'>, rb: { w: number; h: number }, at?: { x: number; y: number }): TextBox {
  const w = 0.7;
  const h = Math.min(0.16, 30 / rb.h);
  const clamp = (v: number, size: number) => Math.min(1 - size, Math.max(0, v - size / 2));
  const t: TextBox = {
    id,
    rect: at ? { x: clamp(at.x, w), y: clamp(at.y, h), w, h } : { x: 0.15, y: 0.42, w, h },
    text: 'Your title',
    fontFamily: DEFAULT_FONT,
    fontSource: 'bundled',
    fontSizePt: 24,
    color: isDark(region.fill?.from ?? region.background) ? '#f2f0ea' : '#222222',
    align: 'center',
    valign: 'middle',
    weight: 400,
    italic: false,
    rotation: region.side === 'spine' ? -90 : 0,
  };
  if (region.side === 'spine') t.rect = { x: 0.05, y: 0.15, w: 0.9, h: 0.7 };
  return t;
}

/** Moves a rect from one region box to another, keeping it in the same place on the sheet. */
export function rebaseRect(rect: Rect, from: Box, to: Box): Rect {
  return {
    x: (from.x + rect.x * from.w - to.x) / to.w,
    y: (from.y + rect.y * from.h - to.y) / to.h,
    w: (rect.w * from.w) / to.w,
    h: (rect.h * from.h) / to.h,
  };
}

/** Where to line a text, line or box up on its page. */
export type AlignTo = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** The ends of a rect in normalised units (a line's width or height can be negative). */
function extent(r: Rect) {
  return { x0: Math.min(r.x, r.x + r.w), x1: Math.max(r.x, r.x + r.w), y0: Math.min(r.y, r.y + r.h), y1: Math.max(r.y, r.y + r.h) };
}

/** Moves a rect by `dxMm`, `dyMm` on a page of `rb` mm, never further off the page than it already is. */
export function moveRect(rect: Rect, rb: { w: number; h: number }, dxMm: number, dyMm: number): Rect {
  const e = extent(rect);
  const dx = Math.min(Math.max(0, 1 - e.x1), Math.max(Math.min(0, -e.x0), dxMm / rb.w));
  const dy = Math.min(Math.max(0, 1 - e.y1), Math.max(Math.min(0, -e.y0), dyMm / rb.h));
  return { ...rect, x: rect.x + dx, y: rect.y + dy };
}

/** Lines a rect up with the page's margins: its left edge, centre or right edge; its top, middle or bottom. */
export function alignRect(rect: Rect, rb: { w: number; h: number }, marginMm: number, to: AlignTo): Rect {
  const e = extent(rect);
  const mx = marginMm / rb.w;
  const my = marginMm / rb.h;
  const dx = to === 'left' ? mx - e.x0 : to === 'right' ? 1 - mx - e.x1 : to === 'center' ? 0.5 - (e.x0 + e.x1) / 2 : 0;
  const dy = to === 'top' ? my - e.y0 : to === 'bottom' ? 1 - my - e.y1 : to === 'middle' ? 0.5 - (e.y0 + e.y1) / 2 : 0;
  return { ...rect, x: rect.x + dx, y: rect.y + dy };
}

/** Where a copy goes: `stepMm` lower and to the right, or the other way where the page ends. */
export function copyRect(rect: Rect, rb: { w: number; h: number }, stepMm = 5): Rect {
  const e = extent(rect);
  const sx = e.x1 + stepMm / rb.w <= 1 ? stepMm : -stepMm;
  const sy = e.y1 + stepMm / rb.h <= 1 ? stepMm : -stepMm;
  return moveRect(rect, rb, sx, sy);
}
