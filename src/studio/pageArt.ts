import { layoutPlacement, PT_TO_MM, type Box } from '../model/geometry';
import { fontCss } from '../model/text';
import type { RenderSpec } from '../export/renderSpec';
import { contentOf, hasWords, isCover, isCovered, ownerOf, partnerOf, shownFrames } from './book';
import { coverArt } from './coverArt';
import { extrasArt, type FineArt, type PathArt, type PieceArt } from './extras';
import { filmArt, filmPages, filmPlace } from './films';
import { framesIn, gapsIn, hasGaps } from './layouts';
import { inkOn, LINE_HEIGHT, setText, textUnitPt, type Measurer, type ShapeArt, type TextArt } from './textArt';
import { NO_SHIFT, type Shift } from './thickness';
import type { BookDoc, PageContent, PhotoInfo, Side, Size } from './types';

/**
 * One page worked out in millimetres. The screen and the print files both draw from this, so what
 * you see is what is printed.
 */
export interface PageArt {
  background: string;
  /** Every place for a photo, by its number in the page's list, filled or not. */
  frames: { index: number; box: Box }[];
  /** Empty places of the layout that take words, in the order of the page's texts. */
  gaps: Box[];
  photos: { index: number; info: PhotoInfo; clip: Box; display: Box; dst: Box; src: Box; turn: 0 | 90 | 180 | 270; dpi: number; frame: Box; tone: string | null }[];
  /** Drawn over the photos and under the words. */
  shapes: ShapeArt[];
  /** Where the photos without colours get them back. */
  reveal: PathArt[];
  /** Pieces of the photos drawn again elsewhere, over the photos and under all the rest. */
  pieces: PieceArt[];
  /** Drawn lines, under the words. */
  paths: PathArt[];
  texts: TextArt[];
  fine: FineArt[];
}

/** Below this many dots per inch a photo looks soft in print. */
export const SOFT_DPI = 150;

/** A percentage of the page's short side, in mm. */
export const partMm = (percent: number, page: Size): number => (percent / 100) * Math.min(page.w, page.h);
/** The border, or the space between photos, in mm. A border in mm leaves at least a little of a small page. */
export const edgeMm = (doc: Pick<BookDoc, 'edgeUnit' | 'border' | 'gap'>, which: 'border' | 'gap', page: Size): number => Math.min(doc.edgeUnit === 'mm' ? doc[which] : partMm(doc[which], page), partMm(45, page));

/** Where the words of an inner page go. */
export function wordsPlace(c: PageContent, hasPhoto: boolean, across = false): { where: 'page' | 'over' | 'beside' | 'gaps'; side: Side; at: 'top' | 'middle' | 'bottom' } {
  // A photo over two pages leaves room only above or under it.
  const side = across && (c.side === 'left' || c.side === 'right') ? 'bottom' : c.side;
  if (c.place === 'gaps' && !across && hasGaps(c.layout)) return { where: 'gaps', side, at: c.valign ?? 'middle' };
  if (!hasPhoto) return { where: 'page', side, at: c.valign ?? 'middle' };
  if (c.place === 'over') return { where: 'over', side, at: c.valign ?? 'bottom' };
  return { where: 'beside', side, at: c.valign ?? (side === 'left' || side === 'right' ? 'middle' : 'top') };
}

/** Share of the page's width for words on the left or right of a photo, unless set. */
const SIDE_ROOM = 40;

/** Home printers leave about 4 mm white, so numbers keep clear of it. */
const NUMBER_INSET = 4.5;

