import type { Rect, TextBox } from './types';
import { PT_TO_MM, rectToBox, type Box } from './geometry';

/** Pixels per millimetre used to compute line breaks, identical on screen and at export. */
export const TEXT_LAYOUT_SCALE = 10;
export const LINE_HEIGHT = 1.25;

/** The font new text starts in, and the one text falls back to when its own font is missing. */
export const DEFAULT_FONT = 'Cormorant Garamond';

/** A CSS font-family list for a text: its own font, then the default. */
export function fontStack(family: string): string {
  return family === DEFAULT_FONT ? `"${family}", serif` : `"${family}", "${DEFAULT_FONT}", serif`;
}

export function fontCss(t: Pick<TextBox, 'italic' | 'weight' | 'fontFamily'>, px: number): string {
  return `${t.italic ? 'italic ' : ''}${t.weight} ${px}px ${fontStack(t.fontFamily)}`;
}

/** Greedy word wrap. `measure` returns the width of a string in the same unit as maxWidth. */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/([^\S\u00a0]+)/).filter((w) => w.length);
    let line = '';
    for (const w of words) {
      const candidate = line + w;
      if (line && measure(candidate.trimEnd()) > maxWidth && w.trim()) {
        lines.push(line.trimEnd());
        line = w.trimStart();
      } else line = candidate;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

/** How far down the box the first line starts, so the lines sit at the top, middle or bottom (a negative value when they overflow). */
export function valignOffset(valign: TextBox['valign'], boxH: number, lines: number, lineH: number): number {
  const k = valign === 'middle' ? 0.5 : valign === 'bottom' ? 1 : 0;
  return (boxH - lines * lineH) * k;
}

/** The height of a text's lines in mm, for fitting the box to them. */
export function textHeightMm(t: Pick<TextBox, 'fontSizePt'>, lines: number): number {
  return lines * t.fontSizePt * PT_TO_MM * LINE_HEIGHT;
}

/** Line breaks for a text box whose (unrotated) width is `widthMm`. */
export function textLines(t: TextBox, widthMm: number, ctx: { font: string; measureText(s: string): { width: number } }): string[] {
  const px = t.fontSizePt * PT_TO_MM * TEXT_LAYOUT_SCALE;
  ctx.font = fontCss(t, px);
  return wrapText(t.text, widthMm * TEXT_LAYOUT_SCALE, (s) => ctx.measureText(s).width);
}

/** The text's box made just tall enough for its lines, staying where the lines sit (top, middle or bottom). */
export function fitTextRect(t: TextBox, rb: Box, ctx: { font: string; measureText(s: string): { width: number } }): Rect {
  const box = rectToBox(t.rect, rb);
  const rotated = t.rotation !== 0;
  const lines = textLines(t, rotated ? box.h : box.w, ctx).length;
  const need = Math.ceil(textHeightMm(t, lines) * 2) / 2;
  if (rotated) return { ...t.rect, x: t.rect.x + (t.rect.w - need / rb.w) / 2, w: need / rb.w };
  const k = t.valign === 'middle' ? 0.5 : t.valign === 'bottom' ? 1 : 0;
  return { ...t.rect, y: t.rect.y + (t.rect.h - need / rb.h) * k, h: need / rb.h };
}
