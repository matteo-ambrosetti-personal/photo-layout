import { PT_TO_MM, type Box } from '../model/geometry';
import { hasFace } from './faces';
import { inkOn, LINE_HEIGHT, setText, textUnitPt, type Line, type Measurer, type ShapeArt, type TextArt } from './textArt';
import type { BookDoc, CoverField, CoverLook, CoverStyle, Size } from './types';

interface Place {
  pad: number;
  clearBottom: number;
  onPhoto: boolean;
  background: string;
  /** How far everything moves to make up for the paper. */
  dx: number;
}

/** Room to write a number in, that no line break can split. */
const BLANK = '\u00a0'.repeat(8);

/** What a field prints. */
export function fieldText(doc: BookDoc, f: CoverField): string {
  const v = doc.info[f].trim();
  if (f !== 'copies') return v;
  // Without a total both numbers are written in by hand.
  return doc.byHand || !v ? `No.${BLANK}of${v && ` ${v}`}` : `Edition of ${v}`;
}

const LARGE: Record<CoverField, Line> = {
  title: { text: '', scale: 2.2, bold: true },
  subtitle: { text: '', scale: 1.05 },
  about: { text: '', scale: 0.8, gap: 0.8 },
  author: { text: '', scale: 0.85 },
  issue: { text: '', scale: 0.7 },
  date: { text: '', scale: 0.7 },
  copies: { text: '', scale: 0.7 },
  link: { text: '', scale: 0.7 },
};

/** The arrangements, and whether they draw something in the accent colour. */
export const COVER_STYLES: { id: CoverStyle; name: string; accent: boolean }[] = [
  { id: 'middle', name: 'Centred', accent: false },
  { id: 'top', name: 'At the top', accent: false },
  { id: 'bottom', name: 'At the bottom', accent: false },
  { id: 'corners', name: 'In the corners', accent: false },
  { id: 'giant', name: 'Giant title', accent: false },
  { id: 'stacked', name: 'One word per line', accent: false },
  { id: 'tall', name: 'Giant, reading upwards', accent: false },
  { id: 'rules', name: 'Between two lines', accent: true },
  { id: 'label', name: 'Label', accent: true },
  { id: 'ticket', name: 'Corner label', accent: true },
  { id: 'band', name: 'Band', accent: true },
  { id: 'split', name: 'Half and half', accent: true },
  { id: 'masthead', name: 'Magazine', accent: true },
  { id: 'column', name: 'Column', accent: true },
  { id: 'side', name: 'Along the side', accent: true },
  { id: 'frame', name: 'Frame', accent: true },
];

