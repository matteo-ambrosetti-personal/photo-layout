import type { BookDoc, Design, PrintSheet, Size, Slot } from './types';

/**
 * A model of folding a printed sheet, with paper that has thickness.
 *
 * Paper bends but does not stretch. Every point of the sheet is followed through the folds: in a fold a layer runs
 * round an arc as long as the paper that lies in it, so the layer on the outside of a stack uses more paper to get
 * round than the one inside. How far the inner pages stick out, how much of a page a fold hides and how the book ends
 * up looking all come out of that; nothing is drawn by hand.
 *
 * Coordinates are mm: x to the right and y down as the sheet lies in front of you, z towards you.
 */

/** A panel of the grid that the folds and cuts divide the sheet in. */
export interface Panel {
  sheet: number;
  row: number;
  col: number;
}

/** One movement of the hands. `t` runs from 0 to 1 while it happens. */
export type Move =
  /** Folds along a grid line. `over`: towards you, or else behind. `moves` are the panels that travel. */
  | { kind: 'fold'; axis: 'x' | 'y'; line: number; row?: number; moves: (p: Panel) => boolean; bends: (p: Panel) => boolean; over: boolean }
  /** The mini zine: both ends are pushed together until the cut opens in a cross, then the pages are wrapped round. */
  | { kind: 'push' }
  | { kind: 'wrap' }
  | { kind: 'cut' }
  | { kind: 'staple' }
  | { kind: 'trim'; top?: boolean; open?: boolean }
  /** Nobody holds it: the folds spring back a little. */
  | { kind: 'rest' };

export interface FoldStep {
  text: string;
  /** Movements made one after the other. */
  moves: Move[];
}

export interface FoldPlan {
  cols: number;
  rows: number;
  steps: FoldStep[];
}

/** What a fold takes from each page it joins, for `layers` of paper inside it: a quarter of a circle along the middle of the paper. */
export const lossMm = (layers: number | null, mm: number): number => (layers === null ? 0 : (Math.PI / 4) * (layers + 1) * mm);

/** Where the folds between columns fall, for each row of the sheet, from edge to edge. */
export type Creases = number[][];

const evenly = (sheet: Size, cols: number, rows: number): Creases => Array.from({ length: rows }, () => Array.from({ length: cols + 1 }, (_, c) => (c * sheet.w) / cols));

const rowsOf = (slots: Slot[]): Slot[][] => [...new Set(slots.map((s) => s.y))].sort((a, b) => a - b).map((y) => slots.filter((s) => s.y === y).sort((a, b) => a.x - b.x));

/**
 * Where a sheet must be folded for the book to close flat and flush. Equal panels do not do it: a page whose fold
 * goes round other pages needs more paper than one inside. Every page gets what is seen of it, the same for all,
 * plus what its folds take. When one row of the sheet needs more paper than another, the pages that hang on a fold
 * at their open side are set back a little, which nobody sees, rather than letting the rest wave.
 * Null when moving the folds does not help: in books that are trimmed, or where the sheet's own edges decide.
 */
export function creasesOf(design: Design, count: number, sheet: Size, made: PrintSheet[], mm: number): { at: Creases; seen: number; setBack: number; width(page: number): number } | null {
  const folds = design.folds?.(count);
  if (!folds || folds.trimmed || made.length !== 1) return null;
  const rows = rowsOf(made[0].front.slots);
  const loss = (page: number) => ({ spine: lossMm(folds.pages[page - 1].spine, mm), open: lossMm(folds.pages[page - 1].open, mm) });
  const taken = rows.map((r) => r.reduce((sum, s) => sum + loss(s.page).spine + loss(s.page).open, 0));
  const least = Math.min(...taken);
  const seen = (sheet.w - least) / rows[0].length;
  let setBack = 0;
  const at: Creases = [];
  for (const [i, r] of rows.entries()) {
    const over = taken[i] - least;
    const hung = r.filter((s) => folds.pages[s.page - 1].open !== null);
    if (over > 1e-9 && !hung.length) return null;
    const less = over / Math.max(1, hung.length);
    setBack = Math.max(setBack, less);
    let x = 0;
    at.push([0, ...r.map((s) => (x += seen + loss(s.page).spine + loss(s.page).open - (hung.includes(s) ? less : 0)))]);
  }
  // Covers printed on the back of another page are as wide as that one.
  const width = (page: number): number => {
    const i = rows.findIndex((r) => r.some((s) => s.page === page));
    if (i < 0) return page === 1 ? width(2) : width(page - 1);
    const c = rows[i].findIndex((s) => s.page === page);
    return at[i][c + 1] - at[i][c];
  };
  return { at, seen, setBack, width };
}

