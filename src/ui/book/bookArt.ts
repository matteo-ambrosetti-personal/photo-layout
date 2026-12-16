import type { TechniqueId } from '../../model/types';

/**
 * Small 2D drawings of the finished object, in the page proportions, for the
 * Book step cards and preview. Plain SVG strings, no interactivity.
 */

const PAGE = '#f3f1ea';
const EDGE = '#8b877d';
const INK = '#3a3833';
const ACCENT = '#d8a657';

const photo = (x: number, y: number, w: number, h: number, hue: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="hsl(${hue} 35% 58%)"/><path d="M${x} ${y + h} l${w * 0.35} ${-h * 0.45} l${w * 0.2} ${h * 0.25} l${w * 0.18} ${-h * 0.15} l${w * 0.27} ${h * 0.35} z" fill="hsl(${hue} 30% 38%)"/>`;

function page(x: number, y: number, w: number, h: number, hue: number, n?: number): string {
  const m = Math.min(w, h) * 0.12;
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${PAGE}" stroke="${EDGE}" stroke-width="1"/>`;
  s += photo(x + m, y + m, w - 2 * m, h * 0.62, hue);
  if (n !== undefined) s += `<text x="${x + w / 2}" y="${y + h - m * 0.9}" font-size="${Math.min(w, h) * 0.16}" font-family="Inter, sans-serif" font-weight="700" text-anchor="middle" fill="${INK}">${n}</text>`;
  return s;
}

/** Page size in drawing units, fitting a box. */
function fitPage(w: number, h: number, boxW: number, boxH: number) {
  const k = Math.min(boxW / w, boxH / h);
  return { pw: w * k, ph: h * k };
}