/** Pages are drawn as they will be read; `shift` is for the printed sheet, where they move to make up for the paper. */
export function pageArt(doc: BookDoc, pageNo: number, paper: Size, m: Measurer, shift: Shift = NO_SHIFT): PageArt {
  // A page printed a little wider or narrower than the others holds the same picture as on screen, in its middle.
  const inset = shift.inset ?? 0;
  const page = { w: paper.w - 2 * inset, h: paper.h };
  const dx = shift.page + inset;
  const own = contentOf(doc, pageNo);
  const owner = ownerOf(doc, pageNo);
  const src = contentOf(doc, owner);
  const shown = shownFrames(src);
  const across = pageNo > 0 && src.across !== null && !!src.frames[src.across]?.photo;
  const hasPhoto = shown.some((i) => src.frames[i]?.photo);
  const unit = textUnitPt(page);
  const edge = src.bleed ? 0 : edgeMm(doc, 'border', page);
  const pad = Math.max(edgeMm(doc, 'border', page), partMm(5, page));
  const both = across ? [pageNo, partnerOf(pageNo, doc.count)] : [pageNo];

  const { numbers } = doc;
  const numbered = (n: number) => n > 0 && (numbers.covers || !isCover(doc, n));
  const numberPt = 0.75 * numbers.scale * unit;
  const numberMm = numberPt * PT_TO_MM * LINE_HEIGHT;
  const numberY = NUMBER_INSET + numbers.y * Math.max(0, page.h - 2 * NUMBER_INSET - numberMm);
  /** Near the top or bottom a page number has a strip of its own, unless the photos reach the edges. Further in it lies on them. */
  const strip = (n: number, at: 'top' | 'bottom') => {
    if (numbers.on !== 'page' || !numbered(n) || (numbers.y < 0.5) !== (at === 'top')) return 0;
    const deep = (at === 'top' ? numberY : page.h - numberY - numberMm) + numberMm + 1;
    return deep <= Math.max(0.2 * page.h, NUMBER_INSET + numberMm + 1.01) ? deep : 0;
  };
  const clear = (at: 'top' | 'bottom') => Math.max(pad, strip(pageNo, at));

  const width = page.w - 2 * pad;
  const wordsOf = (c: PageContent, h: number, w = width) => setText([{ text: c.text, scale: c.scale, bold: c.bold, italic: c.italic }], c.font ?? doc.font, unit, w, h, m);
  /** Room the photos leave for words beside them. Both halves of a photo that runs across leave the same. */
  const room = (n: number, at: Side) => {
    const c = contentOf(doc, n);
    const p = wordsPlace(c, hasPhoto, across);
    if (isCover(doc, n) || !c.text.trim() || p.where !== 'beside' || p.side !== at) return 0;
    if (at === 'left' || at === 'right') return Math.max(((c.room || SIDE_ROOM) / 100) * page.w, pad + 2);
    const start = Math.max(pad, strip(n, at));
    return c.room ? Math.max((c.room / 100) * page.h, start + 2) : wordsOf(c, page.h * 0.75 - start).height + start + pad * 0.6;
  };
  const top = Math.max(edge, ...both.map((n) => Math.max(room(n, 'top'), src.bleed ? 0 : strip(n, 'top'))));
  const bottom = Math.max(edge, ...both.map((n) => Math.max(room(n, 'bottom'), src.bleed ? 0 : strip(n, 'bottom'))));

  const left = Math.max(edge, room(pageNo, 'left'));
  const right = Math.max(edge, room(pageNo, 'right'));

  const rightHalf = across && (pageNo === 1 || (pageNo !== doc.count && pageNo % 2 === 1));
  const move = across ? shift.across + (rightHalf ? 0 : 2 * inset) : dx;
  // Photos that reach the page's edges grow by what they move, so no bare strip is left.
  const grow = edge > 0 ? 0 : across ? (shift.spill ?? 0) : Math.abs(shift.page) + Math.max(0, inset);
  const area: Box = { x: left - grow + move - (rightHalf ? page.w : 0), y: top, w: Math.max(1, (across ? 2 : 1) * page.w - left - right + 2 * grow), h: Math.max(1, page.h - top - bottom) };
  const boxes = across ? [area] : framesIn(src.layout, area, edgeMm(doc, 'gap', page));
  const frames = shown.map((index, i) => ({ index, box: boxes[i] }));
  const gaps = across ? [] : gapsIn(src.layout, area, edgeMm(doc, 'gap', page));
  const photos = frames.flatMap(({ index, box }): PageArt['photos'] => {
    const f = src.frames[index];
    const info = f?.photo ? doc.photos.find((p) => p.id === f.photo) : undefined;
    if (!info) return [];
    const l = layoutPlacement(box.w, box.h, info.width, info.height, { zoom: f.zoom, cx: f.cx, cy: f.cy, rotation: f.turn, flipH: false, fit: f.fit });
    const place = (b: Box): Box => ({ x: b.x + box.x, y: b.y + box.y, w: b.w, h: b.h });
    const vis = place(l.visible);
    const x0 = Math.max(0, vis.x);
    const x1 = Math.min(paper.w, vis.x + vis.w);
    const long = f.turn % 180 ? info.height : info.width;
    return [{ index, info, clip: { x: x0, y: vis.y, w: Math.max(0, x1 - x0), h: vis.h }, display: place(l.display), dst: vis, src: l.src, turn: f.turn, dpi: (long * 25.4) / l.display.w, frame: box, tone: f.tone === 'colour' ? null : f.tone === 'mono' ? '#000000' : f.ink }];
  });

  const background = own.background ?? doc.background;
  // Words on a photo keep clear of its edges, not only of the page's.
  const within = photos.length ? edgeMm(doc, 'border', page) + partMm(5, page) : pad;
  const shapes: ShapeArt[] = [];
  const texts: TextArt[] = [];
  if (isCover(doc, pageNo)) {
    const art = coverArt(doc, pageNo === 1 ? doc.front : doc.back, page, { pad: within, clearBottom: Math.max(within, clear('bottom')), onPhoto: photos.length > 0, background, dx }, m);
    shapes.push(...art.shapes);
    texts.push(...art.texts);
  } else if (hasWords(own)) {
    const { where, side, at } = wordsPlace(own, photos.length > 0, across);
    const start = clear('top');
    const end = clear('bottom');
    const color = own.color ?? (where === 'over' ? '#ffffff' : inkOn(background));
    const write = (text: string, b: Box, valign: typeof at) => texts.push(...wordsOf({ ...own, text }, b.h, b.w).place({ ...b, x: b.x + dx }, own.align, valign, color));
    if (where === 'gaps') {
      // The gaps have moved with the photos already.
      gaps.forEach((g, i) => {
        const text = i ? (own.more[i - 1] ?? '') : own.text;
        const by = partMm(2, page);
        if (text.trim()) write(text, { x: g.x - move + by, y: g.y + by, w: g.w - 2 * by, h: g.h - 2 * by }, at);
      });
    } else if (own.text.trim()) {
      const air = pad * 0.6;
      const tall = { y: start, h: page.h - start - end };
      const strips: Record<Side, Box> = {
        top: { x: pad, y: start, w: width, h: Math.max(2, top - start - (own.room ? 0 : air)) },
        bottom: { x: pad, y: page.h - bottom + air, w: width, h: Math.max(2, bottom - end - air) },
        left: { x: pad, w: Math.max(2, left - pad - air), ...tall },
        right: { x: page.w - right + air, w: Math.max(2, right - pad - air), ...tall },
      };
      const whole = { x: within, y: Math.max(within, start), w: page.w - 2 * within, h: page.h - Math.max(within, start) - Math.max(within, end) };
      write(own.text, where === 'beside' ? strips[side] : whole, at);
    }
  }

  if (numbers.on !== 'off' && numbered(pageNo)) {
    // The spine is on the left of odd pages.
    const spineLeft = pageNo % 2 === 1;
    const align = numbers.h === 'centre' ? 'center' : (numbers.h === 'outside') === spineLeft ? 'right' : 'left';
    const put = (n: number, box: Box, color: string) => texts.push(...setText([{ text: String(n), scale: 0.75 * numbers.scale }], doc.font, unit, box.w, box.h, m).place(box, align, 'middle', numbers.color ?? color));
    if (numbers.on === 'page') {
      const side = Math.max(NUMBER_INSET, edge || pad);
      const box = { x: side + dx, y: numberY, w: page.w - 2 * side, h: numberMm };
      const at = box.x + { left: numberMm, center: box.w / 2, right: box.w - numberMm }[align];
      const mid = numberY + numberMm / 2;
      put(pageNo, box, photos.some(({ clip: c }) => at > c.x && at < c.x + c.w && mid > c.y && mid < c.y + c.h) ? '#ffffff' : inkOn(background));
    } else if (owner === pageNo) {
      let n = photosBefore(doc, pageNo);
      for (const p of photos) {
        const gap = Math.max(1.2, NUMBER_INSET - Math.min(p.clip.x, paper.w - p.clip.x - p.clip.w, p.clip.y, page.h - p.clip.y - p.clip.h));
        put(++n, { x: p.clip.x + gap, y: p.clip.y + gap + numbers.y * Math.max(0, p.clip.h - 2 * gap - numberMm), w: p.clip.w - 2 * gap, h: numberMm }, '#ffffff');
      }
    }
  }
  const extras = extrasArt(own, page, dx, m);
  const side = pageNo % 2 ? 'odd' : 'even';
  const film = doc.films[side];
  if (film && pageNo > 0 && !isCover(doc, pageNo)) {
    const at = filmPlace(film, pageNo, page);
    const onPhoto = photos.some(({ clip: c }) => at.x + at.r > c.x && at.x - at.r < c.x + c.w && at.y + at.r > c.y && at.y - at.r < c.y + c.h);
    const roll = filmPages(side, doc.count);
    extras.paths.push(...filmArt(film, roll.indexOf(pageNo) / Math.max(1, roll.length - 1), { ...at, x: at.x + dx }, film.color ?? (onPhoto ? null : inkOn(background))));
  }
  return { background, frames, gaps, photos, shapes, reveal: photos.some((p) => p.tone) ? extras.reveal : [], pieces: photos.length ? extras.pieces : [], paths: extras.paths, texts: [...texts, ...extras.texts], fine: extras.fine };
}

