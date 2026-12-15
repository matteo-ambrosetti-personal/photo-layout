/**
 * A tiny paper-folding simulator used to prove impositions: cells (panels)
 * carry a front and a back page; folds reflect the moving part across a line
 * and stack it on top or underneath. After folding, the stack is read like a
 * book and every page must appear in order and upright.
 */

export interface Face {
  page: number | null;
  rot: 0 | 180;
}

export interface Cell {
  front: Face;
  back: Face | null;
  /** affine [a, b, c, d, e, f]: x = a*u + c*v + e, y = b*u + d*v + f (u, v in 0..1 on the front view) */
  T: number[];
  z: number;
}

export function sheetCells(front: Face[][], back: Face[][] | null, z = 0, ox = 0, oy = 0): Cell[] {
  const cells: Cell[] = [];
  const cols = front[0].length;
  front.forEach((row, r) =>
    row.forEach((f, c) => {
      // the back grid is given as seen after turning the sheet left-right
      const b = back ? back[r][cols - 1 - c] : null;
      cells.push({ front: f, back: b, T: [1, 0, 0, 1, ox + c, oy + r], z });
    }),
  );
  return cells;
}

function centre(c: Cell): [number, number] {
  const [a, b, cc, d, e, f] = c.T;
  return [a * 0.5 + cc * 0.5 + e, b * 0.5 + d * 0.5 + f];
}

export function fold(cells: Cell[], axis: 'x' | 'y', pos: number, move: 'low' | 'high', over: boolean): Cell[] {
  const zmax = Math.max(...cells.map((c) => c.z));
  const zmin = Math.min(...cells.map((c) => c.z));
  return cells.map((c) => {
    const [cx, cy] = centre(c);
    const v = axis === 'x' ? cx : cy;
    const moving = move === 'high' ? v > pos : v < pos;
    if (!moving) return c;
    const [a, b, cc, d, e, f] = c.T;
    const T = axis === 'x' ? [-a, b, -cc, d, 2 * pos - e, f] : [a, -b, cc, -d, e, 2 * pos - f];
    const z = over ? zmax + (zmax - c.z) + 1 : zmin - (c.z - zmin) - 1;
    return { ...c, T, z };
  });
}

type M2 = [number, number, number, number]; // [a, b, c, d] column-major: x = a*u + c*v
const mul = (p: M2, q: M2): M2 => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3]];
const MX: M2 = [-1, 0, 0, 1];
const ROT180: M2 = [-1, 0, 0, -1];
const I: M2 = [1, 0, 0, 1];
const isI = (m: M2) => Math.abs(m[0] - 1) < 1e-9 && Math.abs(m[3] - 1) < 1e-9 && Math.abs(m[1]) < 1e-9 && Math.abs(m[2]) < 1e-9;

/** Transform the whole booklet: optionally turn it over (left-right) and/or rotate 180. */
export function view(cells: Cell[], turn: boolean, rotate: boolean): Cell[] {
  return cells.map((c) => {
    let L: M2 = [c.T[0], c.T[1], c.T[2], c.T[3]];
    let e = c.T[4];
    let f = c.T[5];
    let z = c.z;
    if (turn) {
      L = mul(MX, L);
      e = -e;
      z = -z;
    }
    if (rotate) {
      L = mul(ROT180, L);
      e = -e;
      f = -f;
    }
    return { ...c, T: [L[0], L[1], L[2], L[3], e, f], z };
  });
}

/** Reads the stack top to bottom: leaf k shows page 2k+1 on top and 2k+2 underneath, all upright. */
export function readsAsBook(cells: Cell[], pages: number): boolean {
  const stack = [...cells].sort((a, b) => b.z - a.z);
  if (stack.length * 2 !== pages) return false;
  let expected = 1;
  for (const c of stack) {
    const L: M2 = [c.T[0], c.T[1], c.T[2], c.T[3]];
    const det = L[0] * L[3] - L[1] * L[2];
    const topFace = det > 0 ? c.front : c.back;
    const topIsBack = det < 0;
    const botFace = det > 0 ? c.back : c.front;
    const botIsBack = det > 0;
    if (!topFace || !botFace) return false;
    const orient = (face: Face, isBack: boolean) => mul(mul(L, isBack ? MX : I), face.rot === 180 ? ROT180 : I);
    if (topFace.page !== expected || !isI(orient(topFace, topIsBack))) return false;
    if (botFace.page !== expected + 1 || !isI(mul(MX, orient(botFace, botIsBack)))) return false;
    expected += 2;
  }
  return true;
}

/** Tries every fold direction and viewing side for a fold sequence; true if any reads as a book. */
export function anyFolding(start: Cell[], steps: { axis: 'x' | 'y'; pos: (cells: Cell[]) => number }[], pages: number): boolean {
  const rec = (cells: Cell[], i: number): boolean => {
    if (i === steps.length) {
      for (const turn of [false, true]) for (const rotate of [false, true]) if (readsAsBook(view(cells, turn, rotate), pages)) return true;
      return false;
    }
    const pos = steps[i].pos(cells);
    for (const move of ['low', 'high'] as const) for (const over of [true, false]) if (rec(fold(cells, steps[i].axis, pos, move, over), i + 1)) return true;
    return false;
  };
  return rec(start, 0);
}

/** Midpoint of the current footprint along an axis. */
export function mid(axis: 'x' | 'y') {
  return (cells: Cell[]) => {
    const vals = cells.map((c) => centre(c)[axis === 'x' ? 0 : 1]);
    return (Math.min(...vals) + Math.max(...vals)) / 2;
  };
}