/** Prints the pages and their lines where the folds really fall. */
export function placeOnCreases(sheet: Size, made: PrintSheet, at: Creases): PrintSheet {
  const rows = at.length;
  const cols = at[0].length - 1;
  const colOf = (x: number) => Math.round((x / sheet.w) * cols);
  const rowOf = (y: number) => Math.min(rows - 1, Math.max(0, Math.floor((y / sheet.h) * rows)));
  const slots = (list: Slot[], back: boolean) =>
    list.map((s) => {
      if (s.page === 0) return s;
      // The back is seen after turning the sheet over left to right.
      const c = colOf(back ? sheet.w - s.x - s.w : s.x);
      const [a, b] = [at[rowOf(s.y + s.h / 2)][c], at[rowOf(s.y + s.h / 2)][c + 1]];
      return { ...s, x: back ? sheet.w - b : a, w: b - a };
    });
  const lines = made.front.lines.flatMap((l) => {
    if (Math.abs(l.x1 - l.x2) < 0.01) {
      // A line between columns takes a small step from one row to the next.
      const c = colOf(l.x1);
      const [from, to] = [Math.min(l.y1, l.y2), Math.max(l.y1, l.y2)];
      return at.flatMap((row, r) => {
        const [a, b] = [Math.max(from, (r * sheet.h) / rows), Math.min(to, ((r + 1) * sheet.h) / rows)];
        return b - a > 0.01 ? [{ ...l, x1: row[c], x2: row[c], y1: a, y2: b }] : [];
      });
    }
    // Lines between rows start and stop at a fold: a cut goes as far as the furthest of the two, a fold keeps the rest.
    const below = Math.min(rows - 1, Math.round((l.y1 / sheet.h) * rows));
    const near = [at[Math.max(0, below - 1)], at[below]];
    const end = (x: number, way: 'min' | 'max') => (Math.abs(x) < 0.01 || Math.abs(x - sheet.w) < 0.01 ? x : Math[way](...near.map((r) => r[colOf(x)])));
    const cut = l.kind === 'cut';
    return [{ ...l, x1: end(Math.min(l.x1, l.x2), cut ? 'min' : 'max'), x2: end(Math.max(l.x1, l.x2), cut ? 'max' : 'min') }];
  });
  return { front: { slots: slots(made.front.slots, false), lines }, back: made.back && { ...made.back, slots: slots(made.back.slots, true) } };
}

/** How paper behaves, by its sort. */
interface Stuff {
  /** How far it can be bent or pulled before it keeps the shape: typical values for paper. */
  yields: number;
}
const STUFF: Record<BookDoc['paperSort'], Stuff> = { plain: { yields: 0.009 }, photo: { yields: 0.007 }, art: { yields: 0.012 } };

/**
 * How far a fold opens again when it is let go. The bend that stays is what is left after the elastic part has sprung
 * back: 3·(yield strain)/thickness of curvature, over the length of the arc.
 */
export const springBack = (layers: number, sort: BookDoc['paperSort']): number => Math.min(1.2, ((3 * Math.PI) / 2) * (layers + 1) * STUFF[sort].yields);

export type P3 = [number, number, number];

/** A fold as it stands: which panels it touches and where its hinge is, found by following the folds before it. */
interface Bend {
  axis: 0 | 1;
  hinge: number;
  /** Which side of the hinge travels, and whether it comes towards you. */
  side: 1 | -1;
  way: 1 | -1;
  inner: number;
  /** Middle of the layer that keeps still. */
  ref: number;
  moves: (p: Panel) => boolean;
  bends: (p: Panel) => boolean;
  /** Layers of paper inside the outermost one. */
  layers: number;
}

/** Follows one point through one fold. `depth` is how far its layer lies, as a whole, from the inside of the fold. */
function bend(b: Bend, panel: Panel, point: P3, depth: number, angle: number): P3 {
  const goes = b.moves(panel);
  const bends = b.bends(panel);
  if (!bends && !goes) return point;
  const s = (point[b.axis] - b.hinge) * b.side;
  const h = (b.inner - point[2]) * b.way;
  const layer = bends ? Math.max(1e-6, depth) : b.ref;
  const start = b.hinge - (b.side * angle * b.ref) / 2;
  const run = s + (angle * layer) / 2;
  const a = bends ? Math.min(angle, Math.max(0, run / layer)) : angle;
  const rest = !bends || run > angle * layer ? run - angle * layer : Math.min(0, run);
  const out: P3 = [...point];
  out[b.axis] = start + b.side * (h * Math.sin(a) + rest * Math.cos(a));
  out[2] = b.inner + b.way * (-h * Math.cos(a) + rest * Math.sin(a));
  return out;
}

