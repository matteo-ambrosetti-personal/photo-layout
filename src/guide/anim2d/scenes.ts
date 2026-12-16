import type { ImpositionPlan, Slot } from '../../export/imposition';
import { innerLines } from '../sheetSvg';
import { bounds, flat, foldAll, foldingMany, formPanels, turnOver, type Fold, type Panel } from './paper';
import {
  arc,
  arrow,
  badge,
  clamp,
  cutLine,
  defs,
  EDGE,
  faceBody,
  fit,
  foldLine,
  glueRect,
  hole,
  INK,
  lerp,
  MOUNTAIN,
  PAPER,
  panels,
  partial,
  poly,
  r2,
  repeatSign,
  scissors,
  seg,
  sideArt,
  tag,
  THREAD,
  turnSign,
  VALLEY,
  viewSign,
  VH,
  VW,
  X,
  Y,
  type Kit,
  type Stage,
  type Sym,
} from './draw';

/**
 * What each step shows, as plain data (built by the guide from the real
 * imposition), and the animations drawn from it.
 */

export type SewPattern = 'pamphlet-3' | 'pamphlet-5' | 'yotsume' | 'kikko' | 'koki' | 'asanoha' | 'coptic' | 'kettle' | 'long-stitch' | 'case';
export type CoverKind = 'wrap' | 'boards' | 'case' | 'sewn' | 'soft';

export type Scene =
  | { type: 'print'; sheet: number }
  | { type: 'test' }
  | { type: 'fold'; form: number; turned?: boolean; before: Fold[]; folds: Fold[]; turnAfter?: boolean }
  | { type: 'slit'; form: number; before: Fold[]; cut: [number, number, number, number]; slit: [number, number, number, number] }
  | { type: 'cut'; sheet: number; copies?: boolean }
  | { type: 'score'; form: number }
  | { type: 'nest'; forms: number[] }
  | { type: 'stack'; leaves: [number | null, number | null][]; w: number; h: number }
  | { type: 'mount'; pages: [number, number]; w: number; h: number }
  | { type: 'punch'; where: 'fold' | 'edge'; holes: number; pages: [number | null, number | null]; w: number; h: number; small?: boolean }
  | { type: 'sew'; pattern: SewPattern; holes: number; pages: [number | null, number | null]; w: number; h: number; sections: number }
  | { type: 'staple'; pages: [number | null, number | null]; w: number; h: number; label?: string }
  | { type: 'screw'; page: number | null; w: number; h: number }
  | { type: 'coil'; variant: 'coil' | 'rings' | 'comb'; page: number | null; w: number; h: number }
  | { type: 'glue-spine'; fan: boolean }
  | { type: 'glue-sheets'; whole: boolean; w: number; h: number; count: number }
  | { type: 'collapse'; phase: 0 | 1 | 2; front: (number | null)[]; back: (number | null)[] }
  | { type: 'squash'; panels: (number | null)[] }
  | { type: 'accordion'; pages: (number | null)[]; flags?: boolean; first?: 'valley' | 'mountain' }
  | { type: 'join'; a: number; b: number }
  | { type: 'flags'; pages: number[] }
  | { type: 'cover'; kind: CoverKind; spineMm: number }
  | { type: 'trim'; sheets: number }
  | { type: 'press' };

export interface Anim {
  duration: number;
  frame(t: number): string;
  symbols: Sym[];
  /** The moment that explains the step best as a still picture (printed guide, reduced motion). */
  still: number;
}

const AREA = { x: 34, y: 30, w: VW - 68, h: VH - 66 };

export function buildAnim(scene: Scene, plan: ImpositionPlan, kit: Kit, repeat = 1): Anim {
  const a = make(scene, plan, kit);
  if (repeat < 2) return a;
  return { ...a, frame: (t) => a.frame(t) + repeatSign(VW - 38, VH - 22, repeat), symbols: [...a.symbols, 'repeat'] };
}

/** The whole SVG for one moment of an animation (static use: guide file, checks, tests). */
export function animSvg(scene: Scene, plan: ImpositionPlan, kit: Kit, t: number | 'still', repeat = 1): string {
  const a = buildAnim(scene, plan, kit, repeat);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" width="${VW}" height="${VH}"><rect width="${VW}" height="${VH}" fill="#fff"/>${defs(kit)}${a.frame(t === 'still' ? a.still : t)}</svg>`;
}

function make(sc: Scene, plan: ImpositionPlan, kit: Kit): Anim {
  switch (sc.type) {
    case 'print':
      return printAnim(sc.sheet, plan, kit);
    case 'test':
      return testAnim(kit);
    case 'fold':
      return foldAnim(sc, plan, kit);
    case 'slit':
      return slitAnim(sc, plan, kit);
    case 'cut':
      return cutAnim(sc.sheet, plan, kit, sc.copies);
    case 'score':
      return scoreAnim(sc.form, plan, kit);
    case 'nest':
      return nestAnim(sc.forms, plan, kit);
    case 'stack':
      return stackAnim(sc, kit);
    case 'mount':
      return mountAnim(sc, kit);
    case 'punch':
      return punchAnim(sc, kit);
    case 'sew':
      return sewAnim(sc, kit);
    case 'staple':
      return stapleAnim(sc, kit);
    case 'screw':
      return screwAnim(sc, kit);
    case 'coil':
      return coilAnim(sc, kit);
    case 'glue-spine':
      return glueSpineAnim(sc.fan, kit);
    case 'glue-sheets':
      return glueSheetsAnim(sc, kit);
    case 'collapse':
      return collapseAnim(sc, kit);
    case 'squash':
      return squashAnim(sc.panels, kit);
    case 'accordion':
      return accordionAnim(sc.pages, !!sc.flags, sc.first ?? 'valley');
    case 'join':
      return joinAnim(sc, plan, kit);
    case 'flags':
      return flagsAnim(sc.pages, kit);
    case 'cover':
      return coverAnim(sc.kind, kit);
    case 'trim':
      return trimAnim(sc.sheets);
    case 'press':
      return pressAnim(kit);
  }
}

// ------------------------------------------------------------ paper

function startPanels(plan: ImpositionPlan, form: number, turned?: boolean): Panel[] {
  const p = formPanels(plan.forms[form]);
  return turned ? turnOver(p) : p;
}

function union(...bs: { x: number; y: number; w: number; h: number }[]) {
  const x = Math.min(...bs.map((b) => b.x));
  const y = Math.min(...bs.map((b) => b.y));
  return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
}

/** Fold line and arrow for a fold, over the current paper. */
function foldNotation(kit: Kit, f: Fold, state: Panel[], st: Stage, opacity: number): string {
  const b = bounds(state);
  const movingPart = state.filter((p) => {
    const c = p.T[f.axis === 'x' ? 4 : 5] + (f.axis === 'x' ? p.T[0] * p.w + p.T[2] * p.h : p.T[1] * p.w + p.T[3] * p.h) / 2;
    return f.move === 'high' ? c > f.at : c < f.at;
  });
  const mb = movingPart.length ? bounds(movingPart) : b;
  const head = f.crease ? 'v' : f.valley ? 'v' : 'm';
  if (f.axis === 'x') {
    const x = X(st, f.at);
    const from = X(st, mb.x + mb.w / 2);
    const to = 2 * x - from;
    const y = Y(st, b.y + b.h * 0.42);
    return foldLine(x, Y(st, b.y) - 8, x, Y(st, b.y + b.h) + 8, f.valley || !!f.crease, opacity) + arc(kit, from, y, to, y, from < to ? -46 : 46, head, opacity, !!f.crease);
  }
  const y = Y(st, f.at);
  const from = Y(st, mb.y + mb.h / 2);
  const to = 2 * y - from;
  const x = X(st, b.x + b.w * 0.58);
  return foldLine(X(st, b.x) - 8, y, X(st, b.x + b.w) + 8, y, f.valley || !!f.crease, opacity) + arc(kit, x, from, x, to, from < to ? 46 : -46, head, opacity, !!f.crease);
}

function creaseLines(state: Panel[], creases: Fold[], st: Stage): string {
  const b = bounds(state);
  return creases
    .map(
      (f) =>
        (f.axis === 'x' ? `<line x1="${X(st, f.at)}" y1="${Y(st, b.y)}" x2="${X(st, f.at)}" y2="${Y(st, b.y + b.h)}"` : `<line x1="${X(st, b.x)}" y1="${Y(st, f.at)}" x2="${X(st, b.x + b.w)}" y2="${Y(st, f.at)}"`) +
        ` stroke="${EDGE}" stroke-width="1" opacity="0.7"/>`,
    )
    .join('');
}