/** The finished book for a technique, drawn in a 220 × 150 box. */
export function finishedSvg(id: TechniqueId, w: number, h: number, size = 220): string {
  const W = 220;
  const H = 150;
  let body = '';
  const open = (gutter: 'flat' | 'fold' | 'staples' | 'stitches') => {
    const { pw, ph } = fitPage(w, h, (W - 20) / 2, H - 20);
    const x0 = W / 2 - pw;
    const y0 = (H - ph) / 2;
    let s = page(x0, y0, pw, ph, 205, 2) + page(W / 2, y0, pw, ph, 30, 3);
    if (gutter === 'flat') s = page(x0, y0, pw, ph, 205) + page(W / 2, y0, pw, ph, 205) + `<rect x="${x0 + pw * 0.12}" y="${y0 + ph * 0.12}" width="${2 * pw - pw * 0.24}" height="${ph * 0.62}" fill="hsl(205 35% 58%)"/><path d="M${x0 + pw * 0.12} ${y0 + ph * 0.74} l${pw * 0.7} ${-ph * 0.3} l${pw * 0.4} ${ph * 0.15} l${pw * 0.3} ${-ph * 0.1} l${pw * 0.36} ${ph * 0.25} z" fill="hsl(205 30% 38%)"/>`;
    s += `<line x1="${W / 2}" y1="${y0}" x2="${W / 2}" y2="${y0 + ph}" stroke="${EDGE}" stroke-width="${gutter === 'flat' ? 0.5 : 1.4}"/>`;
    if (gutter === 'staples') for (const k of [0.28, 0.72]) s += `<rect x="${W / 2 - 1.2}" y="${y0 + ph * k - 5}" width="2.4" height="10" rx="1" fill="${INK}"/>`;
    if (gutter === 'stitches') s += `<line x1="${W / 2}" y1="${y0 + ph * 0.08}" x2="${W / 2}" y2="${y0 + ph * 0.92}" stroke="${ACCENT}" stroke-width="2" stroke-dasharray="6 5"/>` + `<path d="M${x0} ${y0 + ph + 2} h${2 * pw} M${x0 + 2} ${y0 + ph + 4.5} h${2 * pw - 4}" stroke="${EDGE}" stroke-width="1"/>`;
    return s;
  };
  const closed = (edge: 'stab' | 'posts' | 'glue' | 'coil' | 'fold' | 'thick') => {
    const { pw, ph } = fitPage(w, h, W * 0.5, H - 24);
    const x0 = (W - pw) / 2 + 6;
    const y0 = (H - ph) / 2;
    let s = '';
    // page edges behind the cover
    for (let k = 3; k >= 1; k--) s += `<rect x="${x0 + k * 2.2}" y="${y0 + k * 1.6}" width="${pw}" height="${ph}" fill="${PAGE}" stroke="${EDGE}" stroke-width="0.8"/>`;
    s += page(x0, y0, pw, ph, 140, 1);
    const sx = x0 + Math.min(pw * 0.09, 12);
    if (edge === 'stab' || edge === 'fold') {
      const holes = [0.12, 0.37, 0.63, 0.88].map((k) => y0 + ph * k);
      s += `<path d="M${sx} ${holes[0]} V${holes[3]}" stroke="${ACCENT}" stroke-width="2"/>`;
      for (const y of holes) s += `<path d="M${sx} ${y} H${x0 - 1}" stroke="${ACCENT}" stroke-width="2"/><circle cx="${sx}" cy="${y}" r="2.2" fill="${INK}"/>`;
      if (edge === 'fold') s += `<path d="M${x0 + pw} ${y0} q6 ${ph / 2} 0 ${ph}" fill="none" stroke="${EDGE}" stroke-width="1.4"/>`;
    }
    if (edge === 'posts') for (const k of [0.25, 0.75]) s += `<circle cx="${sx}" cy="${y0 + ph * k}" r="4" fill="#b8b2a3" stroke="${INK}" stroke-width="1.2"/>`;
    if (edge === 'glue' || edge === 'thick') s += `<rect x="${x0 - 7}" y="${y0}" width="7" height="${ph}" fill="${edge === 'glue' ? '#c9b48a' : '#b9b3a6'}" stroke="${EDGE}" stroke-width="0.8"/>`;
    if (edge === 'coil') for (let y = y0 + 5; y < y0 + ph - 2; y += 7) s += `<ellipse cx="${x0}" cy="${y}" rx="5" ry="2.6" fill="none" stroke="${INK}" stroke-width="1.3"/>`;
    return s;
  };
  const accordion = (flags: boolean) => {
    const n = 5;
    const { pw, ph } = fitPage(w, h, (W - 30) / (n * 0.78), H - 40);
    const step = pw * 0.78;
    const x0 = (W - step * n) / 2;
    const y0 = (H - ph) / 2;
    let s = '';
    for (let i = 0; i < n; i++) {
      const x = x0 + i * step;
      const up = i % 2 ? 10 : 0;
      const d = `M${x} ${y0 + up} L${x + step} ${y0 + 10 - up} L${x + step} ${y0 + ph + 10 - up} L${x} ${y0 + ph + up} Z`;
      s += flags ? `<path d="${d}" fill="#d9d4c6" stroke="${EDGE}" stroke-width="0.8"/>` : `<path d="${d}" fill="${i % 2 ? '#e7e3d8' : PAGE}" stroke="${EDGE}" stroke-width="0.8"/>`;
      if (!flags) s += `<text x="${x + step / 2}" y="${y0 + ph / 2 + 10}" font-size="${Math.min(step, ph) * 0.3}" font-family="Inter, sans-serif" font-weight="700" text-anchor="middle" fill="${INK}">${i + 1}</text>`;
      if (flags && i % 2 === 0) for (const [k, side] of [[0.12, -1], [0.45, 1], [0.78, -1]] as const) s += `<rect x="${x + step / 2 + (side < 0 ? -step * 0.9 : step * 0.1)}" y="${y0 + up / 2 + ph * k - 2}" width="${step * 0.8}" height="${ph * 0.2}" fill="hsl(${(i * 50 + k * 300) % 360} 35% 62%)" stroke="${EDGE}" stroke-width="0.6"/>`;
    }
    return s;
  };
  const zine = () => {
    const { pw, ph } = fitPage(w, h, W * 0.36, H - 30);
    const x0 = (W - pw) / 2;
    const y0 = (H - ph) / 2;
    return `<rect x="${x0 + 3}" y="${y0 + 2}" width="${pw}" height="${ph}" fill="${PAGE}" stroke="${EDGE}" stroke-width="0.8"/>` + page(x0, y0, pw, ph, 18, 1) + `<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y0 + ph}" stroke="${INK}" stroke-width="2"/>`;
  };
  switch (id) {
    case 'lab':
      body = open('fold');
      break;
    case 'saddle':
      body = open('staples');
      break;
    case 'signatures':
      body = open('stitches');
      break;
    case 'drum-leaf':
      body = open('flat');
      break;
    case 'stab':
      body = closed('stab');
      break;
    case 'screw-post':
      body = closed('posts');
      break;
    case 'glue':
      body = closed('glue');
      break;
    case 'coil':
      body = closed('coil');
      break;
    case 'japanese-fold':
      body = closed('fold');
      break;
    case 'back-to-back':
      body = closed('thick');
      break;
    case 'accordion':
      body = accordion(false);
      break;
    case 'flag-book':
      body = accordion(true);
      break;
    default:
      body = zine();
  }
  const height = Math.round((size * H) / W);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${height}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${body}</svg>`;
}

/** The page drawn at true scale next to an A4 sheet, both in mm, scaled by `pxPerMm`. */
export function scaleSvg(w: number, h: number, pxPerMm: number): string {
  const aW = 210;
  const aH = 297;
  const boxW = Math.max(w, aW) + 4;
  const boxH = Math.max(h, aH) + 4;
  const s = `<rect x="2" y="${boxH - aH - 2}" width="${aW}" height="${aH}" fill="none" stroke="#75736f" stroke-width="2" stroke-dasharray="8 6"/><text x="${2 + aW - 8}" y="${boxH - aH + 26}" font-size="26" text-anchor="end" fill="#75736f" font-family="Inter, sans-serif">A4</text><rect x="2" y="${boxH - h - 2}" width="${w}" height="${h}" fill="rgba(216,166,87,0.18)" stroke="${ACCENT}" stroke-width="3"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(boxW * pxPerMm)}" height="${Math.round(boxH * pxPerMm)}" viewBox="0 0 ${boxW} ${boxH}" aria-hidden="true">${s}</svg>`;
}

