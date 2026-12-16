import type { TextBox } from './types';
import { PT_TO_MM } from './geometry';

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
    const words = para.split(/(\s+)/).filter((w) => w.length);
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

/** Line breaks for a text box whose (unrotated) width is `widthMm`. */
export function textLines(t: TextBox, widthMm: number, ctx: { font: string; measureText(s: string): { width: number } }): string[] {
  const px = t.fontSizePt * PT_TO_MM * TEXT_LAYOUT_SCALE;
  ctx.font = fontCss(t, px);
  return wrapText(t.text, widthMm * TEXT_LAYOUT_SCALE, (s) => ctx.measureText(s).width);
}
