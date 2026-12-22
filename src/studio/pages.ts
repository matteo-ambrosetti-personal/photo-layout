import { STUFF, springBack } from './folding';
import type { PaperSort } from './types';

/**
 * How the pages of a finished book move. A page is a strip of paper seen from its edge: it does not stretch, it resists
 * bending as much as its thickness makes it, it has its weight, and the air holds it up as it falls. It hangs on folds
 * that push it back to where they were pressed, and it cannot pass through the page next to it or the table.
 *
 * Each leaf is followed along its top and its bottom edge, so that a corner can lead. Lengths are in metres, x away
 * from the spine to the right and z up from the table; masses and forces are for one metre of spine. The steps are
 * short and solved by position (extended position based dynamics), which stays steady however stiff the paper is.
 */
export interface LeafSpec {
  /** Sheets of paper in the leaf: two where the page is folded back on itself. */
  layers: number;
  /** Glued layers bend as one thick sheet, loose ones slide over each other. */
  glued: boolean;
  /** Middle of the leaf above the table when the book is shut. */
  z: number;
}

/** A fold at the spine from one leaf to another. */
export interface Joint {
  a: number;
  b: number;
  /** Sheets inside it. */
  inside: number;
}

export interface PageStock {
  /** Weight of the paper in kg/m² and thickness in m. */
  weight: number;
  thick: number;
  /** Thickness it bends like, when it is drawn thicker than it is. */
  bends?: number;
  sort: PaperSort;
}

const PARTS = 14;
const NODES = PARTS + 1;
const STEP = 1 / 960;
const GRAVITY = 9.81;
const AIR = 1.2;
/** Drag of a flat plate that moves face on. */
const PLATE = 1.6;
/** A fold is as stiff as this length of the paper beside it, a typical figure for a sharp crease. */
const FOLD_LENGTH = 0.01;
/** Thicker than this, in m, the layers of a sheet come apart along a fold. */
const CARD = 0.0002;
/**
 * Paper swallows movement: its fibres rub on each other when it bends, most of all in a fold. This is how long it
 * takes, in s, to follow a push. Without it a stiff page swings like a springboard.
 */
const RUB = { page: 0.004, fold: 0.04 };
/** How far a fold can be opened, or shut, before it stays there. */
const GIVES = { open: 0.2, shut: 0.15 };

/** How hard the fingers beside the spine press, as a pull next to gravity's 9.81. */
const SPINE = 60;

