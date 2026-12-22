import { PT_TO_MM, type Box } from '../model/geometry';
import { fontCss } from '../model/text';
import { along, dice, dist, inMm, markArt, n, pieceArt, smooth, type PathArt, type PieceArt, type Point } from './pens';
import { setText, type Measurer, type TextArt } from './textArt';
import type { BookDoc, Extra, FlickKind, Mark, PageContent, Secret, Size, Tiny } from './types';

export type { PathArt, PieceArt };

/** Words too small to read without a magnifier. Each run is written along its own angle from its own start. */
export interface FineArt {
  runs: { text: string; x: number; y: number; angle: number }[];
  sizePt: number;
  color: string;
  font: string;
  /** The line the words follow, to draw instead of them where they would only be a blur. */
  trail: string;
}

export const FINE_FONT = 'DM Sans';
const FINE_LINE = 1.25;

/** Drops the points of a drawn line that add nothing, keeping it within a hair of the hand. */
export function thin(p: Point[], least: number): Point[] {
  const out: Point[] = [];
  for (const [i, q] of p.entries()) if (!i || i === p.length - 1 || dist(out[out.length - 1], q) >= least) out.push([Math.round(q[0] * 1e4) / 1e4, Math.round(q[1] * 1e4) / 1e4]);
  return out;
}

const measuring = 100;
const setFine = (m: Measurer) => (m.font = fontCss({ italic: false, weight: 400, fontFamily: FINE_FONT }, measuring));

/** The words of a line, over and over until its end. */
function wordLine(mark: Mark, page: Size, dx: number, m: Measurer): FineArt {
  const p = inMm(mark.points, page, dx);
  const size = mark.size * PT_TO_MM;
  const text = `${(mark.text ?? '').replace(/\s+/g, ' ').trim()} `;
  const runs: FineArt['runs'] = [];
  if (text.trim() && p.length > 1) {
    setFine(m);
    const widths = new Map([...new Set(text)].map((c) => [c, (m.measureText(c).width / measuring) * size]));
    const path = along(p);
    const letters = [...text];
    for (let s = 0, i = 0; ; i++) {
      const c = letters[i % letters.length];
      const w = widths.get(c)! || size * 0.25;
      if (s + w > path.length || i > 20000) break;
      // Set by its middle, so letters stay upright on the line through a bend.
      const { x, y, angle } = path.at(s + w / 2);
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      if (c !== ' ') runs.push({ text: c, x: x - (cos * w) / 2 - sin * size * 0.33, y: y - (sin * w) / 2 + cos * size * 0.33, angle });
      s += w;
    }
  }
  return { runs, sizePt: mark.size, color: mark.color, font: FINE_FONT, trail: smooth(p) };
}

const tinyLines = (t: Tiny) => t.text.split('\n');

function tinyArt(t: Tiny, page: Size, dx: number): FineArt {
  const size = t.pt * PT_TO_MM;
  const [x, y] = [t.x * page.w + dx, t.y * page.h];
  return { runs: tinyLines(t).flatMap((text, i) => (text.trim() ? [{ text, x, y: y + size * (0.95 + i * FINE_LINE), angle: 0 }] : [])), sizePt: t.pt, color: t.color, font: FINE_FONT, trail: '' };
}

/** Colours that a red film turns into its own red, so that they vanish. */
const NOISE = ['#ff5a48', '#ff9a3c', '#ffd34d', '#ff6fa3', '#ffc9b8', '#ffa08c'];
const PANEL = '#ffe3da';
/** Dark through the film. To the eye it is one more colour among many, about as light as the rest. */
const SECRET_INK = '#82b0a0';

const secretWords = (s: Secret, page: Size, m: Measurer) => {
  const w = (s.size / 100) * page.w;
  return { w, words: setText([{ text: s.text.trim() || ' ', scale: 1 }], FINE_FONT, (w * 0.095) / PT_TO_MM, w * 0.9, page.h, m) };
};

function secretBox(s: Secret, page: Size, m: Measurer): Box {
  const { w, words } = secretWords(s, page, m);
  const h = Math.max(w * 0.16, words.height + w * 0.07);
  return { x: s.x * page.w - w / 2, y: s.y * page.h - h / 2, w, h };
}