const TIGHT = 0.5;

/**
 * The mini zine once it stands on its long fold, seen from above: two strips of four pages, joined at both ends. Each
 * is a line of straight pages and round folds. The leaves turn as the hands ask, and the pages in between give way
 * until the strips meet at both ends.
 */
export class Loop {
  private angles: { back: number[]; front: number[] } = { back: [0, 0, 0, 0], front: [0, 0, 0, 0] };
  private shift: [number, number] = [0, 0];
  private runs: Record<'back' | 'front', { from: number; x: number; w: number; a: number; bend: number }[]> = { back: [], front: [] };
  /** How far apart the ends of the two strips are, in mm. */
  gap = 0;

  constructor(private at: { back: number[]; front: number[] }, private mm: number) {}

  /** Radius of each fold along the middle of the paper: only the cover's goes round the other pages. */
  private radius = { back: [TIGHT, TIGHT, TIGHT], front: [TIGHT, TIGHT, TIGHT + 3] };

  /** Every stretch of a strip: where it starts, which way it runs, how it bends. */
  private run(which: 'back' | 'front', dir: number[]) {
    const c = this.at[which];
    const out: { from: number; x: number; w: number; a: number; bend: number }[] = [];
    let [x, w, u] = [0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const half = i < 3 ? (Math.PI * this.radius[which][i] * this.mm) / 2 : 0;
      out.push({ from: u, x, w, a: dir[i], bend: 0 });
      const flat = c[i + 1] - half - u;
      x += Math.cos(dir[i]) * flat;
      w += Math.sin(dir[i]) * flat;
      u += flat;
      if (i === 3) break;
      const k = (dir[i + 1] - dir[i]) / (2 * half);
      out.push({ from: u, x, w, a: dir[i], bend: k });
      if (Math.abs(k) < 1e-9) {
        x += Math.cos(dir[i]) * 2 * half;
        w += Math.sin(dir[i]) * 2 * half;
      } else {
        x += (Math.sin(dir[i + 1]) - Math.sin(dir[i])) / k;
        w -= (Math.cos(dir[i + 1]) - Math.cos(dir[i])) / k;
      }
      u += 2 * half;
    }
    return { out, x, w };
  }

  /** `push` closes the strips into a cross, `wrap` turns the leaves of the cross together. `open` leaves them apart by an angle. */
  set(push: number, wrap: number, open = 0): void {
    const q = Math.PI / 2;
    const leaf = [1, 2, 3].map((i) => i * (q * (1 - wrap) + open * wrap));
    const lean = q * push;
    const dir =
      wrap > 0 || push >= 1
        ? { back: [leaf[1] - 2 * q, leaf[0], leaf[0] - 2 * q, 0], front: [leaf[1] - 2 * q, leaf[2] - 4 * q, leaf[2] - 2 * q, 0] }
        : { back: [0, lean, -lean, 0], front: [0, -lean, lean, 0] };
    // Small turns of the four pages in between bring the ends together.
    const free = [['back', 1], ['back', 2], ['front', 1], ['front', 2]] as const;
    const miss = (): [number, number] => {
      const [b, f] = [this.run('back', dir.back), this.run('front', dir.front)];
      // The back strip starts and ends one thickness behind the front one.
      const a0 = dir.front[0];
      return [b.x - f.x - Math.sin(a0) * this.mm, b.w - f.w - this.mm + Math.cos(a0) * this.mm];
    };
    for (let i = 0; i < 60; i++) {
      const m = miss();
      if (Math.hypot(...m) < 1e-4) break;
      const J = free.map(([k, j]) => {
        dir[k][j] += 1e-5;
        const n = miss();
        dir[k][j] -= 1e-5;
        return [(n[0] - m[0]) / 1e-5, (n[1] - m[1]) / 1e-5];
      });
      const soft = 1e-2 * Math.hypot(...m) + 1e-6;
      const A = J.reduce((s, [a]) => s + a * a, soft);
      const B = J.reduce((s, [a, b]) => s + a * b, 0);
      const D = J.reduce((s, [, b]) => s + b * b, soft);
      const det = A * D - B * B;
      const [u, v] = [(D * m[0] - B * m[1]) / det, (A * m[1] - B * m[0]) / det];
      const step = J.map(([a, b]) => a * u + b * v);
      const big = Math.max(1, ...step.map((s) => Math.abs(s) / 0.2));
      free.forEach(([k, j], n) => (dir[k][j] -= step[n] / big));
    }
    this.gap = Math.hypot(...miss());
    this.angles = dir;
    const f = this.run('front', dir.front);
    this.runs = { back: this.run('back', dir.back).out, front: f.out };
    this.shift = [this.at.front[4] - f.x, -f.w];
  }