function foldAnim(sc: Extract<Scene, { type: 'fold' }>, plan: ImpositionPlan, kit: Kit): Anim {
  const start = startPanels(plan, sc.form, sc.turned);
  const state = foldAll(start, sc.before);
  const after = foldAll(state, sc.folds);
  const st = fit(union(bounds(state), bounds(after)), AREA);
  const creases = sc.before.filter((f) => f.crease);
  const isFlat = sc.before.every((f) => f.crease);
  const all = sc.folds.every((f) => f.crease);
  const symbols: Sym[] = [];
  if (sc.folds.some((f) => f.crease)) symbols.push('crease');
  if (sc.folds.some((f) => !f.crease && f.valley)) symbols.push('valley');
  if (sc.folds.some((f) => !f.crease && !f.valley)) symbols.push('mountain');
  if (sc.turnAfter) symbols.push('turn');
  const ab = bounds(after);
  return {
    still: 0,
    duration: sc.turnAfter ? 5200 : 3600,
    symbols,
    frame(t) {
      const p = sc.turnAfter ? seg(t, 0.14, 0.55) : seg(t, 0.2, 0.8);
      if (sc.turnAfter && t > 0.6) {
        // turn the folded paper over left to right: it narrows, shows its other side and widens again
        const q = seg(t, 0.66, 0.92);
        const cx = X(st, ab.x + ab.w / 2);
        const k = r2(Math.max(0.02, Math.abs(Math.cos(Math.PI * q))));
        const side = q < 0.5 ? flat(after) : flat(turnOver(after));
        return `<g transform="translate(${cx} 0) scale(${k} 1) translate(${-cx} 0)">${panels(kit, side, st)}</g>` + (q < 1 ? turnSign(kit, X(st, ab.x + ab.w) + 46, Y(st, ab.y + ab.h / 2) - 10) : '');
      }
      const placed = foldingMany(state, sc.folds, p);
      let out = panels(kit, placed, st);
      // earlier creases show on the flat sheet (they would float in the air once it is folded)
      if (isFlat && (all || p <= 0)) out += creaseLines(state, [...creases, ...(all && t > 0.8 ? sc.folds : [])], st);
      const n = 1 - seg(t, 0.16, 0.36);
      if (n > 0) out += sc.folds.map((f) => foldNotation(kit, f, state, st, n)).join('');
      return out;
    },
  };
}

function slitAnim(sc: Extract<Scene, { type: 'slit' }>, plan: ImpositionPlan, kit: Kit): Anim {
  const flatState = startPanels(plan, sc.form);
  const creases = sc.before.filter((f) => f.crease);
  const holding = sc.before.filter((f) => !f.crease);
  const folded = foldAll(flatState, holding);
  const st = fit(bounds(flatState), AREA);
  const [x1, y1, x2, y2] = sc.cut;
  const [s1, t1, s2, t2] = sc.slit;
  return {
    still: 0.5,
    duration: 4200,
    symbols: ['cut'],
    frame(t) {
      // a cut on a folded sheet opens up afterwards; a cut on a flat sheet just stays
      const opening = holding.length ? seg(t, 0.62, 0.92) : seg(t, 0.62, 0.64);
      let out: string;
      if (opening <= 0 || !holding.length) out = panels(kit, flat(folded), st);
      else {
        // unfold the folds that held the paper, last first
        const last = holding[holding.length - 1];
        const before = foldAll(flatState, holding.slice(0, -1));
        out = panels(kit, foldingMany(before, [last], 1 - opening), st);
      }
      if (opening >= 1) out += creaseLines(flatState, creases, st);
      const k = seg(t, 0.12, 0.55);
      if (opening <= 0) {
        out += cutLine(X(st, x1), Y(st, y1), X(st, x2), Y(st, y2), 0.35);
        if (k > 0) out += cutLine(X(st, x1), Y(st, y1), X(st, lerp(x1, x2, k)), Y(st, lerp(y1, y2, k)));
        const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
        out += scissors(X(st, lerp(x1, x2, k)), Y(st, lerp(y1, y2, k)), ang, 0.5 + 0.5 * Math.sin(t * 60), 1);
      }
      if (opening >= 1) out += cutLine(X(st, s1), Y(st, t1), X(st, s2), Y(st, t2));
      return out;
    },
  };
}

// ------------------------------------------------------------ printing

function printAnim(i: number, plan: ImpositionPlan, kit: Kit): Anim {
  const sh = plan.sheets[i];
  const st = fit({ x: 0, y: 0, w: plan.sheetW, h: plan.sheetH }, { x: 60, y: 62, w: VW - 120, h: VH - 92 });
  const w = plan.sheetW * st.s;
  const h = plan.sheetH * st.s;
  const cx = X(st, plan.sheetW / 2);
  const front = sideArt(kit, sh.front, plan.sheetW, plan.sheetH, st, innerLines(plan, i, false));
  const back = sh.back ? sideArt(kit, sh.back, plan.sheetW, plan.sheetH, st, innerLines(plan, i, true)) : '';
  const printer = `<rect x="${r2(cx - w / 2 - 24)}" y="8" width="${r2(w + 48)}" height="44" rx="8" fill="#d9d4c8" stroke="${EDGE}"/><rect x="${r2(cx - w / 2 - 6)}" y="44" width="${r2(w + 12)}" height="6" rx="3" fill="#4a4741"/>${tag(cx, 34, 'printer', 'middle', 12, '#5d5850')}`;
  return {
    still: 0.45,
    duration: sh.back ? 4600 : 3000,
    symbols: sh.back ? ['turn'] : [],
    frame(t) {
      const out = seg(t, 0.02, sh.back ? 0.3 : 0.55);
      const dy = (1 - out) * -(h + 10);
      const k = sh.back ? seg(t, 0.5, 0.78) : 0;
      const cos = Math.cos(Math.PI * k);
      const art = k < 0.5 ? front : back;
      const sx = Math.abs(cos);
      let body = `<g transform="translate(${r2(cx)} 0) scale(${r2(Math.max(0.001, sx))} 1) translate(${r2(-cx)} ${r2(dy)})">${art}</g>`;
      if (sh.back && t > 0.32 && t < 0.52) body += turnSign(kit, X(st, plan.sheetW) + 26, Y(st, plan.sheetH / 2) - 10, seg(t, 0.32, 0.38));
      if (t > 0.86 || (!sh.back && t > 0.6)) body += tag(cx, VH - 8, sh.back && k >= 0.5 ? 'back' : 'front', 'middle', 13, INK, 600);
      return body + printer;
    },
  };
}

function testAnim(kit: Kit): Anim {
  const x0 = 140;
  const y0 = 40;
  const w = 200;
  const h = 200;
  const cross = (dx: number, dy: number, color: string) =>
    `<g stroke="${color}" stroke-width="2.2"><line x1="${x0 + w / 2 - 40 + dx}" y1="${y0 + h / 2 + dy}" x2="${x0 + w / 2 + 40 + dx}" y2="${y0 + h / 2 + dy}"/><line x1="${x0 + w / 2 + dx}" y1="${y0 + h / 2 - 40 + dy}" x2="${x0 + w / 2 + dx}" y2="${y0 + h / 2 + 40 + dy}"/></g>`;
  return {
    still: 0.7,
    duration: 3600,
    symbols: [],
    frame(t) {
      const k = seg(t, 0.25, 0.55);
      let out = `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${PAPER}" stroke="${EDGE}"/>${cross(0, 0, INK)}`;
      if (k > 0) out += `<g opacity="${r2(k)}">${cross(7, 5, VALLEY)}</g>`;
      if (t > 0.6) out += `<g opacity="${r2(seg(t, 0.6, 0.75))}">${arrow(kit, x0 + w / 2 + 52, y0 + h / 2 - 20, x0 + w / 2 + 52, y0 + h / 2 - 15, 1, 2)}${tag(x0 + w + 12, y0 + h / 2 - 16, 'measure the gap', 'start', 12)}</g>`;
      out += tag(x0 + w / 2, y0 + h + 22, 'front cross in black, back cross in blue, seen against a window', 'middle', 12);
      return out;
    },
  };
}

/** Rectangles of slots that touch each other: the pieces left after cutting. */
function pieces(slots: Slot[]): { x: number; y: number; w: number; h: number }[] {
  const boxes = slots.map((s) => ({ x: s.x, y: s.y, w: s.w, h: s.h }));
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const touchX = Math.abs(a.x + a.w - b.x) < 0.5 || Math.abs(b.x + b.w - a.x) < 0.5;
        const touchY = Math.abs(a.y + a.h - b.y) < 0.5 || Math.abs(b.y + b.h - a.y) < 0.5;
        const sameRow = Math.abs(a.y - b.y) < 0.5 && Math.abs(a.h - b.h) < 0.5;
        const sameCol = Math.abs(a.x - b.x) < 0.5 && Math.abs(a.w - b.w) < 0.5;
        if ((touchX && sameRow) || (touchY && sameCol)) {
          boxes[i] = union(a, b);
          boxes.splice(j, 1);
          merged = true;
          break outer;
        }
      }
  }
  return boxes;
}

