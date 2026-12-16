import type { Form, Slot } from '../../export/imposition';

/**
 * Flat paper for the 2D step animations. A sheet is a set of panels (one per
 * page or blank area). Folds reflect the panels on one side of a straight line
 * onto the other side, on top (valley fold) or underneath (mountain fold),
 * exactly like the simulator the tests use to prove impositions. Mid-fold, the
 * moving panels are squashed towards the fold line by cos(angle), which reads
 * as a flap turning over when seen from above.
 */

export interface Face {
  page: number | null;
  rot: 0 | 180;
  kind?: Slot['kind'];
}

/** Affine map from panel coordinates (u, v in mm) to the table: x = a*u + c*v + e, y = b*u + d*v + f. */
export type Mat = [number, number, number, number, number, number];

export interface Panel {
  id: number;
  w: number;
  h: number;
  front: Face;
  /** As seen after turning the panel over left to right; null when that side is not printed. */
  back: Face | null;
  T: Mat;
  z: number;
}

export interface Fold {
  /** 'x': the fold line is vertical (x = at); 'y': horizontal (y = at). */
  axis: 'x' | 'y';
  at: number;
  /** Which side of the line moves. */
  move: 'low' | 'high';
  /** Valley fold: the moving part comes towards you and lands on top. Mountain: it goes behind. */
  valley: boolean;
  /** Fold and unfold again (a crease only). */
  crease?: boolean;
}

const apply = (T: Mat, u: number, v: number): [number, number] => [T[0] * u + T[2] * v + T[4], T[1] * u + T[3] * v + T[5]];
export const det = (T: Mat) => T[0] * T[3] - T[1] * T[2];

export function centre(p: Panel): [number, number] {
  return apply(p.T, p.w / 2, p.h / 2);
}

