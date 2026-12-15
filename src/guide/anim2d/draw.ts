import type { Mark, Side } from '../../export/imposition';
import { MARK_STYLE } from '../sheetSvg';
import { upFace, type Face, type Mat, type Placed } from './paper';

/**
 * Drawing kit for the step animations: a fixed 480 × 300 stage, page faces
 * with big page numbers, and the folding notation used in origami and
 * bookbinding diagrams (valley and mountain folds, turn over, cut, glue...).
 */

export const VW = 480;
export const VH = 300;

export const INK = '#2b2a27';
export const PAPER = '#fbfaf7';
export const PAPER_BACK = '#ebe7dd';
export const EDGE = '#8d877b';
export const VALLEY = '#2f6fdf';
export const MOUNTAIN = '#d0453a';
export const CUT = '#d0453a';
export const GLUE = '#e0b54a';
export const THREAD = '#b4472f';

export interface Kit {
  /** Prefix for ids in this drawing (several drawings share a page). */
  pfx: string;
  /** Page pictures by page number (data or object URLs). */
  thumbs?: Record<number, string>;
}

export const r2 = (n: number) => Math.round(n * 100) / 100;
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
/** Eased progress of t inside [a, b]. */
export const seg = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a)));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function defs(kit: Kit): string {
  const p = kit.pfx;
  const images = Object.entries(kit.thumbs ?? {})
    .map(([n, url]) => `<image id="${p}-p${n}" href="${esc(url)}" width="1" height="1" preserveAspectRatio="none"/>`)
    .join('');
  return `<defs>
<marker id="${p}-hv" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${VALLEY}"/></marker>
<marker id="${p}-hm" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 5" fill="none" stroke="${MOUNTAIN}" stroke-width="1.6" stroke-linejoin="round"/></marker>
<marker id="${p}-hk" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${INK}"/></marker>
<marker id="${p}-ht" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${THREAD}"/></marker>
<pattern id="${p}-glue" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#fff1c9"/><line x1="0" y1="0" x2="0" y2="6" stroke="${GLUE}" stroke-width="2.4"/></pattern>
${images}</defs>`;
}

/** World (mm) to stage mapping that fits a box into an area of the stage. */
export interface Stage {
  s: number;
  tx: number;
  ty: number;
}
export function fit(box: { x: number; y: number; w: number; h: number }, area = { x: 30, y: 26, w: VW - 60, h: VH - 64 }): Stage {
  const s = Math.min(area.w / box.w, area.h / box.h);
  return { s, tx: area.x + (area.w - box.w * s) / 2 - box.x * s, ty: area.y + (area.h - box.h * s) / 2 - box.y * s };
}
export const X = (st: Stage, x: number) => r2(st.tx + x * st.s);
export const Y = (st: Stage, y: number) => r2(st.ty + y * st.s);

function matrix(T: Mat, st: Stage): string {
  const [a, b, c, d, e, f] = T;
  return `matrix(${r2(a * st.s)} ${r2(b * st.s)} ${r2(c * st.s)} ${r2(d * st.s)} ${r2(st.tx + e * st.s)} ${r2(st.ty + f * st.s)})`;
}

/** A page number in a dark disc, readable over any photo. */
export function badge(cx: number, cy: number, r: number, n: number | string, opacity = 1): string {
  return `<g opacity="${r2(opacity)}"><circle cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(r)}" fill="rgba(24,24,26,0.84)"/><text x="${r2(cx)}" y="${r2(cy + r * 0.38)}" font-size="${r2(r * 1.08)}" font-weight="700" fill="#fff" text-anchor="middle" font-family="Inter, system-ui, sans-serif">${n}</text></g>`;
}

/** The content of one face of a panel, in panel millimetres (0..w, 0..h). */
export function faceBody(kit: Kit, face: Face | null, w: number, h: number, back: boolean): string {
  if (!face) return `<rect width="${r2(w)}" height="${r2(h)}" fill="${PAPER_BACK}"/>`;
  if (face.kind === 'glue-tab') return `<rect width="${r2(w)}" height="${r2(h)}" fill="url(#${kit.pfx}-glue)"/>`;
  if (face.kind === 'spine' || face.page === null) return `<rect width="${r2(w)}" height="${r2(h)}" fill="${back ? PAPER_BACK : PAPER}"/>`;
  const n = face.page;
  const img = kit.thumbs?.[n] ? `<use href="#${kit.pfx}-p${n}" transform="matrix(${r2(w)} 0 0 ${r2(h)} 0 0)"/>` : '';
  const r = Math.min(w, h) * 0.2;
  const inner = `<rect width="${r2(w)}" height="${r2(h)}" fill="${PAPER}"/>${img}${badge(w / 2, h / 2, r, n)}<path d="M${r2(w / 2 - r * 0.35)} ${r2(h * 0.09 + r * 0.3)} L${r2(w / 2)} ${r2(h * 0.09)} L${r2(w / 2 + r * 0.35)} ${r2(h * 0.09 + r * 0.3)}" fill="none" stroke="rgba(24,24,26,0.55)" stroke-width="${r2(r * 0.12)}"/>`;
  return face.rot === 180 ? `<g transform="rotate(180 ${r2(w / 2)} ${r2(h / 2)})">${inner}</g>` : inner;
}

