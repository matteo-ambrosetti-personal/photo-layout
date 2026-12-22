import { zlibSync } from 'fflate';
import type { PdfMask } from '../export/pdfWriter';
import { PT_TO_MM } from '../model/geometry';
import { fontCss, LINE_HEIGHT } from '../model/text';
import type { PageArt } from './pageArt';
import type { Slot } from './types';

/**
 * The words of a page as stencils: one bit per dot, at the finest a printer can lay down, instead of
 * being mixed with the photos at 300 dots per inch. That is what keeps tiny words readable. It works
 * with any font and any script the browser can draw.
 */
interface Stencil {
  bits: Uint8Array;
  widthPx: number;
  heightPx: number;
  /** From the start of the words on their line to the lower left corner, and the size, in mm. */
  x: number;
  y: number;
  w: number;
  h: number;
}

const PT = 72 / 25.4;
const MAX_DOTS = 2.4e7;
const MAX_SIDE = 16000;

/** Dots per inch by size: small letters need more of them. */
export const dotsFor = (sizePt: number) => (sizePt <= 6 ? 2400 : sizePt <= 30 ? 1200 : 600);

/** One stencil per piece of text and look, kept for the length of one export. */
export class Stencils {
  private made = new Map<string, Stencil | null>();

  private cut(text: string, sizePt: number, css: (px: number) => string): Stencil | null {
    const key = `${css(100)}|${sizePt}|${text}`;
    const had = this.made.get(key);
    if (had !== undefined) return had;
    let canvas = new OffscreenCanvas(1, 1);
    let ctx = canvas.getContext('2d')!;
    const sizeMm = sizePt * PT_TO_MM;
    const extent = (px: number) => {
      ctx.font = css(px);
      const m = ctx.measureText(text);
      const [left, up] = [Math.ceil(m.actualBoundingBoxLeft) + 2, Math.ceil(m.actualBoundingBoxAscent) + 2];
      return { left, up, w: left + Math.ceil(m.actualBoundingBoxRight) + 2, h: up + Math.ceil(m.actualBoundingBoxDescent) + 2 };
    };
    let px = (sizeMm / 25.4) * dotsFor(sizePt);
    const first = extent(px);
    px *= Math.min(1, Math.sqrt(MAX_DOTS / (first.w * first.h)), MAX_SIDE / first.w, MAX_SIDE / first.h);
    const { left, up, w, h } = extent(px);
    let stencil: Stencil | null = null;
    if (w > 4 && h > 4) {
      canvas = new OffscreenCanvas(w, h);
      ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.font = css(px);
      ctx.fillText(text, left, up);
      const { data } = ctx.getImageData(0, 0, w, h);
      const row = Math.ceil(w / 8);
      const bits = new Uint8Array(row * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 127) bits[y * row + (x >> 3)] |= 128 >> (x & 7);
      const mm = sizeMm / px;
      stencil = { bits, widthPx: w, heightPx: h, x: -left * mm, y: (h - up) * mm, w: w * mm, h: h * mm };
    }
    this.made.set(key, stencil);
    return stencil;
  }

  /** Every word of a page, placed on the sheet. */
  forPage(art: PageArt, slot: Slot, sheetH: number): PdfMask[] {
    const out: PdfMask[] = [];
    const ctx = new OffscreenCanvas(1, 1).getContext('2d')!;
    const put = (text: string, sizePt: number, css: (px: number) => string, color: string, x: number, y: number, angle: number) => {
      const s = this.cut(text, sizePt, css);
      if (!s) return;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      // The lower left corner and the two sides of the stencil, in page millimetres, y downwards.
      let corner = [x + s.x * cos - s.y * sin, y + s.x * sin + s.y * cos];
      let across = [s.w * cos, s.w * sin];
      let upwards = [s.h * sin, -s.h * cos];
      if (slot.turned) {
        corner = [slot.w - corner[0], slot.h - corner[1]];
        across = across.map((v) => -v);
        upwards = upwards.map((v) => -v);
      }
      const matrix = [across[0], -across[1], upwards[0], -upwards[1], slot.x + corner[0], sheetH - slot.y - corner[1]].map((v) => v * PT);
      const c = parseInt(color.slice(1), 16);
      out.push({ bits: s.bits, widthPx: s.widthPx, heightPx: s.heightPx, place: { x: 0, y: 0, w: 0, h: 0 }, matrix, colour: [(c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255] });
    };
    for (const t of art.texts) {
      const css = (px: number) => fontCss({ italic: t.italic, weight: t.weight, fontFamily: t.font }, px);
      const mm = t.sizePt * PT_TO_MM;
      ctx.font = css(1000);
      const m = ctx.measureText('Hg');
      const [asc, desc] = [(m.fontBoundingBoxAscent * mm) / 1000, (m.fontBoundingBoxDescent * mm) / 1000];
      const [cx, cy] = [t.box.x + t.box.w / 2, t.box.y + t.box.h / 2];
      const [w, h] = t.rotation ? [t.box.h, t.box.w] : [t.box.w, t.box.h];
      const turn = (t.rotation * Math.PI) / 180;
      t.lines.forEach((line, i) => {
        if (!line.trim()) return;
        const width = (ctx.measureText(line).width * mm) / 1000;
        const x = -w / 2 + (w - width) * { left: 0, center: 0.5, right: 1 }[t.align];
        const y = -h / 2 + t.offset + mm * i * LINE_HEIGHT + (mm * LINE_HEIGHT - asc - desc) / 2 + asc;
        put(line, t.sizePt, css, t.color, cx + x * Math.cos(turn) - y * Math.sin(turn), cy + x * Math.sin(turn) + y * Math.cos(turn), turn);
      });
    }
    for (const f of art.fine) for (const r of f.runs) put(r.text, f.sizePt, (px) => fontCss({ italic: false, weight: 400, fontFamily: f.font }, px), f.color, r.x, r.y, r.angle);
    return out;
  }
}

export const deflate = (d: Uint8Array) => zlibSync(d);