/** The front or the back: its title block and its small print, in one of the arrangements of COVER_STYLES. */
export function coverArt(doc: BookDoc, look: CoverLook, page: Size, { pad, clearBottom, onPhoto, background, dx }: Place, m: Measurer): { shapes: ShapeArt[]; texts: TextArt[] } {
  const font = look.font ?? doc.font;
  const unit = textUnitPt(page) * look.scale;
  const pick = (...fields: CoverField[]) =>
    fields.flatMap((f): Line[] => {
      const text = look.show.includes(f) ? fieldText(doc, f) : '';
      return text ? [{ ...LARGE[f], text, bold: LARGE[f].bold && hasFace(font, 700, 'normal') }] : [];
    });
  const head = pick('title', 'subtitle', 'about');
  const foot = pick('author', 'issue', 'date', 'copies', 'link');
  if (!head.length && !foot.length) return { shapes: [], texts: [] };

  const ground = look.color ?? (onPhoto ? '#ffffff' : inkOn(background));
  const onAccent = look.color ?? inkOn(look.accent);
  const inner: Box = { x: pad + dx, y: pad, w: page.w - 2 * pad, h: page.h - pad - clearBottom };
  const inset = (b: Box, by: number): Box => ({ x: b.x + by, y: b.y + by, w: b.w - 2 * by, h: b.h - 2 * by });
  const set = (lines: Line[], w: number, h: number) => setText(lines, font, unit, w, h, m);
  const fill = (box: Box): ShapeArt => ({ box, fill: look.accent, stroke: null, widthMm: 0 });

  if (look.style === 'band') {
    const words = set([...head, ...foot.map((l, i) => (i ? l : { ...l, gap: 1 }))], inner.w, page.h * 0.7);
    const h = words.height + pad + clearBottom;
    return { shapes: [fill({ x: 0, y: page.h - h, w: page.w, h })], texts: words.place({ ...inner, y: page.h - h + pad, h: words.height }, 'left', 'top', onAccent) };
  }

  if (look.style === 'side' || look.style === 'tall') {
    const [title, ...rest] = head.length ? head : [{ ...foot[0], scale: 1 }];
    const below = [...rest, ...(head.length ? foot : foot.slice(1))];
    const giant = look.style === 'tall';
    // One line, read upwards along the left edge.
    const along = inner.h;
    m.font = `${title.bold ? 700 : 400} 100px "${font}"`;
    const text = title.text.replace(/\s+/g, ' ');
    const longest = along / (m.measureText(text).width / 100) / PT_TO_MM;
    const sizePt = giant ? Math.min(longest * Math.min(1, look.scale), (page.w * 0.34) / PT_TO_MM / LINE_HEIGHT) : Math.min(title.scale * unit, longest);
    const strip = sizePt * PT_TO_MM * LINE_HEIGHT * (giant ? 1 : 1.5);
    const x = pad + dx;
    const w = Math.max(5, page.w - 2 * pad - strip - pad * 0.6);
    const box: Box = { x: x + strip + pad * 0.6, y: pad, w, h: inner.h };
    return {
      shapes: giant ? [] : [fill({ x, y: 0, w: strip, h: page.h })],
      texts: [
        { lines: [text], box: { x, y: pad, w: strip, h: along }, align: 'left', color: giant ? ground : onAccent, sizePt, offset: giant ? 0 : strip / 6, font, weight: title.bold ? 700 : 400, italic: false, rotation: -90 },
        ...set(below, w, inner.h).place(box, 'left', 'bottom', ground),
      ],
    };
  }

  const air = pad * 0.6;
  /** Words as large as the box takes. A smaller size setting makes the box smaller. */
  const giantIn = (text: string, w: number, h: number) => setText([{ text, scale: 9, bold: hasFace(font, 700, 'normal') }], font, textUnitPt(page), w * Math.min(1, look.scale), h, m);
  /** What is left of a box above or below some words. */
  const under = (b: Box, used: number): Box => ({ ...b, y: b.y + used, h: Math.max(2, b.h - used) });
  const above = (b: Box, used: number): Box => ({ ...b, h: Math.max(2, b.h - used) });

  if (look.style === 'bottom') {
    const small = set(foot, inner.w, inner.h * 0.4);
    const free = under(inner, foot.length ? small.height + air : 0);
    return { shapes: [], texts: [...small.place(inner, 'left', 'top', ground), ...set(head, free.w, free.h).place(free, 'left', 'bottom', ground)] };
  }

  if (look.style === 'corners') {
    const half = (inner.w - air) / 2;
    const tall = (inner.h - air) / 2;
    const quarter = (right: boolean, low: boolean): Box => ({ x: inner.x + (right ? half + air : 0), y: inner.y + (low ? tall + air : 0), w: half, h: tall });
    const put = (lines: Line[], right: boolean, low: boolean) => set(lines, half, tall).place(quarter(right, low), right ? 'right' : 'left', low ? 'bottom' : 'top', ground);
    const plain = (l: Line[]) => l.map((x) => ({ ...x, scale: Math.min(x.scale, 1.3) }));
    return { shapes: [], texts: [...put(plain(pick('title', 'subtitle')), false, false), ...put(pick('author'), true, false), ...put(pick('about', 'issue', 'date'), false, true), ...put(pick('copies', 'link'), true, true)] };
  }

  if (look.style === 'giant' || look.style === 'stacked') {
    const [first, ...others] = head;
    const stacked = look.style === 'stacked';
    const small = set(foot, inner.w, inner.h * 0.3);
    const used = foot.length ? small.height + air : 0;
    const free = stacked ? under(inner, used) : above(inner, used);
    const texts = small.place(inner, 'left', stacked ? 'top' : 'bottom', ground);
    if (!first) return { shapes: [], texts };
    const rest = set(others, free.w, free.h * 0.35);
    const below = others.length ? rest.height + air / 2 : 0;
    const big = giantIn(stacked ? first.text.replace(/\s+/g, '\n') : first.text, free.w, free.h - below);
    // One stands at the foot of the page, the other hangs from its top.
    const block = stacked ? under(free, free.h - big.height - below) : free;
    return { shapes: [], texts: [...big.place(block, 'left', 'top', ground), ...rest.place(under(block, big.height + air / 2), 'left', 'top', ground), ...texts] };
  }

  if (look.style === 'masthead') {
    const [first, ...others] = head;
    const big = giantIn((first?.text ?? '').replace(/\s+/g, ' '), inner.w, page.h * 0.24);
    const line = set(foot.length ? [{ text: foot.map((l) => l.text).join('  ·  '), scale: 0.65 }] : [], inner.w, page.h * 0.12);
    const h = pad * 0.7 + big.height + line.height + pad * 0.5;
    const free = under({ ...inner, y: 0, h: inner.y + inner.h }, h + air);
    return {
      shapes: [fill({ x: 0, y: 0, w: page.w, h })],
      texts: [...big.place({ ...inner, y: pad * 0.7, h: big.height }, 'center', 'top', onAccent), ...line.place({ ...inner, y: pad * 0.7 + big.height, h: line.height }, 'center', 'top', onAccent), ...set(others, free.w, free.h).place(free, 'left', 'bottom', ground)],
    };
  }

  if (look.style === 'split') {
    const h = page.h / 2;
    const upper: Box = { ...inner, h: h - 1.6 * pad };
    const lower: Box = { ...inner, y: h + pad * 0.8, h: Math.max(2, page.h - h - pad * 0.8 - clearBottom) };
    return { shapes: [fill({ x: 0, y: 0, w: page.w, h })], texts: [...set(head, upper.w, upper.h).place(upper, 'center', 'middle', onAccent), ...set(foot, lower.w, lower.h).place(lower, 'center', 'bottom', ground)] };
  }

  if (look.style === 'column' || look.style === 'ticket') {
    const side = pad * 0.7;
    if (look.style === 'column') {
      const w = page.w * 0.44;
      const box: Box = { x: page.w - w + side + dx, y: pad, w: w - side - Math.max(side, pad), h: inner.h };
      const small = set(foot, box.w, box.h * 0.45);
      const free = above(box, foot.length ? small.height + air : 0);
      return { shapes: [fill({ x: page.w - w, y: 0, w, h: page.h })], texts: [...set(head, free.w, free.h).place(free, 'left', 'top', onAccent), ...small.place(box, 'left', 'bottom', onAccent)] };
    }
    const w = page.w * 0.6;
    const words = set([...head.map((l) => ({ ...l, scale: l.scale * 0.8 })), ...foot.map((l, i) => (i ? l : { ...l, gap: 0.9 }))], w - 2 * side, inner.h - 2 * side);
    const box: Box = { x: inner.x + inner.w - w, y: inner.y + inner.h - words.height - 2 * side, w, h: words.height + 2 * side };
    return { shapes: [fill(box)], texts: words.place(inset(box, side), 'left', 'top', onAccent) };
  }

  const shapes: ShapeArt[] = [];
  let area = inner;
  if (look.style === 'frame') {
    const box = inset({ x: dx, y: 0, w: page.w, h: page.h }, Math.max(5, pad * 0.8));
    shapes.push({ box, fill: null, stroke: look.accent, widthMm: 0.7 });
    area = inset(box, pad * 0.7);
  }
  const align = look.style === 'top' ? 'left' : 'center';
  const small = set(foot, area.w, area.h * 0.45);
  const free: Box = { ...area, h: area.h - (foot.length ? small.height + pad * 0.6 : 0) };
  const texts = small.place(area, align, 'bottom', ground);

  if (look.style === 'label' && head.length) {
    const side = pad * 0.8;
    const w = Math.min(area.w, page.w * 0.78);
    const words = set(head, w - 2 * side, free.h - 2 * side);
    const h = words.height + 2 * side;
    // In the middle of the page when the small print leaves room.
    const y = Math.max(area.y, Math.min(free.y + free.h - h, (page.h - h) / 2));
    const box = { x: page.w / 2 + dx - w / 2, y, w, h };
    return { shapes: [fill(box)], texts: [...words.place(inset(box, side), 'center', 'top', onAccent), ...texts] };
  }
  const words = set(head, free.w, free.h);
  if (look.style === 'rules' && head.length) {
    // Two lines hold the title.
    const mm = Math.max(0.35, page.w / 180);
    const y = Math.max(area.y + air, Math.min(free.y + free.h - words.height - air, (page.h - words.height) / 2));
    const line = (at: number) => fill({ x: area.x, y: at, w: area.w, h: mm });
    const held = set(head, free.w, free.h - 2 * air);
    return { shapes: [line(y - air), line(y + held.height + air - mm)], texts: [...held.place({ ...free, y, h: held.height }, 'center', 'top', ground), ...texts] };
  }
  if (align === 'left') return { shapes, texts: [...words.place(free, 'left', 'top', ground), ...texts] };
  const y = Math.max(area.y, Math.min(free.y + free.h - words.height, (page.h - words.height) / 2));
  return { shapes, texts: [...words.place({ ...free, y, h: words.height }, 'center', 'top', ground), ...texts] };
}