/** Cuts a sheet into its pieces: every leaf or strip, or (copies) only the copies of a folded form apart. */
function cutAnim(i: number, plan: ImpositionPlan, kit: Kit, copies = false): Anim {
  const sh = plan.sheets[i];
  const st = fit({ x: 0, y: 0, w: plan.sheetW, h: plan.sheetH }, { x: 50, y: 28, w: VW - 100, h: VH - 60 });
  const ps = copies ? sh.placed : pieces(sh.front.slots);
  const xs = [...new Set(ps.flatMap((p) => [r2(p.x), r2(p.x + p.w)]))].filter((x) => x > 0.5 && x < plan.sheetW - 0.5).sort((a, b) => a - b);
  const ys = [...new Set(ps.flatMap((p) => [r2(p.y), r2(p.y + p.h)]))].filter((y) => y > 0.5 && y < plan.sheetH - 0.5).sort((a, b) => a - b);
  const cuts: [number, number, number, number][] = [...xs.map((x) => [x, 0, x, plan.sheetH] as [number, number, number, number]), ...ys.map((y) => [0, y, plan.sheetW, y] as [number, number, number, number])];
  const art = sideArt(kit, sh.front, plan.sheetW, plan.sheetH, st, innerLines(plan, i, false));
  const cx = plan.sheetW / 2;
  const cy = plan.sheetH / 2;
  return {
    still: 0.3,
    duration: Math.min(6000, 2200 + cuts.length * 420),
    symbols: ['cut'],
    frame(t) {
      const sep = seg(t, 0.78, 0.95);
      let out: string;
      if (sep <= 0) out = art;
      else {
        // pieces drift apart, the offcuts fade
        out = `<rect x="${X(st, 0)}" y="${Y(st, 0)}" width="${r2(plan.sheetW * st.s)}" height="${r2(plan.sheetH * st.s)}" fill="#fff" stroke="${EDGE}" opacity="${r2(1 - sep * 0.85)}"/>`;
        for (const p of ps) {
          const dx = Math.sign(p.x + p.w / 2 - cx) * sep * 8;
          const dy = Math.sign(p.y + p.h / 2 - cy) * sep * 8;
          const slots = sh.front.slots.filter((s) => s.x >= p.x - 0.5 && s.y >= p.y - 0.5 && s.x + s.w <= p.x + p.w + 0.5 && s.y + s.h <= p.y + p.h + 0.5);
          out += `<g transform="translate(${r2(dx)} ${r2(dy)})"><rect x="${X(st, p.x)}" y="${Y(st, p.y)}" width="${r2(p.w * st.s)}" height="${r2(p.h * st.s)}" fill="#000" opacity="0.18" transform="translate(2 3)"/>${slots.map((s) => `<g transform="translate(${X(st, s.x)} ${Y(st, s.y)}) scale(${r2(st.s)})">${faceBody(kit, { page: s.page, rot: s.rotation, kind: s.kind }, s.w, s.h, false)}<rect width="${r2(s.w)}" height="${r2(s.h)}" fill="none" stroke="${EDGE}" stroke-width="0.8" vector-effect="non-scaling-stroke"/></g>`).join('')}</g>`;
        }
        return out;
      }
      const span = 0.72 / Math.max(1, cuts.length);
      cuts.forEach(([a, b, c, d], k) => {
        const p = seg(t, 0.06 + k * span, 0.06 + (k + 0.85) * span);
        out += cutLine(X(st, a), Y(st, b), X(st, c), Y(st, d), p >= 1 ? 0.55 : 0.28);
        if (p > 0 && p < 1) {
          out += cutLine(X(st, a), Y(st, b), X(st, lerp(a, c, p)), Y(st, lerp(b, d, p)));
          out += scissors(X(st, lerp(a, c, p)), Y(st, lerp(b, d, p)), a === c ? 90 : 0, 0.5 + 0.5 * Math.sin(t * 80), 0.9);
        }
      });
      return out;
    },
  };
}

function scoreAnim(form: number, plan: ImpositionPlan, kit: Kit): Anim {
  const f = plan.forms[form];
  const start = formPanels(f);
  const st = fit(bounds(start), AREA);
  const folds = f.lines.filter((l) => l.kind === 'fold-valley' || l.kind === 'fold-mountain');
  const line = folds[0];
  return {
    still: 0.5,
    duration: 3200,
    symbols: [],
    frame(t) {
      let out = panels(kit, flat(start), st);
      if (!line) return out;
      const x1 = X(st, line.x1);
      const y1 = Y(st, line.y1);
      const x2 = X(st, line.x2);
      const y2 = Y(st, line.y2);
      const vertical = Math.abs(x1 - x2) < 1;
      const k = seg(t, 0.15, 0.8);
      out += vertical
        ? `<rect x="${r2(x1 + 4)}" y="${r2(y1 - 6)}" width="18" height="${r2(y2 - y1 + 12)}" fill="#c9ccd1" stroke="${EDGE}" opacity="0.9"/>`
        : `<rect x="${r2(x1 - 6)}" y="${r2(y1 + 4)}" width="${r2(x2 - x1 + 12)}" height="18" fill="#c9ccd1" stroke="${EDGE}" opacity="0.9"/>`;
      out += `<line x1="${x1}" y1="${y1}" x2="${r2(lerp(x1, x2, k))}" y2="${r2(lerp(y1, y2, k))}" stroke="${INK}" stroke-width="2" opacity="0.6"/>`;
      const bx = lerp(x1, x2, k);
      const by = lerp(y1, y2, k);
      out += `<rect x="${r2(bx - 7)}" y="${r2(by - 26)}" width="14" height="34" rx="7" fill="#e9dcc0" stroke="${INK}" stroke-width="1.4" transform="rotate(${vertical ? -20 : 70} ${r2(bx)} ${r2(by)})"/>`;
      if (folds.length > 1) out += tag(VW / 2, VH - 10, `then the other ${folds.length - 1} fold line${folds.length > 2 ? 's' : ''}`, 'middle', 12);
      return out;
    },
  };
}

// ------------------------------------------------------------ assembling

function nestAnim(forms: number[], plan: ImpositionPlan, kit: Kit): Anim {
  const n = Math.min(forms.length, 8);
  const sx = 84;
  // the page numbers step out to the right, one column per sheet: keep the last column on the stage
  const L = Math.min(250, VW - 22 - sx - 16 - 32 * (n - 1));
  const cy = 150;
  const gap = Math.min(16, 90 / n);
  const pagesOf = (fid: number) => {
    const f = plan.forms[fid];
    const ps = [...f.front, ...(f.back ?? [])].map((s) => s.page).filter((p): p is number => p !== null);
    return [Math.min(...ps), Math.max(...ps)];
  };
  return {
    still: 0.6,
    duration: 1400 + n * 650,
    symbols: ['side', 'push'],
    frame(t) {
      let out = viewSign(30, 26, 'seen from the top edge');
      out += tag(sx - 12, cy + 5, 'fold', 'end', 12, VALLEY, 600);
      for (let k = 0; k < n; k++) {
        const spread = (n - k) * gap;
        const enter = k === 0 ? 1 : seg(t, 0.08 + ((k - 1) / Math.max(1, n - 1)) * 0.7, 0.08 + (k / Math.max(1, n - 1)) * 0.7);
        if (enter <= 0) continue;
        const dx = (1 - enter) * 190;
        const tip = sx + 6 * k + dx;
        out += `<path d="M${r2(tip + L)} ${r2(cy - spread)} L${r2(tip)} ${cy} L${r2(tip + L)} ${r2(cy + spread)}" fill="none" stroke="${k === 0 ? INK : EDGE}" stroke-width="${k === 0 ? 3 : 2.2}" stroke-linejoin="round" opacity="${r2(0.4 + 0.6 * enter)}"/>`;
        const [lo, hi] = pagesOf(forms[k]);
        const bx = sx + L + 16 + k * 32;
        out += badge(bx, cy - spread - 10, 11, lo, enter) + badge(bx, cy + spread + 10, 11, hi, enter);
        out += tag(tip + L * 0.45, cy - spread - 7, `sheet ${k + 1}`, 'middle', 11, INK, 500).replace('<text', `<text opacity="${r2(enter)}"`);
        if (enter < 1) out += arrow(kit, tip + L + 70, cy, tip + L + 20, cy, 1 - enter, 2.4);
      }
      return out;
    },
  };
}

function card(kit: Kit, page: number | null, x: number, y: number, w: number, h: number, back = false): string {
  return `<g transform="translate(${r2(x)} ${r2(y)})"><rect x="2" y="3" width="${r2(w)}" height="${r2(h)}" fill="#000" opacity="0.15"/><g transform="scale(${r2(w / 100)})">${faceBody(kit, page === null ? null : { page, rot: 0 }, 100, (h / w) * 100, back)}</g><rect width="${r2(w)}" height="${r2(h)}" fill="none" stroke="${EDGE}"/></g>`;
}

function cardSize(w: number, h: number, maxW: number, maxH: number) {
  const s = Math.min(maxW / w, maxH / h);
  return { w: w * s, h: h * s };
}