/** Draws placed panels (from the paper model) on the stage. */
export function panels(kit: Kit, placed: Placed[], st: Stage, opts: { highlight?: (p: Placed) => boolean } = {}): string {
  return placed
    .map((pl) => {
      const { face, T, back } = upFace(pl);
      const { w, h } = pl.panel;
      const shade = pl.tilt > 0.01 ? `<rect width="${r2(w)}" height="${r2(h)}" fill="#000" opacity="${r2(pl.tilt * 0.16)}"/>` : '';
      const hi = opts.highlight?.(pl) ? ` stroke="${VALLEY}" stroke-width="2.5"` : ` stroke="${EDGE}" stroke-width="1"`;
      return `<g transform="${matrix(T, st)}">${faceBody(kit, face, w, h, back)}${shade}<rect width="${r2(w)}" height="${r2(h)}" fill="none"${hi} vector-effect="non-scaling-stroke"/></g>`;
    })
    .join('');
}

/** A printed sheet side as it comes out of the printer, in a stage box. */
export function sideArt(kit: Kit, side: Side, sheetW: number, sheetH: number, st: Stage, lines: Mark[] = []): string {
  let out = `<rect x="${X(st, 0)}" y="${Y(st, 0)}" width="${r2(sheetW * st.s)}" height="${r2(sheetH * st.s)}" fill="#fff" stroke="${EDGE}" stroke-width="1"/>`;
  for (const s of side.slots) {
    out += `<g transform="translate(${X(st, s.x)} ${Y(st, s.y)}) scale(${r2(st.s)})">${faceBody(kit, { page: s.page, rot: s.rotation, kind: s.kind }, s.w, s.h, false)}<rect width="${r2(s.w)}" height="${r2(s.h)}" fill="none" stroke="${EDGE}" stroke-width="0.6" vector-effect="non-scaling-stroke"/></g>`;
  }
  for (const m of [...lines, ...side.marks]) {
    const sty = MARK_STYLE[m.kind];
    const dash = m.kind === 'fold-valley' ? '7 4' : m.kind === 'fold-mountain' ? '8 3 2 3' : '';
    out += `<line x1="${X(st, m.x1)}" y1="${Y(st, m.y1)}" x2="${X(st, m.x2)}" y2="${Y(st, m.y2)}" stroke="${sty.stroke}" stroke-width="${m.kind === 'crop' ? 0.8 : 1.6}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  }
  return out;
}

// ------------------------------------------------------------ notation

export function foldLine(x1: number, y1: number, x2: number, y2: number, valley: boolean, opacity = 1): string {
  return `<line x1="${r2(x1)}" y1="${r2(y1)}" x2="${r2(x2)}" y2="${r2(y2)}" stroke="${valley ? VALLEY : MOUNTAIN}" stroke-width="2.4" stroke-dasharray="${valley ? '9 5' : '10 4 2.5 4'}" opacity="${r2(opacity)}"/>`;
}

/** Curved arrow from (x1, y1) to (x2, y2), bulging to its left by `bulge`. */
export function arc(kit: Kit, x1: number, y1: number, x2: number, y2: number, bulge: number, head: 'v' | 'm' | 'k' | 't', opacity = 1, both = false): string {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const cx = mx + (-dy / len) * bulge;
  const cy = my + (dx / len) * bulge;
  const color = head === 'v' ? VALLEY : head === 'm' ? MOUNTAIN : head === 't' ? THREAD : INK;
  const m = `url(#${kit.pfx}-h${head})`;
  return `<path d="M${r2(x1)} ${r2(y1)} Q${r2(cx)} ${r2(cy)} ${r2(x2)} ${r2(y2)}" fill="none" stroke="${color}" stroke-width="2.2" marker-end="${m}"${both ? ` marker-start="${m}"` : ''} opacity="${r2(opacity)}"/>`;
}

export function arrow(kit: Kit, x1: number, y1: number, x2: number, y2: number, opacity = 1, width = 3): string {
  return `<line x1="${r2(x1)}" y1="${r2(y1)}" x2="${r2(x2)}" y2="${r2(y2)}" stroke="${INK}" stroke-width="${width}" stroke-linecap="round" marker-end="url(#${kit.pfx}-hk)" opacity="${r2(opacity)}"/>`;
}

/** Loop arrow: turn the paper over. */
export function turnSign(kit: Kit, cx: number, cy: number, opacity = 1): string {
  return `<g opacity="${r2(opacity)}"><path d="M${r2(cx - 22)} ${r2(cy + 6)} C${r2(cx - 22)} ${r2(cy - 22)}, ${r2(cx + 18)} ${r2(cy - 22)}, ${r2(cx + 14)} ${r2(cy)} C${r2(cx + 11)} ${r2(cy + 16)}, ${r2(cx - 10)} ${r2(cy + 14)}, ${r2(cx - 4)} ${r2(cy - 2)}" fill="none" stroke="${INK}" stroke-width="2.2" marker-end="url(#${kit.pfx}-hk)"/>${tag(cx, cy + 30, 'turn over')}</g>`;
}

/** Scissors pointing along `angle` (degrees), tip at (x, y). */
export function scissors(x: number, y: number, angle: number, open = 0.5, scale = 1): string {
  const a = 10 + open * 14;
  return `<g transform="translate(${r2(x)} ${r2(y)}) rotate(${r2(angle)}) scale(${r2(scale)})"><g transform="rotate(${r2(-a / 2)})"><path d="M0 0 L-26 -3 L-26 3 Z" fill="#6d7378"/><circle cx="-34" cy="-2" r="7" fill="none" stroke="${INK}" stroke-width="3"/></g><g transform="rotate(${r2(a / 2)})"><path d="M0 0 L-26 -3 L-26 3 Z" fill="#8a9095"/><circle cx="-34" cy="2" r="7" fill="none" stroke="${INK}" stroke-width="3"/></g><circle cx="-14" cy="0" r="2" fill="${INK}"/></g>`;
}

export function cutLine(x1: number, y1: number, x2: number, y2: number, opacity = 1): string {
  return `<line x1="${r2(x1)}" y1="${r2(y1)}" x2="${r2(x2)}" y2="${r2(y2)}" stroke="${CUT}" stroke-width="3" stroke-linecap="round" opacity="${r2(opacity)}"/>`;
}

export function glueRect(kit: Kit, x: number, y: number, w: number, h: number, opacity = 1): string {
  return `<rect x="${r2(x)}" y="${r2(y)}" width="${r2(Math.max(0, w))}" height="${r2(Math.max(0, h))}" fill="url(#${kit.pfx}-glue)" stroke="${GLUE}" stroke-width="1" opacity="${r2(opacity)}"/>`;
}

export function repeatSign(x: number, y: number, n: number): string {
  if (n < 2) return '';
  return `<g><rect x="${r2(x - 24)}" y="${r2(y - 15)}" width="48" height="26" rx="13" fill="${INK}"/><text x="${r2(x)}" y="${r2(y + 4)}" font-size="15" font-weight="700" fill="#fff" text-anchor="middle" font-family="Inter, system-ui, sans-serif">×${n}</text></g>`;
}

/** Eye and a short note: the drawing is seen from another side. */
export function viewSign(x: number, y: number, text: string): string {
  return `<g><path d="M${r2(x - 11)} ${r2(y)} Q${r2(x)} ${r2(y - 9)} ${r2(x + 11)} ${r2(y)} Q${r2(x)} ${r2(y + 9)} ${r2(x - 11)} ${r2(y)} Z" fill="#fff" stroke="${INK}" stroke-width="1.6"/><circle cx="${r2(x)}" cy="${r2(y)}" r="3.4" fill="${INK}"/>${tag(x + 17, y + 4, text, 'start')}</g>`;
}

export function tag(x: number, y: number, text: string, anchor: 'start' | 'middle' | 'end' = 'middle', size = 12, color = INK, weight = 500): string {
  return `<text x="${r2(x)}" y="${r2(y)}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}" font-family="Inter, system-ui, sans-serif">${esc(text)}</text>`;
}

/** A hole with its number next to it. */
export function hole(x: number, y: number, n: number | null, opacity = 1, side: 'left' | 'right' = 'right'): string {
  return `<g opacity="${r2(opacity)}"><circle cx="${r2(x)}" cy="${r2(y)}" r="4" fill="#fff" stroke="${INK}" stroke-width="2"/>${n !== null ? tag(side === 'right' ? x + 10 : x - 10, y + 4.5, String(n), side === 'right' ? 'start' : 'end', 13, INK, 700) : ''}</g>`;
}

/** Points along a polyline, cut at a fraction of its length. */
export function partial(points: [number, number][], k: number): [number, number][] {
  if (points.length < 2 || k >= 1) return points;
  const lens = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  const total = lens.reduce((a, b) => a + b, 0);
  let left = total * clamp(k);
  const out: [number, number][] = [points[0]];
  for (let i = 0; i < lens.length; i++) {
    if (left >= lens[i]) {
      out.push(points[i + 1]);
      left -= lens[i];
    } else {
      const f = lens[i] ? left / lens[i] : 0;
      out.push([lerp(points[i][0], points[i + 1][0], f), lerp(points[i][1], points[i + 1][1], f)]);
      break;
    }
  }
  return out;
}

export const poly = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${r2(x)} ${r2(y)}`).join(' ');

/** Symbols explained in the legend under each animation. */
export type Sym = 'valley' | 'mountain' | 'crease' | 'turn' | 'cut' | 'glue' | 'repeat' | 'above' | 'side' | 'thread' | 'thread-behind' | 'hole' | 'push';

export const SYMBOLS: Record<Sym, string> = {
  valley: 'Valley fold: the paper comes towards you',
  mountain: 'Mountain fold: the paper goes behind',
  crease: 'Fold and unfold: crease only',
  turn: 'Turn the paper over',
  cut: 'Cut here',
  glue: 'Glue here',
  repeat: 'Repeat for every sheet',
  above: 'Seen from above',
  side: 'Seen from the top edge of the book',
  thread: 'Thread on the side you see',
  'thread-behind': 'Thread on the other side',
  hole: 'Hole, numbered in sewing order',
  push: 'Push or move this way',
};

/** Small icon for a legend entry (28 × 18). */
export function symbolIcon(base: Kit, s: Sym): string {
  const kit: Kit = { pfx: `${base.pfx}-l-${s}` };
  const body = (() => {
    switch (s) {
      case 'valley':
        return foldLine(2, 9, 26, 9, true);
      case 'mountain':
        return foldLine(2, 9, 26, 9, false);
      case 'crease':
        return arc(kit, 4, 14, 24, 14, 10, 'v', 1, true);
      case 'turn':
        return `<path d="M6 12 C6 2, 22 2, 20 9 C19 14, 11 14, 12 8" fill="none" stroke="${INK}" stroke-width="1.8" marker-end="url(#${kit.pfx}-hk)"/>`;
      case 'cut':
        return cutLine(2, 9, 26, 9);
      case 'glue':
        return glueRect(kit, 3, 3, 22, 12);
      case 'repeat':
        return `<rect x="1" y="2" width="26" height="14" rx="7" fill="${INK}"/><text x="14" y="13" font-size="10" font-weight="700" fill="#fff" text-anchor="middle" font-family="Inter, sans-serif">×n</text>`;
      case 'above':
      case 'side':
        return `<path d="M3 9 Q14 0 25 9 Q14 18 3 9 Z" fill="#fff" stroke="${INK}" stroke-width="1.5"/><circle cx="14" cy="9" r="3" fill="${INK}"/>`;
      case 'thread':
        return `<line x1="2" y1="9" x2="26" y2="9" stroke="${THREAD}" stroke-width="2.6"/>`;
      case 'thread-behind':
        return `<line x1="2" y1="9" x2="26" y2="9" stroke="${THREAD}" stroke-width="2" stroke-dasharray="4 3" opacity="0.75"/>`;
      case 'hole':
        return `<circle cx="9" cy="9" r="4" fill="#fff" stroke="${INK}" stroke-width="1.8"/><text x="17" y="13" font-size="10" font-weight="700" fill="${INK}" font-family="Inter, sans-serif">1</text>`;
      case 'push':
        return `<line x1="3" y1="9" x2="22" y2="9" stroke="${INK}" stroke-width="2.4" marker-end="url(#${kit.pfx}-hk)"/>`;
    }
  })();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 18" width="28" height="18">${defs({ pfx: kit.pfx })}${body}</svg>`;
}