export function bounds(panels: Panel[]): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of panels)
    for (const [u, v] of [
      [0, 0],
      [p.w, 0],
      [0, p.h],
      [p.w, p.h],
    ]) {
      const [x, y] = apply(p.T, u, v);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Panels of one printed form (a folio, a zine sheet, a leaf...), lying flat with the front up. */
export function formPanels(form: Form): Panel[] {
  return form.front.map((s, i) => {
    const behind = form.back?.find((b) => Math.abs(b.x - (form.w - s.x - s.w)) < 0.5 && Math.abs(b.y - s.y) < 0.5) ?? null;
    return {
      id: i,
      w: s.w,
      h: s.h,
      front: { page: s.page, rot: s.rotation, kind: s.kind },
      back: behind ? { page: behind.page, rot: behind.rotation, kind: behind.kind } : null,
      T: [1, 0, 0, 1, s.x, s.y],
      z: 0,
    };
  });
}

/** Turns the whole paper over left to right (or top to bottom), in place. */
export function turnOver(panels: Panel[], axis: 'x' | 'y' = 'x'): Panel[] {
  const b = bounds(panels);
  const c = axis === 'x' ? 2 * b.x + b.w : 2 * b.y + b.h;
  return panels.map((p) => {
    const [a, bb, cc, d, e, f] = p.T;
    const T: Mat = axis === 'x' ? [-a, bb, -cc, d, c - e, f] : [a, -bb, cc, -d, e, c - f];
    return { ...p, T, z: -p.z };
  });
}

function moving(p: Panel, f: Fold): boolean {
  const [x, y] = centre(p);
  const v = f.axis === 'x' ? x : y;
  return f.move === 'high' ? v > f.at : v < f.at;
}

/** The paper after a fold (a crease leaves it as it was). */
export function fold(panels: Panel[], f: Fold): Panel[] {
  if (f.crease) return panels;
  const zs = panels.map((p) => p.z);
  const zmax = Math.max(...zs);
  const zmin = Math.min(...zs);
  return panels.map((p) => {
    if (!moving(p, f)) return p;
    const [a, b, c, d, e, ff] = p.T;
    const T: Mat = f.axis === 'x' ? [-a, b, -c, d, 2 * f.at - e, ff] : [a, -b, c, -d, e, 2 * f.at - ff];
    return { ...p, T, z: f.valley ? zmax + (zmax - p.z) + 1 : zmin - (p.z - zmin) - 1 };
  });
}

export function foldAll(panels: Panel[], folds: Fold[]): Panel[] {
  return folds.reduce(fold, panels);
}

export interface Placed {
  panel: Panel;
  T: Mat;
  /** 0..1, how much the panel is tilted away from flat (for shading). */
  tilt: number;
}

/**
 * The panels mid-fold, in drawing order (bottom first). p runs 0..1; a crease
 * goes most of the way and comes back.
 */
export function folding(panels: Panel[], f: Fold, p: number): Placed[] {
  const k = f.crease ? 0.92 * (p < 0.5 ? p * 2 : (1 - p) * 2) : p;
  const cos = Math.cos(Math.PI * k);
  const after = fold(panels, f);
  const still: Placed[] = [];
  const moved: Placed[] = [];
  panels.forEach((pn, i) => {
    if (!moving(pn, f)) {
      still.push({ panel: pn, T: pn.T, tilt: 0 });
      return;
    }
    const [a, b, c, d, e, ff] = pn.T;
    const T: Mat = f.axis === 'x' ? [a * cos, b, c * cos, d, f.at + (e - f.at) * cos, ff] : [a, b * cos, c, d * cos, e, f.at + (ff - f.at) * cos];
    // past half way the stack of moving panels is upside down: use the order it lands in
    moved.push({ panel: k > 0.5 && !f.crease ? after[i] : pn, T, tilt: Math.sin(Math.PI * k) });
  });
  still.sort((x, y) => x.panel.z - y.panel.z);
  moved.sort((x, y) => x.panel.z - y.panel.z);
  return f.valley ? [...still, ...moved] : [...moved, ...still];
}

export function flat(panels: Panel[]): Placed[] {
  return [...panels].sort((a, b) => a.z - b.z).map((panel) => ({ panel, T: panel.T, tilt: 0 }));
}

/** The face of a panel that looks up, with the transform that draws it upright. */
export function upFace(pl: Placed): { face: Face | null; T: Mat; back: boolean } {
  const { panel, T } = pl;
  if (det(T) >= 0) return { face: panel.front, T, back: false };
  // back content is described as seen after turning left to right: mirror it in panel space
  const [a, b, c, d, e, f] = T;
  return { face: panel.back, T: [-a, -b, c, d, a * panel.w + e, b * panel.w + f], back: true };
}

/**
 * Reads a folded stack like a book: top to bottom, the faces you meet in
 * order. Each entry says whether the page is upright when you get to it
 * (pages under a leaf are read after turning it left to right).
 */
export function readOrder(panels: Panel[]): { page: number; upright: boolean }[] {
  const out: { page: number; upright: boolean }[] = [];
  for (const p of [...panels].sort((a, b) => b.z - a.z)) {
    const up = det(p.T) >= 0;
    const top = up ? p.front : p.back;
    const bottom = up ? p.back : p.front;
    // orientation of a face on the table: panel transform, plus the left-right turn for a back, plus its own 180
    const orient = (face: Face, isBack: boolean, read: 'top' | 'bottom') => {
      let a = p.T[0];
      let d = p.T[3];
      if (isBack) a = -a;
      if (face.rot === 180) {
        a = -a;
        d = -d;
      }
      if (read === 'bottom') a = -a; // turned over left to right to read it
      return a > 0 && d > 0 && Math.abs(p.T[1]) < 1e-9 && Math.abs(p.T[2]) < 1e-9;
    };
    if (top?.page) out.push({ page: top.page, upright: orient(top, !up, 'top') });
    if (bottom?.page) out.push({ page: bottom.page, upright: orient(bottom, up, 'bottom') });
  }
  return out;
}

/** True when the stack reads 1, 2, 3... with every page upright. */
export function readsAsBook(panels: Panel[]): boolean {
  const order = readOrder(panels);
  return order.length > 0 && order.every((o, i) => o.page === i + 1 && o.upright);
}

/**
 * Chooses how to make each fold (which side moves, valley or mountain) so the
 * result reads as a book, preferring valley folds and moving the right or
 * bottom part. Returns null when no choice works.
 */
export function chooseFolds(start: Panel[], lines: { axis: 'x' | 'y' }[], at: (panels: Panel[], axis: 'x' | 'y') => number): { folds: Fold[]; turn: boolean } | null {
  const options: [Fold['move'], boolean][] = [
    ['high', true],
    ['low', true],
    ['high', false],
    ['low', false],
  ];
  const rec = (panels: Panel[], i: number, acc: Fold[]): { folds: Fold[]; turn: boolean } | null => {
    if (i === lines.length) {
      if (readsAsBook(panels)) return { folds: acc, turn: false };
      if (readsAsBook(turnOver(panels))) return { folds: acc, turn: true };
      return null;
    }
    const pos = at(panels, lines[i].axis);
    for (const [move, valley] of options) {
      const f: Fold = { axis: lines[i].axis, at: pos, move, valley };
      const r = rec(fold(panels, f), i + 1, [...acc, f]);
      if (r) return r;
    }
    return null;
  };
  return rec(start, 0, []);
}

/** Middle of the paper along an axis. */
export function middle(panels: Panel[], axis: 'x' | 'y'): number {
  const b = bounds(panels);
  return axis === 'x' ? b.x + b.w / 2 : b.y + b.h / 2;
}

/** Several folds made at once (each moves its own panels), mid-way at p. */
export function foldingMany(panels: Panel[], folds: Fold[], p: number): Placed[] {
  if (folds.length === 1) return folding(panels, folds[0], p);
  const still: Placed[] = [];
  const over: Placed[] = [];
  const under: Placed[] = [];
  for (const pn of panels) {
    const f = folds.find((ff) => moving(pn, ff));
    if (!f) {
      still.push({ panel: pn, T: pn.T, tilt: 0 });
      continue;
    }
    const [pl] = folding([pn], f, p);
    (f.valley ? over : under).push(pl);
  }
  const byZ = (a: Placed, b: Placed) => a.panel.z - b.panel.z;
  return [...under.sort(byZ), ...still.sort(byZ), ...over.sort(byZ)];
}