function stackAnim(sc: Extract<Scene, { type: 'stack' }>, kit: Kit): Anim {
  const leaves = sc.leaves.length > 7 ? [...sc.leaves.slice(0, 6), sc.leaves[sc.leaves.length - 1]] : sc.leaves;
  const n = leaves.length;
  const { w, h } = cardSize(sc.w, sc.h, 150, 200);
  const x0 = 150;
  const y0 = 40;
  const d = 7;
  return {
    still: 0.97,
    duration: 1200 + n * 500,
    symbols: ['push'],
    frame(t) {
      let out = '';
      // bottom leaf first: the last pages go down first so page 1 ends on top
      for (let j = n - 1; j >= 0; j--) {
        const order = n - 1 - j;
        const k = seg(t, 0.05 + (order / n) * 0.75, 0.05 + ((order + 0.9) / n) * 0.75);
        if (k <= 0) continue;
        const fx = x0 + j * d;
        const fy = y0 + j * d;
        out += `<g opacity="${r2(Math.min(1, k * 3))}">${card(kit, leaves[j][0], fx + (1 - k) * 220, fy - (1 - k) * 30, w, h)}</g>`;
      }
      if (t > 0.85)
        out += `<line x1="${x0 - 4}" y1="${y0}" x2="${x0 - 4 + (n - 1) * d}" y2="${y0 + h + (n - 1) * d}" stroke="${VALLEY}" stroke-width="4" opacity="${r2(seg(t, 0.85, 0.95))}"/>${tag(x0 - 12, y0 + h / 2, 'spine', 'end', 13, VALLEY, 600)}`;
      if (sc.leaves.length > n) out += tag(x0 + w + 60, y0 + h + 30, `${sc.leaves.length} leaves`, 'start', 12);
      return out;
    },
  };
}

function mountAnim(sc: Extract<Scene, { type: 'mount' }>, kit: Kit): Anim {
  const { w, h } = cardSize(sc.w, sc.h, 150, 190);
  const ax = 70;
  const bx = 280;
  const y = 40;
  return {
    still: 0.5,
    duration: 4200,
    symbols: ['turn', 'glue'],
    frame(t) {
      const flip = seg(t, 0.12, 0.36);
      const cos = Math.cos(Math.PI * flip);
      const cxA = ax + w / 2;
      let out = `<g transform="translate(${r2(cxA)} 0) scale(${r2(Math.max(0.001, Math.abs(cos)))} 1) translate(${r2(-cxA)} 0)">${flip < 0.5 ? card(kit, sc.pages[0], ax, y, w, h) : card(kit, null, ax, y, w, h, true)}</g>`;
      if (t > 0.04 && t < 0.2) out += turnSign(kit, ax + w / 2, y + h + 26, seg(t, 0.04, 0.1));
      const g = seg(t, 0.4, 0.55);
      if (g > 0) out += glueRect(kit, ax + 6, y + 6, (w - 12) * g, h - 12);
      const m = seg(t, 0.6, 0.88);
      out += card(kit, sc.pages[1], lerp(bx, ax, m), y - m * 4, w, h);
      if (t > 0.56 && t < 0.86) out += arrow(kit, bx - 10, y + h / 2, ax + w + 20, y + h / 2, 1 - m, 2.4);
      if (t > 0.9) out += tag(ax + w / 2, y + h + 26, `page ${sc.pages[1]} up, page ${sc.pages[0]} underneath`, 'middle', 12);
      return out;
    },
  };
}

/** An open spread (two pages side by side), centred, for work on the fold. */
function spread(kit: Kit, pages: [number | null, number | null], w: number, h: number) {
  const { w: pw, h: ph } = cardSize(w, h, 150, 210);
  const x = VW / 2 - pw;
  const y = (VH - ph) / 2 - 4;
  const art = card(kit, pages[0], x, y, pw, ph) + card(kit, pages[1], x + pw, y, pw, ph) + `<line x1="${r2(VW / 2)}" y1="${r2(y)}" x2="${r2(VW / 2)}" y2="${r2(y + ph)}" stroke="${EDGE}" stroke-width="1.4"/>`;
  return { art, x, y, pw, ph };
}

function holesAlong(n: number, y: number, ph: number) {
  return Array.from({ length: n }, (_, i) => y + ph * (n === 1 ? 0.5 : 0.12 + (0.76 * i) / (n - 1)));
}

function punchAnim(sc: Extract<Scene, { type: 'punch' }>, kit: Kit): Anim {
  const n = sc.holes;
  return {
    still: 0.97,
    duration: 1400 + n * 360,
    symbols: sc.small ? [] : ['hole'],
    frame(t) {
      let out: string;
      let hx: number;
      let ys: number[];
      if (sc.where === 'fold') {
        const s = spread(kit, sc.pages, sc.w, sc.h);
        out = s.art + `<rect x="${r2(VW / 2 - 9)}" y="${r2(s.y - 8)}" width="18" height="${r2(s.ph + 16)}" fill="#dcdcdc" stroke="${EDGE}" opacity="0.85"/>`;
        hx = VW / 2;
        ys = holesAlong(n, s.y, s.ph);
      } else {
        const { w, h } = cardSize(sc.w, sc.h, 170, 220);
        const x = VW / 2 - w / 2;
        const y = (VH - h) / 2 - 4;
        out = card(kit, sc.pages[0], x, y, w, h) + `<rect x="${r2(x - 4)}" y="${r2(y - 6)}" width="26" height="${r2(h + 12)}" fill="#dcdcdc" stroke="${EDGE}" opacity="0.85"/>`;
        hx = x + 11;
        ys = sc.small ? Array.from({ length: n }, (_, i) => y + 8 + ((h - 16) * i) / Math.max(1, n - 1)) : holesAlong(n, y, h);
      }
      const span = 0.75 / n;
      let tool = -1;
      ys.forEach((y, i) => {
        const k = seg(t, 0.1 + i * span, 0.1 + (i + 0.7) * span);
        if (k > 0) out += sc.small ? `<circle cx="${r2(hx)}" cy="${r2(y)}" r="2.6" fill="#fff" stroke="${INK}" stroke-width="1.4" opacity="${r2(k)}"/>` : hole(hx, y, i + 1, k);
        if (k > 0 && k < 1) tool = y;
      });
      if (tool >= 0)
        out += `<g transform="translate(${r2(hx)} ${r2(tool)}) rotate(-35)"><line x1="0" y1="0" x2="0" y2="-34" stroke="#7b8085" stroke-width="2.4"/><rect x="-6" y="-62" width="12" height="30" rx="5" fill="#a07a4a" stroke="${INK}"/></g>`;
      return out;
    },
  };
}

type Pt = [number, number];
interface Run {
  pts: Pt[];
  behind: boolean;
}

/** Thread path for a pamphlet stitch: hole numbers with 'in' (towards you) and 'out'. */
function pamphletRuns(seq: number[], ys: number[], fx: number): Run[] {
  const xi = fx + 7;
  const xo = fx - 7;
  const runs: Run[] = [
    {
      pts: [
        [xi + 22, ys[seq[0] - 1] - 16],
        [xi, ys[seq[0] - 1]],
      ],
      behind: false,
    },
  ];
  // seq alternates: we start inside at seq[0] and go out, then in at seq[1], out at seq[2]...
  for (let i = 0; i < seq.length - 1; i++) {
    const a = ys[seq[i] - 1];
    const b = ys[seq[i + 1] - 1];
    const outside = i % 2 === 0;
    runs.push({
      pts: [
        [outside ? xi : xo, a],
        [outside ? xo : xi, a],
      ],
      behind: false,
    });
    runs.push({
      pts: [
        [outside ? xo : xi, a],
        [outside ? xo : xi, b],
      ],
      behind: outside,
    });
  }
  const last = ys[seq[seq.length - 1] - 1];
  runs.push({
    pts: [
      [xo, last],
      [xi, last],
      [xi + 18, last + 14],
    ],
    behind: false,
  });
  return runs;
}

function sewAnim(sc: Extract<Scene, { type: 'sew' }>, kit: Kit): Anim {
  if (sc.pattern === 'pamphlet-3' || sc.pattern === 'pamphlet-5') return pamphletAnim(sc, kit);
  if (sc.pattern === 'coptic' || sc.pattern === 'kettle' || sc.pattern === 'long-stitch' || sc.pattern === 'case') return sectionsAnim(sc);
  return stabAnim(sc, kit);
}

function drawRuns(runs: Run[], k: number): string {
  const lens = runs.map((r) => r.pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - r.pts[i][0], p[1] - r.pts[i][1]), 0));
  const total = lens.reduce((a, b) => a + b, 0);
  let left = total * clamp(k);
  let out = '';
  let head: Pt | null = null;
  for (let i = 0; i < runs.length && left > 0; i++) {
    const f = Math.min(1, left / (lens[i] || 1));
    const pts = partial(runs[i].pts, f);
    out += `<path d="${poly(pts)}" fill="none" stroke="${THREAD}" stroke-width="${runs[i].behind ? 2 : 2.8}" stroke-linecap="round" stroke-linejoin="round"${runs[i].behind ? ' stroke-dasharray="5 4" opacity="0.75"' : ''}/>`;
    head = pts[pts.length - 1];
    left -= lens[i];
  }
  if (head && k < 1)
    out += `<g transform="translate(${r2(head[0])} ${r2(head[1])}) rotate(-30)"><line x1="0" y1="0" x2="0" y2="-26" stroke="#7b8085" stroke-width="2"/><ellipse cx="0" cy="-22" rx="1.4" ry="3" fill="none" stroke="#7b8085" stroke-width="1"/></g>`;
  return out;
}