function secretArt(s: Secret, page: Size, dx: number, m: Measurer): { paths: PathArt[]; texts: TextArt[] } {
  const b = secretBox(s, page, m);
  b.x += dx;
  const roll = dice(s.id);
  const sizeMm = b.w * 0.095;
  const paths: PathArt[] = [{ d: `M${n(b.x)} ${n(b.y)}h${n(b.w)}v${n(b.h)}h${n(-b.w)}z`, fill: PANEL, stroke: null, widthMm: 0, cap: 'butt' }];
  for (let i = 0; i < Math.round((b.w * b.h) / (sizeMm * sizeMm * 0.035)); i++) {
    const r = sizeMm * 0.4;
    const x = b.x + r + roll() * (b.w - 2 * r);
    const y = b.y + r + roll() * (b.h - 2 * r);
    const at = () => n((roll() - 0.5) * 2 * r);
    paths.push({ d: `M${n(x)} ${n(y)}q${at()} ${at()} ${at()} ${at()}`, fill: null, stroke: NOISE[i % NOISE.length], widthMm: sizeMm * 0.13, cap: 'round' });
  }
  const texts = s.text.trim() ? secretWords(s, page, m).words.place({ ...b }, 'center', 'middle', SECRET_INK) : [];
  return { paths, texts };
}

export interface ExtrasArt {
  /** Pieces of the photos that a pen has moved. */
  pieces: PieceArt[];
  /** Where the photos keep their colours. */
  reveal: PathArt[];
  paths: PathArt[];
  texts: TextArt[];
  fine: FineArt[];
}

export function extrasArt(c: PageContent, page: Size, dx: number, m: Measurer): ExtrasArt {
  const out: ExtrasArt = { pieces: [], reveal: [], paths: [], texts: [], fine: [] };
  for (const e of c.extras) {
    if (e.kind === 'tiny') out.fine.push(tinyArt(e, page, dx));
    else if (e.kind === 'secret') {
      const s = secretArt(e, page, dx, m);
      out.paths.push(...s.paths);
      out.texts.push(...s.texts);
    } else if (e.pen === 'colour') out.reveal.push(...markArt({ ...e, pen: 'marker', color: '#ffffff' }, page, dx));
    else if (e.pen === 'words') out.fine.push(wordLine(e, page, dx, m));
    else {
      out.pieces.push(...pieceArt(e, page, dx));
      out.paths.push(...markArt(e, page, dx));
    }
  }
  return out;
}

/** The space an item takes, to pick it up and to outline it. Null for a line. */
export function extraBox(e: Extra, page: Size, m: Measurer): Box | null {
  if (e.kind === 'mark') return null;
  if (e.kind === 'secret') return secretBox(e, page, m);
  setFine(m);
  const size = e.pt * PT_TO_MM;
  const lines = tinyLines(e);
  const w = Math.max(size, ...lines.map((l) => (m.measureText(l).width / measuring) * size));
  return { x: e.x * page.w, y: e.y * page.h, w, h: size * FINE_LINE * lines.length };
}

/** The topmost thing at a point, within `near` mm. */
export function extraAt(c: PageContent, page: Size, x: number, y: number, near: number, m: Measurer, only?: 'items'): Extra | undefined {
  return [...c.extras].reverse().find((e) => {
    const b = extraBox(e, page, m);
    if (b) return x >= b.x - near && x <= b.x + b.w + near && y >= b.y - near && y <= b.y + b.h + near;
    if (e.kind !== 'mark' || (only && (e.pen === 'colour' || e.pen === 'words'))) return false;
    const p = inMm(e.points, page, 0);
    const reach = near + (e.pen === 'words' ? 0.5 : ((e.size / 200) * Math.min(page.w, page.h)));
    return p.some((q, i) => away([x, y], p[Math.max(0, i - 1)], q) <= reach);
  });
}

