import { layoutPlacement, PT_TO_MM, type Box } from '../model/geometry';
import { fontCss, LINE_HEIGHT, textLines } from '../model/text';
import type { TextBox } from '../model/types';
import type { RenderSpec } from '../export/renderSpec';
import { contentOf, isCovered, ownerOf, partnerOf } from './book';
import type { BookDoc, PageContent, PhotoInfo, Size } from './types';

/**
 * One page worked out in millimetres. The screen and the print files both draw from this, so what
 * you see is what is printed.
 */
export interface PageArt {
  photo: { info: PhotoInfo; clip: Box; display: Box; dst: Box; src: Box; turn: 0 | 90 | 180 | 270; dpi: number; frame: Box } | null;
  text: { lines: string[]; box: Box; align: 'center'; color: string; sizePt: number; offset: number; font: string } | null;
}

type Measurer = { font: string; measureText(s: string): { width: number } };

/** White edge around the photo. Never under 5 mm: most home printers cannot print the last 4. */
export function borderMm(page: Size): number {
  return Math.max(5, Math.min(page.w, page.h) * 0.06);
}

export function textSizePt(size: PageContent['size'], page: Size): number {
  const mm = { s: 2.6, m: 4, l: 8 }[size] * (Math.sqrt(page.w * page.h) / 88) ** 0.6;
  return mm / PT_TO_MM;
}

const textBox = (c: PageContent, font: string, page: Size): TextBox => ({ id: '', rect: { x: 0, y: 0, w: 1, h: 1 }, text: c.text.trim(), fontFamily: font, fontSizePt: textSizePt(c.size, page), color: '', align: 'center', weight: 400, italic: false, rotation: 0 });

export function pageArt(doc: BookDoc, pageNo: number, page: Size, m: Measurer): PageArt {
  const own = contentOf(doc, pageNo);
  const covered = isCovered(doc, pageNo);
  const src = covered ? contentOf(doc, ownerOf(pageNo, doc.count)) : own;
  const wide = pageNo > 0 && src.wide && !!src.photo;
  const edge = doc.border ? borderMm(page) : 0;
  const pad = Math.max(edge, 5);
  const measure = (c: PageContent) => {
    const t = textBox(c, doc.font, page);
    const lines = t.text ? textLines(t, page.w - 2 * pad, m) : [];
    return { t, lines, h: lines.length * t.fontSizePt * PT_TO_MM * LINE_HEIGHT };
  };
  const below = (c: PageContent) => (c.place === 'below' && c.text.trim() ? measure(c).h + (doc.border ? edge * 0.6 : pad * 1.4) : 0);
  const reserve = wide ? Math.max(below(own), below(contentOf(doc, partnerOf(pageNo, doc.count)))) : below(own);

  const info = src.photo ? doc.photos.find((p) => p.id === src.photo) : undefined;
  let photo: PageArt['photo'] = null;
  if (info) {
    const W = wide ? page.w * 2 : page.w;
    const frame: Box = { x: edge, y: edge, w: W - 2 * edge, h: page.h - 2 * edge - reserve };
    const right = wide && (pageNo === 1 || (pageNo !== doc.count && pageNo % 2 === 1));
    const off = right ? -page.w : 0;
    const l = layoutPlacement(frame.w, frame.h, info.width, info.height, { zoom: src.zoom, cx: src.cx, cy: src.cy, rotation: src.turn, flipH: false, fit: src.fit });
    const shift = (b: Box): Box => ({ x: b.x + frame.x + off, y: b.y + frame.y, w: b.w, h: b.h });
    const vis = shift(l.visible);
    const x0 = Math.max(0, vis.x);
    const x1 = Math.min(page.w, vis.x + vis.w);
    const across = src.turn % 180 ? info.height : info.width;
    photo = { info, clip: { x: x0, y: vis.y, w: Math.max(0, x1 - x0), h: vis.h }, display: shift(l.display), dst: vis, src: l.src, turn: src.turn, dpi: (across * 25.4) / l.display.w, frame: { ...frame, x: frame.x + off } };
  }

  let text: PageArt['text'] = null;
  if (own.text.trim()) {
    const { t, lines, h } = measure(own);
    const onPhoto = !!photo && own.place === 'over';
    const box: Box = { x: pad, y: pad, w: page.w - 2 * pad, h: page.h - 2 * pad };
    const middle = !photo || (onPhoto && pageNo <= 1);
    text = { lines, box, align: 'center', color: onPhoto && own.ink === 'light' ? '#ffffff' : '#111111', sizePt: t.fontSizePt, offset: (box.h - h) * (middle ? 0.5 : 1), font: doc.font };
  }
  return { photo, text };
}

/** The same page as drawing operations for the render worker. */
export function pageSpec(art: PageArt, page: Size, dpi: number): RenderSpec {
  const k = dpi / 25.4;
  const px = (b: Box): Box => ({ x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k });
  const widthPx = Math.round(page.w * k);
  const heightPx = Math.round(page.h * k);
  const full = { x: 0, y: 0, w: widthPx, h: heightPx };
  const spec: RenderSpec = { widthPx, heightPx, backgrounds: [{ box: full, color: '#ffffff' }], images: [], borders: [], shapes: [], texts: [], pieces: [{ suffix: '', box: full, trim: full }] };
  if (art.photo) spec.images.push({ photoId: art.photo.info.id, clip: px(art.photo.clip), dst: px(art.photo.dst), src: art.photo.src, rotation: art.photo.turn, flipH: false, filter: 'none' });
  if (art.text) {
    const fontPx = art.text.sizePt * PT_TO_MM * k;
    spec.texts.push({ box: px(art.text.box), rotation: 0, font: fontCss({ italic: false, weight: 400, fontFamily: art.text.font }, fontPx), fontPx, lineHeightPx: fontPx * LINE_HEIGHT, offsetPx: art.text.offset * k, color: art.text.color, align: 'center', lines: art.text.lines });
  }
  return spec;
}
