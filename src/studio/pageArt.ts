import { layoutPlacement, PT_TO_MM, type Box } from '../model/geometry';
import { fontCss, LINE_HEIGHT, textLines } from '../model/text';
import type { TextBox } from '../model/types';
import type { RenderSpec } from '../export/renderSpec';
import { contentOf, ownerOf, partnerOf } from './book';
import { NO_SHIFT, type Shift } from './thickness';
import type { BookDoc, PageContent, PhotoInfo, Size } from './types';

/**
 * One page worked out in millimetres. The screen and the print files both draw from this, so what
 * you see is what is printed.
 */
export interface PageArt {
  background: string;
  photo: { info: PhotoInfo; clip: Box; display: Box; dst: Box; src: Box; turn: 0 | 90 | 180 | 270; dpi: number; frame: Box } | null;
  text: { lines: string[]; box: Box; align: PageContent['align']; color: string; sizePt: number; offset: number; font: string; weight: 400 | 700; italic: boolean } | null;
}

type Measurer = { font: string; measureText(s: string): { width: number } };

/** The empty edge around the photos, in mm. */
export const borderMm = (percent: number, page: Size): number => (percent / 100) * Math.min(page.w, page.h);

/** Size of one step of `scale`, in points: 4 mm on a page of a mini zine, a little more on larger pages. */
export const textUnitPt = (page: Size): number => (4 * (Math.sqrt(page.w * page.h) / 88) ** 0.6) / PT_TO_MM;

/** Black or white, whichever reads better on a colour. */
export function inkOn(background: string): string {
  const n = parseInt(background.slice(1), 16);
  const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 140 ? '#111111' : '#ffffff';
}

/** Where the words of a page go, once the photo it shows is known. */
export function wordsPlace(c: PageContent, pageNo: number, shown: PageContent | null): { over: boolean; at: 'top' | 'middle' | 'bottom' } {
  if (!shown) return { over: false, at: c.valign ?? 'middle' };
  const over = c.place === 'over' || shown.fit === 'full' || c.valign === 'middle';
  return { over, at: c.valign ?? (over && pageNo <= 1 ? 'middle' : 'bottom') };
}

/** Pages are drawn as they will be read; `shift` is for the printed sheet, where they move to make up for the paper. */
export function pageArt(doc: BookDoc, pageNo: number, page: Size, m: Measurer, shift: Shift = NO_SHIFT): PageArt {
  const own = contentOf(doc, pageNo);
  const src = contentOf(doc, ownerOf(doc, pageNo));
  const wide = pageNo > 0 && src.wide && !!src.photo;
  const info = src.photo ? doc.photos.find((p) => p.id === src.photo) : undefined;
  const full = src.fit === 'full';
  const border = borderMm(doc.border, page);
  const edge = full ? 0 : border;
  const pad = Math.max(border, Math.min(page.w, page.h) * 0.05);
  const measure = (c: PageContent) => {
    const t: TextBox = { id: '', rect: { x: 0, y: 0, w: 1, h: 1 }, text: c.text.trim(), fontFamily: c.font ?? doc.font, fontSizePt: c.scale * textUnitPt(page), color: '', align: c.align, weight: c.bold ? 700 : 400, italic: c.italic, rotation: 0 };
    const lines = t.text ? textLines(t, page.w - 2 * pad, m) : [];
    return { t, lines, h: lines.length * t.fontSizePt * PT_TO_MM * LINE_HEIGHT };
  };
  /** Room the photo leaves for words beside it. Both halves of a wide photo leave the same. */
  const room = (n: number, at: 'top' | 'bottom') => {
    const c = contentOf(doc, n);
    const p = wordsPlace(c, n, src);
    return c.text.trim() && !p.over && p.at === at ? measure(c).h + pad - edge + pad * 0.6 : 0;
  };
  const both = wide ? [pageNo, partnerOf(pageNo, doc.count)] : [pageNo];
  const top = Math.max(...both.map((n) => room(n, 'top')));
  const bottom = Math.max(...both.map((n) => room(n, 'bottom')));

  let photo: PageArt['photo'] = null;
  if (info) {
    const W = wide ? page.w * 2 : page.w;
    const move = wide ? shift.across : shift.page;
    // A photo that reaches the page's edges grows by what it moves, so no bare strip is left.
    const grow = !wide && edge === 0 && src.fit !== 'contain' ? Math.abs(move) : 0;
    const frame: Box = { x: edge - grow, y: edge + top, w: W - 2 * edge + 2 * grow, h: Math.max(1, page.h - 2 * edge - top - bottom) };
    const right = wide && (pageNo === 1 || (pageNo !== doc.count && pageNo % 2 === 1));
    const off = (right ? -page.w : 0) + move;
    const l = layoutPlacement(frame.w, frame.h, info.width, info.height, { zoom: src.zoom, cx: src.cx, cy: src.cy, rotation: src.turn, flipH: false, fit: src.fit === 'contain' ? 'contain' : 'cover' });
    const place = (b: Box): Box => ({ x: b.x + frame.x + off, y: b.y + frame.y, w: b.w, h: b.h });
    const vis = place(l.visible);
    const x0 = Math.max(0, vis.x);
    const x1 = Math.min(page.w, vis.x + vis.w);
    const across = src.turn % 180 ? info.height : info.width;
    photo = { info, clip: { x: x0, y: vis.y, w: Math.max(0, x1 - x0), h: vis.h }, display: place(l.display), dst: vis, src: l.src, turn: src.turn, dpi: (across * 25.4) / l.display.w, frame: { ...frame, x: frame.x + off } };
  }

  const background = own.background ?? doc.background;
  let text: PageArt['text'] = null;
  if (own.text.trim()) {
    const { t, lines, h } = measure(own);
    const { over, at } = wordsPlace(own, pageNo, photo ? src : null);
    const box: Box = { x: pad + shift.page, y: pad, w: page.w - 2 * pad, h: page.h - 2 * pad };
    text = { lines, box, align: own.align, color: own.color ?? (over && photo ? '#ffffff' : inkOn(background)), sizePt: t.fontSizePt, offset: (box.h - h) * { top: 0, middle: 0.5, bottom: 1 }[at], font: t.fontFamily, weight: t.weight, italic: t.italic };
  }
  return { background, photo, text };
}

/** The same page as drawing operations for the render worker. */
export function pageSpec(art: PageArt, page: Size, dpi: number): RenderSpec {
  const k = dpi / 25.4;
  const px = (b: Box): Box => ({ x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k });
  const widthPx = Math.round(page.w * k);
  const heightPx = Math.round(page.h * k);
  const full = { x: 0, y: 0, w: widthPx, h: heightPx };
  const spec: RenderSpec = { widthPx, heightPx, backgrounds: [{ box: full, color: art.background }], images: [], borders: [], shapes: [], texts: [], pieces: [{ suffix: '', box: full, trim: full }] };
  if (art.photo) spec.images.push({ photoId: art.photo.info.id, clip: px(art.photo.clip), dst: px(art.photo.dst), src: art.photo.src, rotation: art.photo.turn, flipH: false, filter: 'none' });
  if (art.text) {
    const fontPx = art.text.sizePt * PT_TO_MM * k;
    spec.texts.push({ box: px(art.text.box), rotation: 0, font: fontCss({ italic: art.text.italic, weight: art.text.weight, fontFamily: art.text.font }, fontPx), fontPx, lineHeightPx: fontPx * LINE_HEIGHT, offsetPx: art.text.offset * k, color: art.text.color, align: art.text.align, lines: art.text.lines });
  }
  return spec;
}
