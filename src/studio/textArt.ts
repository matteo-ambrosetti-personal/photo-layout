import { PT_TO_MM, type Box } from '../model/geometry';
import { fontCss, LINE_HEIGHT, TEXT_LAYOUT_SCALE, textLines } from '../model/text';
import type { Size } from './types';

export { LINE_HEIGHT };

export interface TextArt {
  lines: string[];
  box: Box;
  align: 'left' | 'center' | 'right';
  color: string;
  sizePt: number;
  /** From the top of the box to the first line, in mm. */
  offset: number;
  font: string;
  weight: 400 | 700;
  italic: boolean;
  /** -90 reads upwards. */
  rotation: 0 | -90;
}

export interface ShapeArt {
  box: Box;
  fill: string | null;
  stroke: string | null;
  widthMm: number;
}

export type Measurer = { font: string; measureText(s: string): { width: number } };

/** Size of words at scale 1, in points: 4 mm on a page of a mini zine, a little more on larger pages. */
export const textUnitPt = (page: Size): number => (4 * (Math.sqrt(page.w * page.h) / 88) ** 0.6) / PT_TO_MM;

/** Black or white, whichever reads better on a colour. */
export function inkOn(background: string): string {
  const n = parseInt(background.slice(1), 16);
  const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 140 ? '#111111' : '#ffffff';
}

export interface Line {
  text: string;
  scale: number;
  bold?: boolean;
  italic?: boolean;
  /** Space above, as a part of its own line height. */
  gap?: number;
}

export interface SetText {
  height: number;
  /** Whether the words had to shrink to fit. */
  shrunk: boolean;
  place(box: Box, align: TextArt['align'], at: 'top' | 'middle' | 'bottom', color: string): TextArt[];
}

/** Breaks words into lines and makes them smaller, all together, until they fit the width and height. */
export function setText(items: Line[], font: string, unitPt: number, width: number, height: number, m: Measurer): SetText {
  const list = items.filter((i) => i.text.trim());
  const attempt = (k: number) => {
    let h = 0;
    let fits = true;
    const parts = list.map((i, n) => {
      const sizePt = i.scale * unitPt * k;
      const weight: 400 | 700 = i.bold ? 700 : 400;
      const lines = textLines({ id: '', rect: { x: 0, y: 0, w: 1, h: 1 }, text: i.text.trim(), fontFamily: font, fontSizePt: sizePt, color: '', align: 'left', weight, italic: !!i.italic, rotation: 0 }, width, m);
      m.font = fontCss({ italic: !!i.italic, weight, fontFamily: font }, sizePt * PT_TO_MM * TEXT_LAYOUT_SCALE);
      if (lines.some((l) => m.measureText(l).width > width * TEXT_LAYOUT_SCALE * 1.001)) fits = false;
      const lineH = sizePt * PT_TO_MM * LINE_HEIGHT;
      const y = h + (n ? (i.gap ?? 0.3) * lineH : 0);
      h = y + lines.length * lineH;
      return { lines, sizePt, weight, italic: !!i.italic, y };
    });
    return { parts, h, fits: fits && h <= height + 0.01 };
  };
  let k = 1;
  let got = attempt(k);
  while (!got.fits && k > 0.2) got = attempt((k *= 0.94));
  return {
    height: got.h,
    shrunk: k < 1,
    place: (box, align, at, color) => {
      const start = (box.h - got.h) * { top: 0, middle: 0.5, bottom: 1 }[at];
      return got.parts.map((p) => ({ lines: p.lines, box, align, color, sizePt: p.sizePt, offset: start + p.y, font, weight: p.weight, italic: p.italic, rotation: 0 }));
    },
  };
}