function pamphletAnim(sc: Extract<Scene, { type: 'sew' }>, kit: Kit): Anim {
  const five = sc.pattern === 'pamphlet-5';
  const seq = five ? [3, 4, 5, 4, 2, 1, 2, 3] : [2, 1, 3, 2];
  return {
    still: 0.6,
    duration: five ? 7000 : 5200,
    symbols: ['hole', 'thread', 'thread-behind'],
    frame(t) {
      const s = spread(kit, sc.pages, sc.w, sc.h);
      const ys = holesAlong(five ? 5 : 3, s.y, s.ph);
      let out = s.art;
      out += ys.map((y, i) => hole(VW / 2, y, i + 1, 1, 'left')).join('');
      out += drawRuns(pamphletRuns(seq, ys, VW / 2), seg(t, 0.06, 0.88));
      if (t > 0.9) out += `<circle cx="${r2(VW / 2 + 9)}" cy="${r2(ys[seq[seq.length - 1] - 1])}" r="4.5" fill="${THREAD}"/>${tag(VW / 2 + 18, ys[seq[seq.length - 1] - 1] - 8, 'knot', 'start', 12, THREAD, 600)}`;
      out += tag(VW / 2, s.y - 8, 'inside the centre pages', 'middle', 11);
      return out;
    },
  };
}

function stabAnim(sc: Extract<Scene, { type: 'sew' }>, kit: Kit): Anim {
  const { w, h } = cardSize(sc.w, sc.h, 170, 220);
  const x = VW / 2 - w / 2;
  const y = (VH - h) / 2 - 4;
  const hx = x + Math.min(22, w * 0.12);
  const main = holesAlong(4, y, h).map((yy) => [hx, yy] as Pt);
  const edge = x;
  const runs: Run[] = [];
  const wrap = (p: Pt) => runs.push({ pts: [p, [edge - 7, p[1]]], behind: false });
  const along = (a: Pt, b: Pt) => runs.push({ pts: [a, b], behind: false });
  const extra: Pt[] = [];
  // the basic four-hole pattern
  wrap(main[1]);
  along(main[1], main[0]);
  wrap(main[0]);
  runs.push({ pts: [main[0], [main[0][0], y - 7]], behind: false });
  along(main[0], main[1]);
  along(main[1], main[2]);
  wrap(main[2]);
  along(main[2], main[3]);
  wrap(main[3]);
  runs.push({ pts: [main[3], [main[3][0], y + h + 7]], behind: false });
  if (sc.pattern !== 'yotsume') {
    // corner stitches: extra holes nearer the spine at head and tail, sewn round the corners
    const cx2 = (edge + hx) / 2;
    const head: Pt = [cx2, y + h * 0.05];
    const tail: Pt = [cx2, y + h * 0.95];
    extra.push(head, tail);
    runs.push({ pts: [head, [edge - 7, head[1]]], behind: false }, { pts: [head, [head[0], y - 7]], behind: false });
    runs.push({ pts: [tail, [edge - 7, tail[1]]], behind: false }, { pts: [tail, [tail[0], y + h + 7]], behind: false });
    if (sc.pattern === 'kikko' || sc.pattern === 'asanoha') {
      const mids = [main[1], main[2]].map((p) => [cx2, p[1]] as Pt);
      extra.push(...mids);
      for (const m of mids) runs.push({ pts: [m, [edge - 7, m[1] - 10]], behind: false }, { pts: [m, [edge - 7, m[1] + 10]], behind: false });
    }
    if (sc.pattern === 'asanoha') runs.push({ pts: [main[0], extra[2]], behind: false }, { pts: [main[3], extra[3]], behind: false });
  }
  return {
    still: 0.6,
    duration: 6400,
    symbols: ['hole', 'thread'],
    frame(t) {
      let out = card(kit, sc.pages[0], x, y, w, h);
      out += main.map((p, i) => hole(p[0], p[1], i + 1)).join('') + extra.map((p) => hole(p[0], p[1], null)).join('');
      out += drawRuns(runs, seg(t, 0.06, 0.9));
      out += tag(edge - 12, y + h / 2, 'spine', 'end', 12, VALLEY, 600);
      return out;
    },
  };
}

function sectionsAnim(sc: Extract<Scene, { type: 'sew' }>): Anim {
  const n = Math.max(2, Math.min(sc.sections, 7));
  const k = Math.max(2, Math.min(sc.holes, 6));
  const bw = 34;
  const x0 = VW / 2 - (n * bw) / 2;
  const y0 = 46;
  const hgt = 200;
  const ys = Array.from({ length: k }, (_, i) => y0 + 14 + ((hgt - 28) * i) / (k - 1));
  return {
    still: 0.6,
    duration: 2000 + n * 900,
    symbols: ['side', 'thread', 'thread-behind'],
    frame(t) {
      let out = viewSign(24, 24, 'spine of the book, seen from behind');
      for (let s = 0; s < n; s++) {
        const appear = seg(t, 0.05 + (s / n) * 0.8, 0.05 + ((s + 0.4) / n) * 0.8);
        if (appear <= 0) continue;
        const x = x0 + s * bw;
        out += `<g opacity="${r2(appear)}"><rect x="${r2(x + 2)}" y="${y0}" width="${bw - 4}" height="${hgt}" rx="5" fill="${PAPER}" stroke="${EDGE}"/>${tag(x + bw / 2, y0 + hgt + 16, String(s + 1), 'middle', 12, INK, 600)}</g>`;
        const sew = seg(t, 0.05 + ((s + 0.35) / n) * 0.8, 0.05 + ((s + 1) / n) * 0.8);
        if (sew <= 0) continue;
        const cx = x + bw / 2;
        const runs: Run[] = [];
        if (sc.pattern === 'long-stitch') {
          for (let i = 0; i < k - 1; i += 2)
            runs.push({
              pts: [
                [cx, ys[i]],
                [cx, ys[i + 1]],
              ],
              behind: false,
            });
          for (let i = 1; i < k - 1; i += 2)
            runs.push({
              pts: [
                [cx, ys[i]],
                [cx, ys[i + 1]],
              ],
              behind: true,
            });
        } else {
          for (let i = 0; i < k - 1; i++)
            runs.push({
              pts: [
                [cx, ys[i]],
                [cx, ys[i + 1]],
              ],
              behind: true,
            });
          if (s > 0)
            for (let i = 0; i < k; i++) {
              const px = cx - bw;
              const loop = sc.pattern === 'coptic' || i === 0 || i === k - 1;
              runs.push({
                pts: loop
                  ? [
                      [cx, ys[i]],
                      [cx - bw / 2, ys[i] - 7],
                      [px, ys[i]],
                      [cx - bw / 2, ys[i] + 5],
                      [cx, ys[i]],
                    ]
                  : [
                      [cx, ys[i]],
                      [px, ys[i]],
                    ],
                behind: false,
              });
            }
        }
        out += drawRuns(runs, sew);
      }
      out += ys.map((y) => `<circle cx="${r2(x0 - 10)}" cy="${r2(y)}" r="2.5" fill="${INK}"/>`).join('');
      if (sc.pattern === 'case' && t > 0.9) out += `<rect x="${r2(x0 - 16)}" y="${y0 - 10}" width="${n * bw + 32}" height="${hgt + 20}" rx="4" fill="none" stroke="#8a6a3a" stroke-width="5" opacity="${r2(seg(t, 0.9, 1))}"/>`;
      return out;
    },
  };
}

function stapleAnim(sc: Extract<Scene, { type: 'staple' }>, kit: Kit): Anim {
  return {
    still: 0.3,
    duration: 3600,
    symbols: [],
    frame(t) {
      const s = spread(kit, sc.pages, sc.w, sc.h);
      const ys = [s.y + s.ph * 0.25, s.y + s.ph * 0.75];
      let out = s.art;
      ys.forEach((y, i) => {
        const a = 0.12 + i * 0.4;
        const down = seg(t, a, a + 0.14) - seg(t, a + 0.2, a + 0.32);
        if (t > a + 0.16) out += `<rect x="${r2(VW / 2 - 2)}" y="${r2(y - 13)}" width="4" height="26" rx="1" fill="#6f7377"/>`;
        if (t > a - 0.05 && t < a + 0.36)
          out += `<g transform="translate(0 ${r2(-40 * (1 - down))})"><rect x="${r2(VW / 2 - 50)}" y="${r2(y - 22)}" width="100" height="18" rx="6" fill="#3d3b37"/><rect x="${r2(VW / 2 - 6)}" y="${r2(y - 6)}" width="12" height="6" fill="#3d3b37"/></g>`;
      });
      out += tag(VW / 2, s.y + s.ph + 22, sc.label ?? 'outside of the booklet, opened flat', 'middle', 11);
      return out;
    },
  };
}