const HALF = Math.PI / 2;
const turnTo = (a: number, from: number) => from + ((((a - from) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;

interface Hold {
  leaf: number;
  at: number;
  side: number;
  x: number;
  z: number;
}

export class Pages {
  readonly count: number;
  private x: Float64Array;
  private z: Float64Array;
  private ox: Float64Array;
  private oz: Float64Array;
  private vx: Float64Array;
  private vz: Float64Array;
  /** One over the mass of each point. */
  private w: Float64Array;
  /** Room under and over each point, for the cushion of air. */
  private room: Float64Array;
  private bend: number[];
  /** The folds each leaf hangs on. */
  private folds: number[][];
  private heavy: number[];
  /** Where each fold wants to be, and how much of that it has reached since the hands let go. */
  private rest: number[];
  private loose = 0;
  /** Leaves that lie still are left alone until something moves next to them. */
  private quiet: number[];
  private mass: Float64Array;
  private part: number;
  private real: number;
  private hold: Hold | null = null;
  private held = -1;
  private hand: { from: number; to: number; time: number; long: number } | null = null;
  /** How firmly the other hand keeps the rest of the book down while a page turns. */
  private press = 0;
  /** Pages still to turn after this one: ahead, or back when below 0. */
  private next = 0;
  private left = 0;
  /** Seconds since the hands let go. */
  private free = 0;

  constructor(private leaves: LeafSpec[], private joints: Joint[], private long: number, private high: number, private paper: PageStock) {
    this.count = leaves.length;
    const size = this.count * 2 * NODES;
    const list = () => new Float64Array(size);
    [this.x, this.z, this.ox, this.oz, this.vx, this.vz, this.w, this.room] = [list(), list(), list(), list(), list(), list(), list(), list()];
    this.part = long / PARTS;
    this.real = paper.bends ?? paper.thick;
    const one = (STUFF[paper.sort].stiff * this.real ** 3) / 12;
    this.bend = leaves.map((l) => one * (l.glued ? l.layers ** 3 : l.layers));
    this.heavy = leaves.map((l) => l.layers * paper.weight);
    // Air that has to move along with a page weighs about as much as the paper itself.
    const along = (AIR * Math.PI * long) / 8;
    this.folds = leaves.map((_, i) => joints.flatMap((j, n) => (j.a === i || j.b === i ? [n] : [])));
    this.rest = joints.map((j) => springBack(j.inside, paper.sort));
    leaves.forEach((l, i) => {
      for (let e = 0; e < 2; e++)
        for (let k = 0; k < NODES; k++) {
          const n = this.at(i, e, k);
          this.x[n] = k * this.part;
          this.z[n] = l.z;
          // The spine is held: next to a page its folds cannot be moved.
          this.w[n] = (k ? 1 : 1e-6) / ((this.heavy[i] + along) * this.part * (k === 0 || k === PARTS ? 0.5 : 1));
        }
    });
    this.air = leaves.map((_, i) => this.heavy[i] / (this.heavy[i] + along));
    this.quiet = leaves.map(() => 0);
    this.mass = this.w.slice();
  }

  /** Part of the weight that is paper: the air that moves along does not fall. */
  private air: number[];

  private at = (leaf: number, edge: number, k: number) => (leaf * 2 + edge) * NODES + k;

  /** Which way a leaf points from the spine: 0 to the right, π to the left. */
  angle(leaf: number): number {
    const [a, b] = [this.at(leaf, 0, 0), this.at(leaf, 0, PARTS)];
    const [c, d] = [this.at(leaf, 1, 0), this.at(leaf, 1, PARTS)];
    return turnTo(Math.atan2(this.z[b] + this.z[d] - this.z[a] - this.z[c], this.x[b] + this.x[d] - this.x[a] - this.x[c]), HALF);
  }

  /** How many leaves lie on the left. */
  get turned(): number {
    return this.leaves.reduce((n, _, i) => n + (this.angle(i) > HALF ? 1 : 0), 0);
  }

  /** Whether a page is being turned. */
  get busy(): boolean {
    return !!this.hold;
  }

  get still(): boolean {
    return !this.hold && this.free > 3.5;
  }

  /** Takes a leaf between the fingers: `at` metres from the spine, `side` from the bottom edge (0) to the top (1). */
  grab(leaf: number, at: number, side: number): void {
    this.hand = null;
    const p = this.place(leaf, at, side);
    this.hold = { leaf, at: Math.min(this.long, Math.max(this.part, at)), side: Math.min(1, Math.max(0, side)), x: p.x, z: p.z };
    this.held = leaf;
    this.free = 0;
  }

  /** Where the fingers can take the held point: as far round the spine as the paper reaches. */
  reach(angle: number): { x: number; z: number } {
    const h = this.hold;
    const r = (h?.at ?? this.long) * 0.96;
    const from = h ? this.place(h.leaf, 0, h.side).x : 0;
    const low = this.paper.thick * 2;
    return { x: from + r * Math.cos(angle), z: low + this.stack() + r * 0.92 * Math.sin(angle) };
  }

  private stack = () => this.leaves.reduce((s, l) => s + l.layers, 0) * this.paper.thick;

  /** Moves the fingers. */
  move(angle: number): void {
    if (!this.hold) return;
    Object.assign(this.hold, this.reach(angle));
    this.free = 0;
  }

  drop(): void {
    this.next = 0;
    this.hold = null;
    this.hand = null;
    this.free = 0;
  }

  /** Turns the next leaf, or the last one back, the way a hand would. False when there is none. */
  turn(ahead: boolean): boolean {
    // Asked again while a page is on its way: that one hurries up and the next follows.
    if (this.hand) {
      this.next += ahead ? 1 : -1;
      return true;
    }
    const n = this.turned;
    const leaf = ahead ? n : n - 1;
    if (leaf < 0 || leaf >= this.count) return false;
    this.grab(leaf, this.long * 0.94, 0.12);
    this.hand = { from: Math.min(Math.PI, Math.max(0, this.angle(leaf))), to: ahead ? Math.PI * 0.98 : Math.PI * 0.02, time: 0, long: this.next ? 0.5 : 0.95 };
    return true;
  }

  /** Lets time go by, in seconds. */
  step(seconds: number): void {
    this.left += Math.min(seconds, 0.05);
    while (this.left >= STEP) {
      this.left -= STEP;
      this.small(STEP);
    }
  }

  /** Whether a leaf lies still. */
  asleep = (i: number) => this.quiet[i] > 0.3;

  /** Lets a leaf move again, or stops it. */
  private settle(i: number, fast: number, h: number) {
    const was = this.asleep(i);
    this.quiet[i] = fast < 0.003 && this.hold?.leaf !== i ? this.quiet[i] + h : 0;
    if (this.asleep(i) !== was) this.weigh(i, was);
  }

  private wake(i: number) {
    this.quiet[i] = 0;
    this.weigh(i, true);
  }

  private weigh(i: number, moves: boolean) {
    for (let n = this.at(i, 0, 0); n < this.at(i + 1, 0, 0); n++) {
      this.w[n] = moves ? this.mass[n] : 0;
      this.vx[n] = this.vz[n] = 0;
      [this.ox[n], this.oz[n]] = [this.x[n], this.z[n]];
    }
  }

  private small(h: number) {
    const { x, z, ox, oz, vx, vz, room } = this;
    if (this.hand) {
      const hand = this.hand;
      hand.time += this.next ? 1.6 * h : h;
      const k = Math.min(1, hand.time / hand.long);
      this.move(hand.from + (hand.to - hand.from) * k * k * (3 - 2 * k));
      if (k === 1) {
        const { next } = this;
        this.drop();
        this.next = next - Math.sign(next);
        if (next && !this.turn(next > 0)) this.next = 0;
      }
    }
    this.loose = Math.min(1, this.loose + h / 0.4);
    this.free = this.hold ? 0 : this.free + h;
    // Paper rubs on paper: what is left of the swinging dies out.
    const rub = Math.max(0, 1 - (0.6 + 60 * Math.max(0, this.free - 1.5) ** 2) * h);
    this.press = this.hold ? 1 : Math.max(0, this.press - h / 0.5);
    for (let i = 0; i < this.count; i++) {
      if (this.asleep(i)) continue;
      const mass = this.heavy[i] / this.air[i];
      for (let e = 0; e < 2; e++)
        for (let k = 0; k < NODES; k++) {
          const n = this.at(i, e, k);
          vz[n] -= GRAVITY * this.air[i] * h;
          // Fingers lie beside the spine on the pages that stay where they are.
          if (k < 5 && i !== this.held) vz[n] -= SPINE * this.press * h;
          // The air only resists movement across the page, and more where it has to be squeezed out from under it.
          const [a, b] = [this.at(i, e, Math.max(0, k - 1)), this.at(i, e, Math.min(PARTS, k + 1))];
          const [dx, dz] = [x[b] - x[a], z[b] - z[a]];
          const l = Math.hypot(dx, dz) || 1;
          const across = (vz[n] * dx - vx[n] * dz) / l;
          const drag = ((0.5 * AIR * PLATE * Math.abs(across) + 0.02 / (0.002 + room[n]) * 0.012) * h) / mass;
          const slow = across * (1 - 1 / (1 + drag));
          vx[n] = (vx[n] + (slow * dz) / l) * rub;
          vz[n] = (vz[n] - (slow * dx) / l) * rub;
          ox[n] = x[n];
          oz[n] = z[n];
          x[n] += vx[n] * h;
          z[n] += vz[n] * h;
          room[n] = 1;
        }
    }
    this.spine(h);
    if (this.hold) this.pull(h);
    this.flex(h);
    this.tie(h);
    for (let pass = 0; pass < (this.count > 8 ? 1 : 2); pass++) {
      for (let i = 0; i < this.count; i++) {
        if (this.asleep(i)) continue;
        for (let e = 0; e < 2; e++) {
          const from = this.at(i, e, 0);
          this.length(from);
          const half = (this.leaves[i].layers * this.paper.thick) / 2;
          for (let k = 0; k < NODES; k++) if (z[from + k] < half) z[from + k] = half;
        }
      }
      // From the table up on both sides: what lies below carries what lies on it.
      const pair = (i: number) => {
        if (this.asleep(i) && this.asleep(i + 1)) return;
        this.touch(i, i + 1, 0);
        this.touch(i, i + 1, 1);
      };
      for (let i = this.count - 2; i >= 0; i--) if (this.angle(i) < HALF) pair(i);
      for (let i = 0; i + 1 < this.count; i++) if (this.angle(i) >= HALF) pair(i);
    }
    for (let i = 0; i < this.count; i++) {
      if (this.asleep(i)) continue;
      const half = (this.leaves[i].layers * this.paper.thick) / 2;
      for (let e = 0; e < 2; e++)
        for (let k = 0; k < NODES; k++) {
          const n = this.at(i, e, k);
          room[n] = Math.min(room[n], Math.max(0, z[n] - half));
          const on = z[n] < half;
          if (on) z[n] = half;
          vx[n] = (x[n] - ox[n]) / h;
          vz[n] = (z[n] - oz[n]) / h;
          // What lies on the table does not slide about.
          if (on) vx[n] *= 0.9;
        }
    }
    // Last, a pile gets its height back from the table up. This only moves the paper, it does not push it.
    const lift = (i: number, yields: [number, number]) => {
      this.yields = yields;
      for (let e = 0; e < 2; e++) if (!this.asleep(i) || !this.asleep(i + 1)) this.touch(i, i + 1, e);
    };
    for (let i = this.count - 2; i >= 0; i--) if (this.angle(i) < HALF) lift(i, [1, 0]);
    for (let i = 0; i + 1 < this.count; i++) if (this.angle(i + 1) >= HALF) lift(i, [0, 1]);
    this.yields = [1, 1];
    const speed = this.leaves.map((_, i) => {
      if (this.asleep(i)) return 0;
      let fast = 0;
      for (let n = this.at(i, 0, 0); n < this.at(i + 1, 0, 0); n++) {
        const [dx, dz] = [(x[n] - ox[n]) / h, (z[n] - oz[n]) / h];
        // What the pile has stopped has no speed left.
        if (Math.abs(dz) < Math.abs(vz[n])) vz[n] = dz;
        fast = Math.max(fast, Math.abs(dx), Math.abs(dz));
      }
      return fast;
    });
    // A leaf wakes when the one next to it really moves, and none sleeps while the folds are still letting go.
    for (let i = 0; i < this.count; i++) this.settle(i, this.loose < 1 ? 1 : Math.max(speed[i], ...[i - 1, i + 1].map((n) => (speed[n] ?? 0) / 8)), h);
  }

  /** Where the pages start: each on the pile it lies on, and on its way from one pile to the other while it turns. */
  private spine(h: number) {
    const { x, z, ox, oz } = this;
    const over = this.leaves.map((_, i) => (1 - Math.cos(Math.min(Math.PI, Math.max(0, this.angle(i))))) / 2);
    const high = this.leaves.map((l) => l.layers * this.paper.thick);
    let right = high.reduce((sum, t, i) => sum + t * (1 - over[i]), 0);
    let left = 0;
    for (let i = 0; i < this.count; i++) {
      right -= high[i] * (1 - over[i]);
      const to = high[i] / 2 + right * (1 - over[i]) + left * over[i];
      left += high[i] * over[i];
      for (let e = 0; e < 2; e++) {
        const n = this.at(i, e, 0);
        const by = to - oz[n];
        if (this.asleep(i)) {
          if (Math.abs(to - z[n]) > 2e-5) this.wake(i);
          continue;
        }
        x[n] = ox[n];
        z[n] = oz[n] + Math.sign(by) * Math.min(Math.abs(by), 0.4 * h);
      }
    }
  }

  /** The fingers, soft enough not to tear anything. */
  private pull(h: number) {
    const { leaf, at, side, x: tx, z: tz } = this.hold!;
    const k = Math.min(PARTS - 1, Math.floor(at / this.part));
    const f = at / this.part - k;
    const points = [0, 1].flatMap((e) => [0, 1].map((d) => ({ n: this.at(leaf, e, k + d), share: (e ? side : 1 - side) * (d ? f : 1 - f) })));
    const soft = 1 / 600 / (h * h);
    const total = points.reduce((s, p) => s + p.share ** 2 * this.w[p.n], soft);
    const [cx, cz] = [points.reduce((s, p) => s + p.share * this.x[p.n], -tx), points.reduce((s, p) => s + p.share * this.z[p.n], -tz)];
    // The hand pulls as hard as the folds need to give way, and not much more.
    const need = 2 + this.folds[leaf].reduce((s, n) => s + this.spring(this.joints[n]) * (GIVES.open + 0.1), 0) * (2.5 / at);
    const grip = Math.min(1, (need * h * h * total) / (Math.hypot(cx, cz) || 1));
    for (const p of points) {
      this.x[p.n] -= (cx * p.share * this.w[p.n] * grip) / total;
      this.z[p.n] -= (cz * p.share * this.w[p.n] * grip) / total;
    }
  }

  private slope = new Float64Array(PARTS);
  private pulls = new Float64Array(PARTS);

  /** Paper does not stretch: all the parts of one edge get their length back at once. */
  private length(from: number) {
    const { x, z, w, part, slope, pulls } = this;
    let [px, pz, above] = [0, 0, 0];
    // One equation for each part, tied to the ones beside it: solved from the spine out and back.
    for (let k = 0; k < PARTS; k++) {
      const n = from + k;
      const [dx, dz] = [x[n + 1] - x[n], z[n + 1] - z[n]];
      const l = Math.hypot(dx, dz) || 1;
      const [ux, uz] = [dx / l, dz / l];
      const beside = k ? -w[n] * (ux * px + uz * pz) : 0;
      const own = w[n] + w[n + 1] - (k ? beside * slope[k - 1] : 0);
      pulls[k] = (l - part - (k ? beside * above : 0)) / own;
      above = pulls[k];
      const next = k + 1 < PARTS ? Math.hypot(x[n + 2] - x[n + 1], z[n + 2] - z[n + 1]) || 1 : 1;
      slope[k] = k + 1 < PARTS ? (-w[n + 1] * (ux * (x[n + 2] - x[n + 1]) + uz * (z[n + 2] - z[n + 1]))) / next / own : 0;
      [px, pz] = [ux, uz];
    }
    for (let k = PARTS - 2; k >= 0; k--) pulls[k] -= slope[k] * pulls[k + 1];
    let [lx, lz] = [0, 0];
    for (let k = 0; k <= PARTS; k++) {
      const n = from + k;
      let [ux, uz] = [0, 0];
      if (k < PARTS) {
        const [dx, dz] = [x[n + 1] - x[n], z[n + 1] - z[n]];
        const l = Math.hypot(dx, dz) || 1;
        [ux, uz] = [(dx / l) * pulls[k], (dz / l) * pulls[k]];
      }
      x[n] += w[n] * (ux - lx);
      z[n] += w[n] * (uz - lz);
      [lx, lz] = [ux, uz];
    }
  }

  /** How the stiffness of each leaf and its folds answers to its weight, worked out once: the inverse of M + h²K + hC. */
  private answers: Float64Array[] = [];

  private answer(i: number, h: number, rub: number): Float64Array {
    const m = Array.from({ length: NODES }, (_, r) => Float64Array.from({ length: 2 * NODES }, (_, c) => (c === r ? this.mass[this.at(i, 0, r)] ** -1 : c === r + NODES ? 1 : 0)));
    const add = (row: [number, number][], stiff: number) => row.forEach(([a, x]) => row.forEach(([b, y]) => (m[a][b] += stiff * x * y)));
    for (let k = 0; k < PARTS - 1; k++) add([[k, 1], [k + 1, -2], [k + 2, 1]], (h * (h + RUB.page) * this.bend[i]) / this.part ** 3);
    for (const j of this.joints) if (j.a === i || j.b === i) add([[0, -1], [1, 1]], (h * (h + rub) * this.spring(j)) / this.part ** 2);
    for (let c = 0; c < NODES; c++) {
      const d = m[c][c];
      for (let q = 0; q < 2 * NODES; q++) m[c][q] /= d;
      for (let r = 0; r < NODES; r++) {
        const f = r === c ? 0 : m[r][c];
        if (f) for (let q = 0; q < 2 * NODES; q++) m[r][q] -= f * m[c][q];
      }
    }
    return Float64Array.from({ length: NODES * NODES }, (_, n) => m[Math.floor(n / NODES)][NODES + (n % NODES)]);
  }

  /** How hard a fold pushes, in N·m for each radian and metre. Thick card breaks where it is folded and pushes no harder. */
  private spring = (j: Joint) => ((STUFF[this.paper.sort].stiff * Math.min(this.real, CARD) ** 3) / 12 / FOLD_LENGTH) * (j.a === j.b ? 0 : 1);

  /** Lets the stiffness of the paper and of its folds act on every leaf that moves. */
  private flex(h: number) {
    const { x, z, ox, oz } = this;
    const turns = this.joints.map((j, n) => {
      const ways = [0, 1].map((e) => [j.a, j.b].map((l) => Math.atan2(z[this.at(l, e, 1)] - z[this.at(l, e, 0)], x[this.at(l, e, 1)] - x[this.at(l, e, 0)])));
      const open = (turnTo(ways[0][0] - ways[0][1], HALF) + turnTo(ways[1][0] - ways[1][1], HALF)) / 2;
      // Opened far, a fold remembers it: the book does not shut as well as before.
      if (this.loose === 1 && this.free < 1) this.rest[n] = Math.min(open + GIVES.shut, Math.max(open - GIVES.open, this.rest[n]));
      return ways;
    });
    // Fingers overcome the rubbing in the folds. It shows when they let go.
    const rub = this.hold ? 0 : RUB.fold;
    const [bx, bz] = [new Float64Array(NODES), new Float64Array(NODES)];
    for (let i = 0; i < this.count; i++) {
      if (this.asleep(i)) continue;
      const inverse = (this.answers[2 * i + (rub ? 1 : 0)] ??= this.answer(i, h, rub));
      for (let e = 0; e < 2; e++) {
        const from = this.at(i, e, 0);
        for (let k = 0; k < NODES; k++) {
          const m = 1 / this.mass[from + k];
          bx[k] = x[from + k] * m;
          bz[k] = z[from + k] * m;
        }
        const drag = (h * RUB.page * this.bend[i]) / this.part ** 3;
        for (let k = 0; k < PARTS - 1; k++) {
          const n = from + k;
          const [cx, cz] = [ox[n] - 2 * ox[n + 1] + ox[n + 2], oz[n] - 2 * oz[n + 1] + oz[n + 2]];
          [1, -2, 1].forEach((f, d) => {
            bx[k + d] += drag * f * cx;
            bz[k + d] += drag * f * cz;
          });
        }
        for (const n of this.folds[i]) {
          const j = this.joints[n];
          // Where the other side of the fold would like this page to point.
          const [a, b] = turns[n][e];
          const rest = this.rest[n] * this.loose;
          const own = j.a === i ? a : b;
          // The finger that keeps a page down takes the push of its folds.
          const to = own + turnTo((j.a === i ? b + rest : a - rest) - own, 0) * (i === this.held ? 1 : 1 - this.press);
          const push = (h * h * this.spring(j)) / this.part;
          const slow = (h * rub * this.spring(j)) / this.part ** 2;
          const [fx, fz] = [push * Math.cos(to) + slow * (ox[from + 1] - ox[from]), push * Math.sin(to) + slow * (oz[from + 1] - oz[from])];
          bx[0] -= fx;
          bz[0] -= fz;
          bx[1] += fx;
          bz[1] += fz;
        }
        for (let r = 0; r < NODES; r++) {
          let [sx, sz] = [0, 0];
          for (let c = 0; c < NODES; c++) {
            const v = inverse[r * NODES + c];
            sx += v * bx[c];
            sz += v * bz[c];
          }
          x[from + r] = sx;
          z[from + r] = sz;
        }
      }
    }
  }

  /** The two edges of a leaf follow each other: paper hardly twists without stretching. */
  private tie(h: number) {
    const { x, z, w } = this;
    for (let i = 0; i < this.count; i++) {
      if (this.asleep(i)) continue;
      const soft = (this.high ** 2 / (this.bend[i] * 900 * this.part)) * this.long ** 2 / (h * h);
      for (let k = 0; k < NODES; k++) {
        const [a, b] = [this.at(i, 0, k), this.at(i, 1, k)];
        const s = 1 / (w[a] + w[b] + (k === 0 ? 0 : soft));
        const [dx, dz] = [(x[b] - x[a]) * s, (z[b] - z[a]) * s];
        x[a] += dx * w[a];
        z[a] += dz * w[a];
        x[b] -= dx * w[b];
        z[b] -= dz * w[b];
      }
    }
  }

  /** How easily the leaf above and the one below are moved when they touch. */
  private yields: [number, number] = [1, 1];

  /** Two leaves next to each other cannot pass through each other. */
  private touch(over: number, under: number, e: number) {
    const gap = ((this.leaves[over].layers + this.leaves[under].layers) * this.paper.thick) / 2;
    for (let k = 1; k < NODES; k++) {
      this.keep(this.at(over, e, k), k, this.at(under, e, 0), gap, 1);
      this.keep(this.at(under, e, k), k, this.at(over, e, 0), gap, -1);
    }
  }

  /** Keeps a point on its side of a leaf that starts at `line`. */
  private keep(p: number, k: number, line: number, gap: number, side: 1 | -1) {
    const { x, z, w, room } = this;
    let best = Infinity;
    let on = -1;
    let part = 0;
    for (let s = Math.max(0, k - 3); s <= Math.min(PARTS - 1, k + 2); s++) {
      const a = line + s;
      const [dx, dz, px, pz] = [x[a + 1] - x[a], z[a + 1] - z[a], x[p] - x[a], z[p] - z[a]];
      const ll = dx * dx + dz * dz;
      const f = (px * dx + pz * dz) / ll;
      if (f < (s === 0 ? 0 : -0.02) || f > (s === PARTS - 1 ? 1.4 : 1.02)) continue;
      const d = ((pz * dx - px * dz) / Math.sqrt(ll)) * side;
      if (Math.abs(d) < Math.abs(best)) [best, on, part] = [d, a, f];
    }
    if (on < 0) return;
    room[p] = Math.min(room[p], Math.max(0, best - gap));
    if (best >= gap || best < -0.012) return;
    const [dx, dz] = [x[on + 1] - x[on], z[on + 1] - z[on]];
    const l = Math.hypot(dx, dz);
    const [nx, nz] = [(-dz / l) * side, (dx / l) * side];
    const f = Math.min(1, Math.max(0, part));
    const [mine, its] = side === 1 ? this.yields : [this.yields[1], this.yields[0]];
    const [wp, wa, wb] = [w[p] * mine, w[on] * its, w[on + 1] * its];
    if (wp + wa + wb === 0) return;
    const c = (gap - best) / (wp + wa * (1 - f) ** 2 + wb * f ** 2);
    x[p] += c * wp * nx;
    z[p] += c * wp * nz;
    x[on] -= c * wa * (1 - f) * nx;
    z[on] -= c * wa * (1 - f) * nz;
    x[on + 1] -= c * wb * f * nx;
    z[on + 1] -= c * wb * f * nz;
  }

  /** The middle of a leaf at some way from the spine and up the page, and the way it runs there. */
  place(leaf: number, at: number, side: number): { x: number; z: number; tx: number; tz: number } {
    const s = Math.min(PARTS, Math.max(0, at / this.part));
    const k = Math.min(PARTS - 1, Math.floor(s));
    const f = s - k;
    let [px, pz, tx, tz] = [0, 0, 0, 0];
    for (let e = 0; e < 2; e++) {
      const share = e ? side : 1 - side;
      const at0 = this.at(leaf, e, 0);
      const way = (list: Float64Array, i: number) => (list[at0 + Math.min(PARTS, i + 1)] - list[at0 + Math.max(0, i - 1)]) / (i === 0 || i === PARTS ? 1 : 2);
      const curve = (list: Float64Array): [number, number] => {
        const [a, b, da, db] = [list[at0 + k], list[at0 + k + 1], way(list, k), way(list, k + 1)];
        const [c2, c3] = [3 * (b - a) - 2 * da - db, 2 * (a - b) + da + db];
        return [a + f * (da + f * (c2 + f * c3)), da + f * (2 * c2 + 3 * f * c3)];
      };
      const [cx, cz] = [curve(this.x), curve(this.z)];
      px += share * cx[0];
      pz += share * cz[0];
      tx += share * cx[1];
      tz += share * cz[1];
    }
    const l = Math.hypot(tx, tz) || 1;
    [tx, tz] = [tx / l, tz / l];
    // Past either end the paper runs straight on.
    const past = Math.min(0, at) + Math.max(0, at - this.long);
    return { x: px + past * tx, z: pz + past * tz, tx, tz };
  }

  /** How far the paper is stretched at worst, and how far pages are inside each other, for checking. */
  faults(): { stretch: number; overlap: number } {
    let [stretch, overlap] = [0, 0];
    for (let i = 0; i < this.count; i++)
      for (let e = 0; e < 2; e++) {
        let l = 0;
        for (let k = 0; k < PARTS; k++) {
          const a = this.at(i, e, k);
          l += Math.hypot(this.x[a + 1] - this.x[a], this.z[a + 1] - this.z[a]);
          if (i + 1 < this.count) {
            const b = this.at(i + 1, e, k);
            const [dx, dz, px, pz] = [this.x[b + 1] - this.x[b], this.z[b + 1] - this.z[b], this.x[a] - this.x[b], this.z[a] - this.z[b]];
            const ll = Math.hypot(dx, dz);
            const f = (px * dx + pz * dz) / ll / ll;
            if (f >= 0 && f <= 1) overlap = Math.max(overlap, ((this.leaves[i].layers + this.leaves[i + 1].layers) * this.paper.thick) / 2 - (pz * dx - px * dz) / ll);
          }
        }
        stretch = Math.max(stretch, Math.abs(l / this.long - 1));
      }
    return { stretch, overlap };
  }
}