  /** A point of a strip: `u` along the paper, `off` in front of its middle. */
  place(which: 'back' | 'front', u: number, off: number): [number, number] {
    const out = this.runs[which];
    let i = out.length - 1;
    while (i > 0 && out[i].from > u) i--;
    const s = out[i];
    const l = u - s.from;
    const a = s.a + s.bend * l;
    const [x, w] = Math.abs(s.bend) < 1e-9 ? [s.x + Math.cos(s.a) * l, s.w + Math.sin(s.a) * l] : [s.x + (Math.sin(a) - Math.sin(s.a)) / s.bend, s.w - (Math.cos(a) - Math.cos(s.a)) / s.bend];
    const a0 = this.angles.front[0];
    const start = which === 'back' ? [-Math.sin(a0) * this.mm, Math.cos(a0) * this.mm] : [0, 0];
    return [x + start[0] + this.shift[0] + Math.sin(a) * off, w + start[1] + this.shift[1] - Math.cos(a) * off];
  }
}

export interface Where {
  step: number;
  t: number;
}

/** The whole folding of a book: gives the place of any point of the paper at any moment. */
export class Folding {
  readonly creases: Creases;
  readonly moves: { move: Move; step: number }[];
  private bends = new Map<Move, Bend>();
  private loop: Loop | null = null;
  /** The angle of each movement now, and how far the mini zine has got. */
  private now: { bend: Bend; angle: number }[] = [];
  private looping = false;

  constructor(readonly plan: FoldPlan, readonly sheet: Size, readonly sheets: number, readonly mm: number, readonly sort: BookDoc['paperSort'], creases: Creases | null) {
    this.creases = creases ?? evenly(sheet, plan.cols, plan.rows);
    this.moves = plan.steps.flatMap((s, step) => s.moves.map((move) => ({ move, step })));
    if (this.moves.some((m) => m.move.kind === 'push')) this.loop = new Loop({ back: this.creases[0], front: this.creases[1] }, mm);
    const done: { bend: Bend; angle: number }[] = [];
    for (const { move } of this.moves) {
      if (move.kind !== 'fold') continue;
      this.now = done;
      const b = this.hinge(move);
      this.bends.set(move, b);
      done.push({ bend: b, angle: Math.PI });
    }
    this.now = [];
  }

  panels(): Panel[] {
    const { rows, cols } = this.plan;
    return Array.from({ length: this.sheets * rows * cols }, (_, i) => ({ sheet: Math.floor(i / (rows * cols)), row: Math.floor((i % (rows * cols)) / cols), col: i % cols }));
  }

  /** The part of the sheet a panel is. */
  box({ row, col }: Panel) {
    const h = this.sheet.h / this.plan.rows;
    return { x0: this.creases[row][col], x1: this.creases[row][col + 1], y0: row * h, y1: (row + 1) * h };
  }

  private hinge(m: Extract<Move, { kind: 'fold' }>): Bend {
    const axis = m.axis === 'x' ? 0 : 1;
    const panels = this.panels();
    const bending = panels.filter(m.bends);
    const mids = bending.map((p) => {
      const b = this.box(p);
      return { p, at: this.follow(p, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 0) };
    });
    const edge = bending.find((p) => (m.row === undefined || p.row === m.row) && (axis === 0 ? p.col === m.line : p.row === m.line))!;
    const b = this.box(edge);
    const hinge = this.follow(edge, axis === 0 ? b.x0 : (b.x0 + b.x1) / 2, axis === 1 ? b.y0 : (b.y0 + b.y1) / 2, 0)[axis];
    const goer = mids.find(({ p }) => m.moves(p))!;
    const way = m.over ? 1 : -1;
    const inner = way * Math.max(...mids.map(({ at }) => at[2] * way)) + (way * this.mm) / 2;
    const depth = mids.map(({ at }) => (inner - at[2]) * way);
    const ref = Math.min(...depth);
    return { axis, hinge, side: goer.at[axis] > hinge ? 1 : -1, way, inner, ref, moves: m.moves, bends: m.bends, layers: Math.round((Math.max(...depth) - ref) / this.mm) * 2 };
  }