function screwAnim(sc: Extract<Scene, { type: 'screw' }>, kit: Kit): Anim {
  const { w, h } = cardSize(sc.w, sc.h, 170, 220);
  const x = VW / 2 - w / 2;
  const y = (VH - h) / 2 - 4;
  const ys = [y + h * 0.2, y + h * 0.5, y + h * 0.8];
  return {
    still: 0.7,
    duration: 3400,
    symbols: [],
    frame(t) {
      let out = card(kit, sc.page, x, y, w, h);
      ys.forEach((yy, i) => {
        const k = seg(t, 0.1 + i * 0.22, 0.1 + i * 0.22 + 0.18);
        out += hole(x + 14, yy, null, 1);
        if (k > 0)
          out += `<g transform="translate(${r2(x + 14)} ${r2(yy)})" opacity="${r2(k)}"><circle r="9" fill="#c9c2b2" stroke="${INK}" stroke-width="1.6"/><line x1="-5" y1="0" x2="5" y2="0" stroke="${INK}" stroke-width="2" transform="rotate(${r2(k * 270)})"/></g>`;
      });
      return out;
    },
  };
}

function coilAnim(sc: Extract<Scene, { type: 'coil' }>, kit: Kit): Anim {
  const { w, h } = cardSize(sc.w, sc.h, 170, 220);
  const x = VW / 2 - w / 2;
  const y = (VH - h) / 2 - 4;
  const n = sc.variant === 'rings' ? 3 : Math.max(8, Math.round(h / 12));
  const ys = sc.variant === 'rings' ? [y + h * 0.2, y + h * 0.5, y + h * 0.8] : Array.from({ length: n }, (_, i) => y + 8 + ((h - 16) * i) / (n - 1));
  return {
    still: 0.7,
    duration: 3600,
    symbols: [],
    frame(t) {
      let out = card(kit, sc.page, x, y, w, h);
      ys.forEach((yy, i) => {
        out += `<circle cx="${r2(x + 10)}" cy="${r2(yy)}" r="${sc.variant === 'rings' ? 4 : 2.4}" fill="#fff" stroke="${INK}" stroke-width="1.2"/>`;
        const k = seg(t, 0.1 + (i / ys.length) * 0.7, 0.1 + ((i + 1) / ys.length) * 0.7);
        if (k <= 0) return;
        if (sc.variant === 'rings') out += `<circle cx="${r2(x + 2)}" cy="${r2(yy)}" r="13" fill="none" stroke="#9aa0a6" stroke-width="4" opacity="${r2(k)}"/>`;
        else if (sc.variant === 'comb') out += `<path d="M${r2(x + 10)} ${r2(yy)} C${r2(x - 4)} ${r2(yy - 6)}, ${r2(x - 14)} ${r2(yy - 2)}, ${r2(x - 12)} ${r2(yy + 4)}" fill="none" stroke="#3d3b37" stroke-width="3" opacity="${r2(k)}"/>`;
        else out += `<ellipse cx="${r2(x + 3)}" cy="${r2(yy + 3)}" rx="11" ry="4.5" fill="none" stroke="#3d3b37" stroke-width="2" transform="rotate(-24 ${r2(x + 3)} ${r2(yy + 3)})" opacity="${r2(k)}"/>`;
      });
      if (sc.variant === 'comb' && t > 0.8) out += `<rect x="${r2(x - 18)}" y="${r2(y)}" width="8" height="${r2(h)}" rx="3" fill="#3d3b37" opacity="${r2(seg(t, 0.8, 0.95))}"/>`;
      return out;
    },
  };
}

function blockLines(x: number, y: number, w: number, n: number, gap: number, shear = 0): string {
  return Array.from({ length: n }, (_, i) => `<line x1="${r2(x + shear * (i - n / 2))}" y1="${r2(y + i * gap)}" x2="${r2(x + w)}" y2="${r2(y + i * gap)}" stroke="${EDGE}" stroke-width="2.2"/>`).join('');
}

function glueSpineAnim(fan: boolean, kit: Kit): Anim {
  const x = 150;
  const y = 92;
  const n = 14;
  const gap = 8;
  return {
    still: 0.4,
    duration: fan ? 5200 : 3600,
    symbols: ['side', 'glue'],
    frame(t) {
      const shear = fan ? 3 * (seg(t, 0.08, 0.2) - 2 * seg(t, 0.5, 0.62) + seg(t, 0.85, 0.95)) : 0;
      let out = viewSign(24, 24, 'seen from the top edge');
      out += blockLines(x, y, 220, n, gap, shear);
      out += `<rect x="${x + 26}" y="${y - 20}" width="16" height="${n * gap + 32}" rx="3" fill="#5a5650"/>`;
      const passes = fan ? [seg(t, 0.22, 0.45), seg(t, 0.64, 0.84)] : [seg(t, 0.15, 0.7)];
      const k = Math.max(...passes);
      out += glueRect(kit, x - 9 + Math.min(0, shear * -n * 0.5), y - 2, 9, n * gap * k);
      const bx = x - 14;
      const by = y + n * gap * k;
      if (k > 0 && k < 1) out += `<g transform="translate(${r2(bx)} ${r2(by)}) rotate(-40)"><rect x="-4" y="-48" width="8" height="40" rx="3" fill="#a07a4a"/><rect x="-6" y="-10" width="12" height="12" fill="#e9c86a"/></g>`;
      out += tag(x - 18, y + (n * gap) / 2 + 30, 'spine', 'end', 12, VALLEY, 600);
      return out;
    },
  };
}

function glueSheetsAnim(sc: Extract<Scene, { type: 'glue-sheets' }>, kit: Kit): Anim {
  const { w, h } = cardSize(sc.w, sc.h, 150, 200);
  const x = VW / 2 - w / 2 - 30;
  const y = 40;
  return {
    still: 0.7,
    duration: 4200,
    symbols: ['glue'],
    frame(t) {
      let out = card(kit, null, x, y, w, h, true) + tag(x + w / 2, y + h + 18, 'folded sheet 1, blank side up', 'middle', 11);
      const g = seg(t, 0.12, 0.45);
      if (g > 0) {
        if (sc.whole) out += glueRect(kit, x + 4, y + 4, (w - 8) * g, h - 8);
        else {
          const sw = Math.max(8, w * 0.07);
          out += glueRect(kit, x + 2, y + 4, sw, (h - 8) * g) + glueRect(kit, x + w - sw - 2, y + 4, sw, (h - 8) * g);
        }
      }
      const m = seg(t, 0.55, 0.85);
      if (m > 0) out += `<g opacity="${r2(Math.min(1, m * 3))}">${card(kit, null, lerp(x + 230, x + 6, m), lerp(y - 20, y - 4, m), w, h, true)}</g>`;
      out += tag(x - 10, y + h / 2, 'fold', 'end', 12, VALLEY, 600);
      return out;
    },
  };
}

// ------------------------------------------------------------ zines

type Wing = { pts: Pt[]; faces: { n: number | null; side: 1 | -1 }[] };