function away(p: Point, a: Point, b: Point): number {
  const l = dist(a, b) ** 2;
  const k = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)) : 0;
  return dist(p, [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
}

/** Where the film is on a page, in mm. Mirrored on left pages, so it stays by the edge that the thumb flicks. */
export function flickPlace(f: BookDoc['flick'], pageNo: number, page: Size): { x: number; y: number; r: number } {
  const r = ((f.size / 200) * Math.min(page.w, page.h));
  // The spine is on the left of odd pages.
  return { x: pageNo % 2 ? page.w * (1 - f.x) : page.w * f.x, y: f.y * page.h, r };
}

/** One picture of a little film, `t` from 0 to 1. Only lines and shapes: what is under it stays in sight. */
export function flickArt(f: BookDoc['flick'], t: number, at: { x: number; y: number; r: number }, ink: string | null): PathArt[] {
  if (f.on === 'off') return [];
  const group = (over: PathArt[], opacity: number): PathArt => ({ d: '', fill: null, stroke: null, widthMm: 0, cap: 'round', opacity, over });
  if (ink) return [group(filmShapes(f.on, t, at.x, at.y, at.r, ink), f.opacity)];
  // Light with a soft shadow, as if pressed into the paper. It shows on dark, light and mixed photos alike.
  const by = at.r * 0.045;
  return [group([group(filmShapes(f.on, t, at.x + by, at.y + by, at.r, '#000000'), 0.6), ...filmShapes(f.on, t, at.x, at.y, at.r, '#ffffff')], f.opacity)];
}

function filmShapes(kind: FlickKind, t: number, cx: number, cy: number, r: number, ink: string): PathArt[] {
  const line = (d: string, widthMm = r * 0.055): PathArt => ({ d, fill: null, stroke: ink, widthMm, cap: 'round' });
  const solid = (d: string): PathArt => ({ d, fill: ink, stroke: null, widthMm: 0, cap: 'round' });
  const disc = (x: number, y: number, q: number) => `M${n(x - q)} ${n(y)}a${n(q)} ${n(q)} 0 1 0 ${n(2 * q)} 0a${n(q)} ${n(q)} 0 1 0 ${n(-2 * q)} 0z`;
  if (kind === 'moon') {
    // Lit on the right: a half circle, and half an ellipse that goes from thin to full.
    const q = r * 0.92;
    const k = 1 - 2 * t;
    const lit = `M${n(cx)} ${n(cy - q)}A${n(q)} ${n(q)} 0 0 1 ${n(cx)} ${n(cy + q)}A${n(Math.max(0.001, Math.abs(k) * q))} ${n(q)} 0 0 ${k > 0 ? 0 : 1} ${n(cx)} ${n(cy - q)}z`;
    return [...(t > 0.02 ? [solid(lit)] : []), line(disc(cx, cy, q), r * 0.03)];
  }
  if (kind === 'ball') {
    const x = cx + (t * 2 - 1) * r * 0.75;
    const hop = Math.abs(Math.cos(t * Math.PI * 2));
    return [line(`M${n(cx - r)} ${n(cy + r * 0.8)}h${n(2 * r)}`), solid(disc(x, cy + r * 0.8 - r * 0.24 - hop * r * 1.25, r * 0.22))];
  }
  if (kind === 'flower') {
    const foot = cy + r;
    const tall = Math.min(1, 0.15 + t * 1.5) * r * 1.4;
    const open = Math.max(0, (t - 0.35) / 0.65);
    const g = Math.min(1, t * 1.6);
    const art = [line(`M${n(cx)} ${n(foot)}q${n(r * 0.12)} ${n(-tall / 2)} 0 ${n(-tall + r * 0.13 * open)}`)];
    if (t > 0.2) art.push(solid(`M${n(cx)} ${n(foot - tall * 0.3)}q${n(r * 0.5 * g)} ${n(-r * 0.05)} ${n(r * 0.55 * g)} ${n(-r * 0.35)}q${n(-r * 0.45 * g)} 0 ${n(-r * 0.55 * g)} ${n(r * 0.35)}z`));
    if (!open) return [...art, solid(disc(cx, foot - tall, r * 0.1))];
    // Petals around an open middle.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 - Math.PI / 2;
      const p = (far: number, side: number) => `${n(cx + r * open * (Math.cos(a) * far - Math.sin(a) * side))} ${n(foot - tall + r * open * (Math.sin(a) * far + Math.cos(a) * side))}`;
      art.push(solid(`M${p(0.17, 0)}C${p(0.28, 0.2)} ${p(0.48, 0.17)} ${p(0.55, 0)}C${p(0.48, -0.17)} ${p(0.28, -0.2)} ${p(0.17, 0)}z`));
    }
    return [...art, line(disc(cx, foot - tall, r * 0.1), r * 0.04)];
  }
  // An eye that opens.
  const h = r * 1.15 * t;
  const art = [line(`M${n(cx - r)} ${n(cy)}Q${n(cx)} ${n(cy - h)} ${n(cx + r)} ${n(cy)}Q${n(cx)} ${n(cy + Math.max(h, r * 0.35))} ${n(cx - r)} ${n(cy)}`)];
  if (t > 0.2) art.push(line(disc(cx, cy, Math.min(r * 0.36, h * 0.45))), solid(disc(cx, cy, Math.min(r * 0.17, h * 0.22))));
  return art;
}