  /** Sets the moment to show. */
  to({ step, t }: Where): void {
    this.now = [];
    this.looping = false;
    let [push, wrap, open] = [0, 0, 0];
    const mine = this.moves.filter((m) => m.step === step).length || 1;
    let k = 0;
    const resting = this.moves.find((m) => m.move.kind === 'rest' && m.step <= step);
    const rest = resting ? (resting.step < step ? 1 : smooth(t)) : 0;
    for (const m of this.moves) {
      const part = m.step < step ? 1 : m.step > step ? 0 : smooth(t * mine - k++);
      const { move } = m;
      if (move.kind === 'fold') {
        const b = this.bends.get(move)!;
        // A long fold that holds the pages at their head does not open while the book is shut.
        // Nor do folds that others have closed in.
        const held = move.axis === 'y' || this.moves.slice(this.moves.indexOf(m) + 1).some(({ move: x }) => x.kind === 'fold' && this.panels().some((p) => move.moves(p) && x.bends(p)));
        const spring = held ? 0 : springBack(b.layers, this.sort);
        if (part > 0) this.now.push({ bend: b, angle: Math.max(1e-6, part * Math.PI - rest * spring) });
      } else if (move.kind === 'push') push = part;
      else if (move.kind === 'wrap') wrap = part;
    }
    open = rest * springBack(0, this.sort);
    if (this.loop && push > 0) {
      this.looping = true;
      this.loop.set(push, wrap, open);
    }
  }

  /** Where a point of the printed sheet is now: `off` mm in front of the middle of the paper. */
  follow(panel: Panel, x: number, y: number, off: number): P3 {
    return this.along(panel, y)(x, off);
  }

  /** The same for many points at one height of a panel. */
  along(panel: Panel, y: number): (x: number, off: number) => P3 {
    const { x0, x1, y0, y1 } = this.box(panel);
    const z = -panel.sheet * this.mm;
    // The layer is measured in the flat middle of the panel, away from the round of its other folds.
    let across: P3 = [(x0 + x1) / 2, y, z];
    let middle: P3 = [(x0 + x1) / 2, (y0 + y1) / 2, z];
    const depths = this.now.map(({ bend: b, angle }) => {
      const deep = (q: P3) => (b.inner - q[2]) * b.way;
      const m = deep(middle);
      const depth = b.axis ? m : deep(across);
      across = bend(b, panel, across, depth, angle);
      middle = bend(b, panel, middle, m, angle);
      return depth;
    });
    const which = panel.row === 0 ? 'back' : 'front';
    return (x, off) => {
      const p = this.now.reduce<P3>((q, { bend: b, angle }, i) => bend(b, panel, q, depths[i], angle), [x, y, z + off]);
      if (!this.looping) return p;
      // Standing on its long fold: the row that went behind now faces away.
      const [px, pw] = this.loop!.place(which, x, which === 'back' ? -off : off);
      return [px, p[1], -pw];
    };
  }

  get gap(): number {
    return this.loop?.gap ?? 0;
  }
}

export const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/**
 * The folds of a strip, one after the other: the pages folded so far travel as one stack. `path` lists its panels in
 * order and `first` is the page on the first one. Pages that open side by side are folded face to face.
 */
export function alongStrip(path: [row: number, col: number][], first: number, from = 0, to = path.length - 1): Move[] {
  const place = (p: Panel) => path.findIndex(([r, c]) => r === p.row && c === p.col);
  return Array.from({ length: to - from }, (_, k): Move => {
    const i = from + k;
    const [[r0, c0], [r1, c1]] = [path[i], path[i + 1]];
    const beside = r0 === r1;
    return { kind: 'fold', axis: beside ? 'x' : 'y', line: beside ? Math.max(c0, c1) : Math.max(r0, r1), row: beside ? r0 : undefined, over: (first + i) % 2 === 0, moves: (p) => place(p) <= i, bends: (p) => place(p) === i || place(p) === i + 1 };
  });
}

/** Folds every layer along a grid line. `moves` lists the rows or columns that travel. */
export const foldAll = (axis: 'x' | 'y', line: number, moves: number[], over = false): Move => ({ kind: 'fold', axis, line, over, moves: (p) => moves.includes(axis === 'x' ? p.col : p.row), bends: () => true });