/** Mini zine seen from above while it collapses: four wings around the centre. */
function collapseAnim(sc: Extract<Scene, { type: 'collapse' }>, kit: Kit): Anim {
  const U = 68;
  const cx = VW / 2;
  const cy = 150;
  const [f0, f1, f2, f3] = sc.front; // e.g. 6 7 8 1 facing you
  const [b0, b1, b2, b3] = sc.back; // behind them: 5 4 3 2
  const wingsAt = (j: number): Wing[] => {
    const hgt = Math.sqrt(Math.max(0, 1 - j * j));
    return [
      {
        pts: [
          [-j - 1, 0],
          [-j, 0],
        ],
        faces: [
          { n: f0, side: 1 },
          { n: b0, side: -1 },
        ],
      },
      {
        pts: [
          [-j, 0],
          [0, hgt],
          [j, 0],
        ],
        faces: [
          { n: f1, side: 1 },
          { n: f2, side: 1 },
        ],
      },
      {
        pts: [
          [-j, 0],
          [0, -hgt],
          [j, 0],
        ],
        faces: [
          { n: b1, side: -1 },
          { n: b2, side: -1 },
        ],
      },
      {
        pts: [
          [j, 0],
          [j + 1, 0],
        ],
        faces: [
          { n: f3, side: 1 },
          { n: b3, side: -1 },
        ],
      },
    ];
  };
  const draw = (ws: Wing[], numbers: boolean) => {
    let out = '';
    for (const w of ws) {
      const pts = w.pts.map(([x, y]) => [cx + x * U, cy + y * U] as Pt);
      out += `<path d="${poly(pts)}" fill="none" stroke="${INK}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/><path d="${poly(pts)}" fill="none" stroke="${PAPER}" stroke-width="2" stroke-linejoin="round"/>`;
      if (!numbers) continue;
      if (pts.length === 2) {
        // numbers towards the outer end of the wing, clear of the wings next to it
        const [a, b] = pts;
        const outer = Math.abs(a[0] - cx) > Math.abs(b[0] - cx) ? a : b;
        const inner = outer === a ? b : a;
        const mx = lerp(inner[0], outer[0], 0.62);
        out += badge(mx, a[1] + 22, 12, w.faces[0].n ?? '') + badge(mx, a[1] - 22, 11, w.faces[1].n ?? '', 0.75);
      } else {
        [0, 1].forEach((i) => {
          const a = pts[i];
          const b = pts[i + 1];
          // 70 % of the way to the tip, so the two faces of a closed wing sit on either side of it
          const k = i === 0 ? 0.7 : 0.3;
          const mx = lerp(a[0], b[0], k);
          const my = lerp(a[1], b[1], k);
          const nx = -(b[1] - a[1]);
          const ny = b[0] - a[0];
          const len = Math.hypot(nx, ny) || 1;
          // outwards from the middle of the diamond; when it is flat, front faces below (towards you), backs above
          const d = nx * (mx - cx) + ny * (my - cy);
          const out1 = Math.abs(d) > 1e-6 ? Math.sign(d) : Math.sign(ny) * w.faces[i].side;
          out += badge(mx + (nx / len) * 20 * out1, my + (ny / len) * 20 * out1, 11, w.faces[i].n ?? '', w.faces[i].side > 0 ? 1 : 0.75);
        });
      }
    }
    return out;
  };
  const youSign = tag(cx, VH - 10, 'you are here: looking at the pages that face you', 'middle', 11, VALLEY, 600) + `<path d="M${cx - 8} ${VH - 30} L${cx} ${VH - 22} L${cx + 8} ${VH - 30}" fill="none" stroke="${VALLEY}" stroke-width="2"/>`;
  if (sc.phase < 2) {
    const [ja, jb] = sc.phase === 0 ? [1, 0.62] : [0.62, 0.02];
    return {
      still: 0.5,
      duration: 3600,
      symbols: ['above', 'push'],
      frame(t) {
        const j = lerp(ja, jb, seg(t, 0.15, 0.85));
        let out = viewSign(24, 24, 'seen from above') + draw(wingsAt(j), true) + youSign;
        if (t < 0.88) out += arrow(kit, cx - (j + 1) * U - 40, cy, cx - (j + 1) * U - 8, cy, 1, 3) + arrow(kit, cx + (j + 1) * U + 40, cy, cx + (j + 1) * U + 8, cy, 1, 3);
        return out;
      },
    };
  }
  // phase 2: close the cross like a book, every wing turning the same way until it lies behind page 1
  return {
    still: 0.6,
    duration: 4200,
    symbols: ['above'],
    frame(t) {
      const k = seg(t, 0.15, 0.85);
      const rays: { ang: number; faces: [number | null, number | null] }[] = [
        { ang: 0, faces: [f3, b3] },
        { ang: lerp(-90, -4, k), faces: [b2, b1] },
        { ang: lerp(-180, -8, k), faces: [b0, f0] },
        { ang: lerp(-270, -12, k), faces: [f1, f2] },
      ];
      let out = viewSign(24, 24, 'seen from above');
      for (const r of [...rays].reverse()) {
        const a = (r.ang * Math.PI) / 180;
        const ex = cx + Math.cos(a) * 2 * U * 0.9;
        const ey = cy - Math.sin(a) * 2 * U * 0.9;
        out += `<line x1="${cx}" y1="${cy}" x2="${r2(ex)}" y2="${r2(ey)}" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><line x1="${cx}" y1="${cy}" x2="${r2(ex)}" y2="${r2(ey)}" stroke="${PAPER}" stroke-width="2"/>`;
      }
      if (k >= 1) out += badge(cx + U, cy + 26, 13, f3 ?? '') + tag(cx + U, cy + 54, 'cover', 'middle', 12, INK, 600) + badge(cx + U * 1.6, cy - 30, 11, f2 ?? '', 0.75) + tag(cx + U * 1.6, cy - 48, 'back cover', 'middle', 11);
      else
        for (const r of rays) {
          const a = (r.ang * Math.PI) / 180;
          out += badge(cx + Math.cos(a) * U * 1.2 + Math.sin(a) * 16, cy - Math.sin(a) * U * 1.2 + Math.cos(a) * 16, 10, r.faces[0] ?? '');
        }
      out += `<circle cx="${cx}" cy="${cy}" r="4" fill="${VALLEY}"/>` + tag(cx - 10, cy - 10, 'spine', 'end', 11, VALLEY, 600) + youSign;
      return out;
    },
  };
}