/** A sheet of paper drawn at true scale (`pxPerMm`), standing upright. */
export function paperSvg(w: number, h: number, pxPerMm: number): string {
  const s = Math.min(w, h);
  const l = Math.max(w, h);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(s * pxPerMm) + 2}" height="${Math.round(l * pxPerMm) + 2}" viewBox="-2 -2 ${s + 4} ${l + 4}" aria-hidden="true"><rect x="0" y="0" width="${s}" height="${l}" fill="#f4f1ea" stroke="#75736f" stroke-width="2"/></svg>`;
}

/** One printed sheet with the design's pages on it (from an imposition plan), `widthPx` wide or `heightPx` tall, whichever is smaller. */
export function onSheetSvg(plan: { sheetW: number; sheetH: number; sheets: { front: { slots: { x: number; y: number; w: number; h: number; kind: string }[] } }[] }, widthPx: number, heightPx: number): string {
  const W = plan.sheetW;
  const H = plan.sheetH;
  const k = Math.min(widthPx / W, heightPx / H);
  const slots = plan.sheets[0]?.front.slots ?? [];
  const pages = slots.map((s) => `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="${s.kind === 'page' ? 'rgba(216,166,87,0.28)' : 'rgba(117,115,111,0.35)'}" stroke="${s.kind === 'page' ? ACCENT : '#75736f'}" stroke-width="${Math.max(0.6, 1 / k)}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(W * k)}" height="${Math.round(H * k)}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><rect x="0" y="0" width="${W}" height="${H}" fill="#f4f1ea"/>${pages}<rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="#75736f" stroke-width="${Math.max(0.8, 1.2 / k)}"/></svg>`;
}

interface PlanLike {
  sheetW: number;
  sheetH: number;
  sheets: { placed: { x: number; y: number; w: number; h: number }[]; front: { slots: { x: number; y: number; w: number; h: number; kind: string; page: number | null; rotation: number }[] } }[];
}

const A4_SHORT = 210;
const A4_LONG = 297;

/**
 * The paper in the printer drawn to scale with the book's pieces printed on it and the unused
 * paper hatched; beside it, at the same scale, an A4 sheet for comparison (when the paper is not
 * A4 and `reference` is not false) and the finished book. At most `maxW` × `maxH` pixels. `id`
 * keeps the hatching pattern apart from other drawings on the page.
 */
export function paperViewSvg(plan: PlanLike, book: { w: number; h: number }, opts: { maxW: number; maxH: number; id: string; paperLabel?: string; numbers?: boolean; reference?: boolean }): string {
  const SW = plan.sheetW;
  const SH = plan.sheetH;
  const isA4 = Math.abs(Math.min(SW, SH) - A4_SHORT) < 1 && Math.abs(Math.max(SW, SH) - A4_LONG) < 1;
  const ref = isA4 || opts.reference === false ? null : SW > SH ? { w: A4_LONG, h: A4_SHORT } : { w: A4_SHORT, h: A4_LONG };
  const tallest = Math.max(SH, ref?.h ?? 0, book.h);
  const gap = Math.max(SW, SH) * 0.07;
  // Room for the labels (about 22 px above the tallest item, 64 px wide beside a small book): the
  // scale depends on that room, so it is worked out twice.
  const scaleFor = (top: number, bookCol: number) => Math.min(opts.maxW / (SW + (ref ? gap + ref.w : 0) + gap + bookCol), opts.maxH / (tallest + top));
  const k0 = scaleFor(tallest * 0.1, book.w);
  const k1 = scaleFor(22 / k0, Math.max(book.w, 64 / k0));
  const top = 22 / k1;
  const bookCol = Math.max(book.w, 64 / k1);
  const H = tallest + top;
  const W = SW + (ref ? gap + ref.w : 0) + gap + bookCol;
  const k = Math.min(opts.maxW / W, opts.maxH / H);
  const px = (n: number) => n / k;
  const label = (x: number, y: number, text: string) => `<text x="${x}" y="${y - px(7)}" font-size="${px(11)}" text-anchor="middle" font-family="Inter, sans-serif" fill="#a8a49b">${text}</text>`;
  const py = H - SH;
  const hatch = `${opts.id}-hatch`;
  let s = `<defs><pattern id="${hatch}" width="${px(6)}" height="${px(6)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${px(6)}" height="${px(6)}" fill="#efebe2"/><line x1="0" y1="0" x2="0" y2="${px(6)}" stroke="#cfc9bc" stroke-width="${px(1.6)}"/></pattern></defs>`;
  // the paper, hatched where nothing is printed
  s += `<rect x="0" y="${py}" width="${SW}" height="${SH}" fill="url(#${hatch})"/>`;
  const sheet = plan.sheets[0];
  for (const p of sheet?.placed ?? []) s += `<rect x="${p.x}" y="${py + p.y}" width="${p.w}" height="${p.h}" fill="#fbfaf6"/>`;
  for (const sl of sheet?.front.slots ?? []) {
    if (sl.kind !== 'page') {
      s += `<rect x="${sl.x}" y="${py + sl.y}" width="${sl.w}" height="${sl.h}" fill="#e3ddcf" stroke="#b9b5ac" stroke-width="${px(0.6)}"/>`;
      continue;
    }
    s += `<rect x="${sl.x}" y="${py + sl.y}" width="${sl.w}" height="${sl.h}" fill="rgba(216,166,87,0.22)" stroke="#c9a25e" stroke-width="${px(0.8)}"/>`;
    const fs = Math.min(sl.w, sl.h) * 0.34;
    if (opts.numbers !== false && sl.page !== null && fs * k >= 7) {
      const cx = sl.x + sl.w / 2;
      const cy = py + sl.y + sl.h / 2;
      s += `<text x="${cx}" y="${cy}" font-size="${fs}" font-family="Inter, sans-serif" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="#8d7a55"${sl.rotation === 180 ? ` transform="rotate(180 ${cx} ${cy})"` : ''}>${sl.page}</text>`;
    }
  }
  for (const p of sheet?.placed ?? []) s += `<rect x="${p.x}" y="${py + p.y}" width="${p.w}" height="${p.h}" fill="none" stroke="${ACCENT}" stroke-width="${px(1.6)}"/>`;
  s += `<rect x="0" y="${py}" width="${SW}" height="${SH}" fill="none" stroke="#75736f" stroke-width="${px(1.2)}"/>`;
  if (opts.paperLabel) s += label(SW / 2, py, opts.paperLabel);
  let x = SW + gap;
  // an A4 sheet for scale
  if (ref) {
    const ry = H - ref.h;
    s += `<rect x="${x}" y="${ry}" width="${ref.w}" height="${ref.h}" fill="rgba(239,235,226,0.06)" stroke="#a8a49b" stroke-width="${px(1.2)}" stroke-dasharray="${px(5)} ${px(4)}"/>`;
    s += label(x + ref.w / 2, ry, 'A4');
    x += ref.w + gap;
  }
  // the finished book, at the same scale
  const bx = x + (bookCol - book.w) / 2;
  const by = H - book.h;
  s += `<rect x="${bx + px(3)}" y="${by - px(2)}" width="${book.w}" height="${book.h}" fill="#d9d4c6" stroke="${EDGE}" stroke-width="${px(0.8)}"/>`;
  s += `<rect x="${bx}" y="${by}" width="${book.w}" height="${book.h}" fill="${PAGE}" stroke="${EDGE}" stroke-width="${px(1)}"/>`;
  s += `<line x1="${bx}" y1="${by}" x2="${bx}" y2="${H}" stroke="${INK}" stroke-width="${px(2)}"/>`;
  s += label(bx + book.w / 2, by - px(2), 'Your book');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(W * k)}" height="${Math.round(H * k)}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Your book on the paper, to scale">${s}</svg>`;
}