/** How many numbered pictures come before a page. */
function photosBefore(doc: BookDoc, pageNo: number): number {
  let n = 0;
  for (let p = 1; p < pageNo; p++) {
    if (isCovered(doc, p) || (isCover(doc, p) && !doc.numbers.covers)) continue;
    const c = contentOf(doc, p);
    n += shownFrames(c).filter((i) => c.frames[i]?.photo).length;
  }
  return n;
}

/** The frame at a point of the page, or the nearest one. */
export function frameAt(art: PageArt, x: number, y: number): number {
  const away = ({ box: b }: PageArt['frames'][0]) => Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h));
  return art.frames.reduce((best, f) => (away(f) < away(best) ? f : best), art.frames[0]).index;
}

export const isBlank = (art: PageArt) => !art.photos.length && !art.shapes.length && !art.texts.length && !art.paths.length && !art.fine.length && art.background === '#ffffff';

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** The same page as drawing operations for the render worker. */
export function pageSpec(art: PageArt, page: Size, dpi: number): RenderSpec {
  const k = dpi / 25.4;
  const px = (b: Box): Box => ({ x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k });
  const widthPx = Math.round(page.w * k);
  const heightPx = Math.round(page.h * k);
  const full = { x: 0, y: 0, w: widthPx, h: heightPx };
  return {
    widthPx,
    heightPx,
    backgrounds: [{ box: full, color: art.background }],
    images: art.photos.map((p) => ({ photoId: p.info.id, clip: px(p.clip), dst: px(p.dst), src: p.src, rotation: p.turn, flipH: false, filter: 'none', ink: p.tone ? channels(p.tone) : undefined })),
    borders: [],
    shapes: art.shapes.map((s) => ({ kind: 'box', box: px(s.box), fill: s.fill, stroke: s.stroke ?? '#000000', widthPx: s.stroke ? s.widthMm * k : 0, dash: [], cap: 'butt' })),
    moved: art.pieces.map((p) => ({ ...p, scale: k })),
    reveal: art.reveal.map((p) => ({ ...p, scale: k })),
    paths: art.paths.map((p) => ({ ...p, scale: k })),
    runs: art.fine.flatMap((f) => f.runs.map((r) => ({ ...r, x: r.x * k, y: r.y * k, color: f.color, font: fontCss({ italic: false, weight: 400, fontFamily: f.font }, f.sizePt * PT_TO_MM * k) }))),
    texts: art.texts.map((t) => {
      const fontPx = t.sizePt * PT_TO_MM * k;
      return { box: px(t.box), rotation: t.rotation, font: fontCss({ italic: t.italic, weight: t.weight, fontFamily: t.font }, fontPx), fontPx, lineHeightPx: fontPx * LINE_HEIGHT, offsetPx: t.offset * k, color: t.color, align: t.align, lines: t.lines };
    }),
    pieces: [{ suffix: '', box: full, trim: full }],
  };
}