/** A folded strip squashed flat into a booklet (side view). */
function squashAnim(panelsList: (number | null)[], kit: Kit): Anim {
  const n = panelsList.length;
  return {
    still: 0.4,
    duration: 3600,
    symbols: ['side', 'push'],
    frame(t) {
      const k = seg(t, 0.15, 0.85);
      const ang = lerp(35, 86, k);
      const L = 90;
      const a = (ang * Math.PI) / 180;
      const dx = L * Math.cos(a);
      const x0 = VW / 2 - (dx * n) / 2;
      const zig: Pt[] = Array.from({ length: n + 1 }, (_, i) => [x0 + i * dx, 150 + ((i % 2 ? -1 : 1) * L * Math.sin(a)) / 2]);
      let out = viewSign(24, 24, 'seen from the top edge') + `<path d="${poly(zig)}" fill="none" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
      panelsList.forEach((p, i) => {
        if (p === null) return;
        const [x1, y1] = zig[i];
        const [x2, y2] = zig[i + 1];
        // the numbers fade as the panels close up, then page 1 is named on the outside
        const o = clamp(1 - (k - 0.45) / 0.3);
        if (o > 0) out += badge((x1 + x2) / 2 - 16, (y1 + y2) / 2, 10, p, o);
      });
      if (k > 0.75 && panelsList.includes(1)) {
        const o = clamp((k - 0.75) / 0.2);
        out += badge(VW / 2, 150 - (L * Math.sin(a)) / 2 - 24, 13, 1, o) + tag(VW / 2, 150 + (L * Math.sin(a)) / 2 + 28, 'page 1 ends up on the outside', 'middle', 12, INK, 600).replace('<text', `<text opacity="${r2(o)}"`);
      }
      if (t < 0.9) out += arrow(kit, zig[0][0] - 50, 150, zig[0][0] - 10, 150, 1, 3) + arrow(kit, zig[n][0] + 50, 150, zig[n][0] + 10, 150, 1, 3);
      return out;
    },
  };
}

// ------------------------------------------------------------ accordion and flags

function accordionAnim(pages: (number | null)[], spine: boolean, first: 'valley' | 'mountain'): Anim {
  const n = Math.min(pages.length, 10);
  const L = Math.min(70, 380 / n);
  return {
    still: 0.6,
    duration: 3800,
    symbols: ['side', 'valley', 'mountain'],
    frame(t) {
      const k = seg(t, 0.2, 0.85);
      const ang = (k * 62 * Math.PI) / 180;
      const dx = L * Math.cos(ang);
      const dy = L * Math.sin(ang);
      const x0 = VW / 2 - (dx * n) / 2;
      const pts: Pt[] = Array.from({ length: n + 1 }, (_, i) => [x0 + i * dx, 150 + (i % 2 ? -dy / 2 : dy / 2)]);
      let out = viewSign(24, 24, 'seen from the top edge') + `<path d="${poly(pts)}" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/>`;
      for (let i = 1; i < n; i++) {
        const valley = (i % 2 === 1) === (first === 'valley');
        out += `<circle cx="${r2(pts[i][0])}" cy="${r2(pts[i][1])}" r="${r2(5 - 2 * k)}" fill="${valley ? VALLEY : MOUNTAIN}"/>`;
      }
      if (!spine)
        for (let i = 0; i < n; i++) {
          const p = pages[i];
          if (p === null) continue;
          const mx = (pts[i][0] + pts[i + 1][0]) / 2;
          const my = (pts[i][1] + pts[i + 1][1]) / 2;
          // once the folds close up only the first panel keeps its number, the rest would pile up
          const o = i === 0 ? 1 : clamp(1 - (k - 0.55) / 0.3);
          if (o > 0) out += badge(mx, my + 26, 11, p, o);
        }
      if (k < 0.05) out += tag(VW / 2, 150 - 26, 'blue dot: valley fold, red dot: mountain fold', 'middle', 12);
      return out;
    },
  };
}

function joinAnim(sc: Extract<Scene, { type: 'join' }>, plan: ImpositionPlan, kit: Kit): Anim {
  const A = plan.forms[sc.a];
  const B = plan.forms[sc.b];
  const tab = A.front.find((s) => s.kind === 'glue-tab');
  const tabW = tab?.w ?? 0;
  const total = A.w + B.w - tabW;
  const st = fit({ x: 0, y: 0, w: total, h: Math.max(A.h, B.h) }, { x: 20, y: 70, w: VW - 40, h: 150 });
  const draw = (f: typeof A, ox: number) =>
    f.front
      .map(
        (s) =>
          `<g transform="translate(${r2(X(st, ox + s.x))} ${r2(Y(st, s.y))}) scale(${r2(st.s)})">${faceBody(kit, { page: s.page, rot: s.rotation, kind: s.kind }, s.w, s.h, false)}<rect width="${r2(s.w)}" height="${r2(s.h)}" fill="none" stroke="${EDGE}" vector-effect="non-scaling-stroke"/></g>`,
      )
      .join('');
  return {
    still: 0.5,
    duration: 3400,
    symbols: ['glue', 'push'],
    frame(t) {
      const m = seg(t, 0.3, 0.8);
      const bx = lerp(A.w + 30, A.w - tabW, m);
      let out = draw(A, 0) + `<g opacity="${r2(0.4 + 0.6 * Math.min(1, m * 4))}">${draw(B, bx)}</g>`;
      if (t < 0.8) out += arrow(kit, X(st, bx + B.w / 2) + 40, Y(st, 0) - 20, X(st, bx + B.w / 2) - 10, Y(st, 0) - 20, 1 - m, 2.4);
      return out;
    },
  };
}

function flagsAnim(pages: number[], kit: Kit): Anim {
  const cols = Math.max(1, Math.ceil(pages.length / 3));
  const pw = 22;
  const x0 = VW / 2 - ((cols * 2 + 1) * pw) / 2;
  const y0 = 40;
  const rowH = 70;
  return {
    still: 0.7,
    duration: 2200 + pages.length * 300,
    symbols: ['glue'],
    frame(t) {
      let out = '';
      for (let i = 0; i < cols * 2 + 1; i++) out += `<rect x="${r2(x0 + i * pw)}" y="${y0}" width="${pw}" height="${rowH * 3 + 10}" fill="${i % 2 ? '#e7e2d6' : PAPER}" stroke="${EDGE}"/>`;
      pages.forEach((p, i) => {
        const col = Math.floor(i / 3);
        const row = i % 3;
        const k = seg(t, 0.08 + (i / pages.length) * 0.8, 0.08 + ((i + 0.8) / pages.length) * 0.8);
        if (k <= 0) return;
        const fx = x0 + (col * 2 + 1) * pw;
        const right = row % 2 === 0;
        const w = 86;
        const y = y0 + 8 + row * rowH;
        const x = right ? fx + pw : fx - w;
        const off = (1 - k) * (right ? 120 : -120);
        out += `<g transform="translate(${r2(off)} 0)" opacity="${r2(Math.min(1, k * 2))}">${glueRect(kit, right ? fx + pw - 4 : fx - 2, y, 6, rowH - 16)}<rect x="${r2(x)}" y="${r2(y)}" width="${w}" height="${rowH - 16}" fill="${PAPER}" stroke="${EDGE}"/>${badge(x + w / 2, y + (rowH - 16) / 2, 12, p)}</g>`;
      });
      return out;
    },
  };
}

function coverAnim(kind: CoverKind, kit: Kit): Anim {
  const x = 212;
  const y = 130;
  const w = 210;
  const h = 46;
  return {
    still: 0.6,
    duration: 3800,
    symbols: kind === 'wrap' || kind === 'boards' || kind === 'case' ? ['side', 'glue'] : ['side'],
    frame(t) {
      const k = seg(t, 0.2, 0.85);
      let out = viewSign(24, 24, 'seen from the top edge') + `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${PAPER}" stroke="${EDGE}"/>` + blockLines(x + 2, y + 6, w - 4, 6, 7);
      if (kind === 'wrap' || kind === 'soft') {
        // the cover lies flat under the block, then wraps round the spine onto the top
        const a = lerp(0, Math.PI, k);
        const r = h / 2 + 4;
        const base: Pt[] = [
          [x + w + 6, y + h + 4],
          [x, y + h + 4],
        ];
        const arcPts: Pt[] = Array.from({ length: 12 }, (_, i) => {
          const q = (a * (i + 1)) / 12;
          return [x - r * Math.sin(q), y + h / 2 + r * Math.cos(q)] as Pt;
        });
        const end = arcPts[arcPts.length - 1];
        // along the curve where it leaves the spine: flat to the left, then up, then over the top to the right
        const dir: Pt = [-Math.cos(a), -Math.sin(a)];
        const flapLen = (w + 6) * (k < 0.02 ? 1 : 1);
        const tail: Pt = [end[0] + dir[0] * flapLen * (k < 0.02 ? 0 : 1), end[1] + dir[1] * flapLen * (k < 0.02 ? 0 : 1)];
        const flatTail: Pt = [x - (w + 6), y + h + 4];
        const pts: Pt[] = k < 0.02 ? [...base, flatTail] : [...base, ...arcPts, tail];
        if (kind === 'wrap' && t > 0.1) out += glueRect(kit, x - 6, y, 6, h, seg(t, 0.1, 0.2));
        out += `<path d="${poly(pts)}" fill="none" stroke="#8a6a3a" stroke-width="4" stroke-linejoin="round"/>`;
      } else {
        const gap = lerp(60, 4, k);
        const board = (yy: number) => `<rect x="${x - 6}" y="${r2(yy)}" width="${w + 12}" height="8" rx="2" fill="#8a6a3a"/>`;
        out += board(y - gap - 8) + board(y + h + gap);
        if (kind !== 'sewn' && t > 0.1) out += glueRect(kit, x + 4, y - 4, w - 8, 4, seg(t, 0.1, 0.2)) + glueRect(kit, x + 4, y + h, w - 8, 4, seg(t, 0.1, 0.2));
        if (kind === 'case' && k > 0.7) out += `<path d="M${x - 6} ${r2(y - gap - 4)} Q${x - 26} ${y + h / 2} ${x - 6} ${r2(y + h + gap + 4)}" fill="none" stroke="#8a6a3a" stroke-width="6" opacity="${r2(seg(t, 0.7, 0.9))}"/>`;
        if (kind === 'sewn' && k > 0.8) out += Array.from({ length: 4 }, (_, i) => `<path d="M${x + 2} ${r2(y - gap)} L${x - 4} ${y + (h * i) / 3} L${x + 2} ${r2(y + h + gap)}" fill="none" stroke="${THREAD}" stroke-width="1.6"/>`).join('');
      }
      out += tag(x - 14, y - 10, 'spine', 'end', 12, VALLEY, 600);
      return out;
    },
  };
}

function trimAnim(sheets: number): Anim {
  const n = Math.max(3, Math.min(sheets, 8));
  const sx = 110;
  const L = 250;
  const cy = 150;
  const creep = 4;
  const cutX = sx + L;
  return {
    still: 0.45,
    duration: 3600,
    symbols: ['side', 'cut'],
    frame(t) {
      const k = seg(t, 0.2, 0.65);
      const fade = seg(t, 0.7, 0.9);
      let out = viewSign(24, 24, 'seen from the top edge');
      for (let i = 0; i < n; i++) {
        const spread = (n - i) * 9;
        const len = L + i * creep;
        const endX = fade > 0 ? lerp(sx + len, cutX, fade) : sx + len;
        out += `<path d="M${r2(endX)} ${r2(cy - spread)} L${sx + i * 3} ${cy} L${r2(endX)} ${r2(cy + spread)}" fill="none" stroke="${i ? EDGE : INK}" stroke-width="2.2"/>`;
      }
      out += `<line x1="${cutX}" y1="${r2(cy - n * 9 - 20)}" x2="${cutX}" y2="${r2(lerp(cy - n * 9 - 20, cy + n * 9 + 20, k))}" stroke="#d0453a" stroke-width="3"/>`;
      if (k > 0 && k < 1) out += `<rect x="${cutX - 3}" y="${r2(lerp(cy - n * 9 - 20, cy + n * 9 + 20, k) - 34)}" width="6" height="34" fill="#9aa0a6"/>`;
      out += tag(sx - 10, cy + 4, 'fold', 'end', 12, VALLEY, 600) + tag(cutX + 10, cy + n * 9 + 34, 'front edge', 'start', 12);
      return out;
    },
  };
}

function pressAnim(kit: Kit): Anim {
  return {
    still: 0.4,
    duration: 3200,
    symbols: [],
    frame(t) {
      const k = seg(t, 0.1, 0.55);
      const flatten = seg(t, 0.5, 0.85);
      const bulge = lerp(10, 0, flatten);
      let out = `<line x1="60" y1="230" x2="420" y2="230" stroke="${EDGE}" stroke-width="2"/>`;
      out += `<path d="M150 230 L150 196 Q240 ${r2(196 - bulge)} 330 196 L330 230 Z" fill="${PAPER}" stroke="${INK}" stroke-width="2"/>`;
      const by = lerp(40, 196 - 12 - 2, k);
      out += `<rect x="120" y="${r2(by)}" width="240" height="12" rx="2" fill="#a07a4a"/><rect x="180" y="${r2(by - 60)}" width="120" height="60" rx="4" fill="#5a5650"/>${tag(240, by - 25, 'books', 'middle', 13, '#fff', 600)}`;
      if (k < 1) out += arrow(kit, 240, by - 74, 240, by - 64, 1, 3);
      if (t > 0.88) out += tag(240, 262, 'overnight', 'middle', 13, INK, 600);
      return out;
    },
  };
}
