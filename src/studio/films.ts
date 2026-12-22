import { dice, n, smooth, type PathArt, type Point } from './pens';
import type { Film, FilmKind, Size } from './types';

/**
 * Little films to flick through, drawn by rule rather than stored as pictures: every frame is worked out from its
 * moment, `t` from 0 to 1, and the film's `seed`, so two books never grow the same tree. Films are drawn in a circle
 * of radius 1 around 0, 0 with y going down, and in one ink, so that the photo under them stays in sight.
 */
type Shape = { d: string; fill: boolean; width: number };

const TAU = Math.PI * 2;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
const between = (a: number, b: number, k: number) => a + (b - a) * k;

/** Collects shapes in the film's own units and writes them in mm. */
class Sheet {
  readonly shapes: Shape[] = [];
  private solids = '';
  constructor(private at: { x: number; y: number; r: number }) {}
  p = ([x, y]: Point): Point => [this.at.x + x * this.at.r, this.at.y + y * this.at.r];
  line(points: Point[], width: number, bent = true) {
    const q = points.map(this.p);
    this.shapes.push({ d: bent ? smooth(q) : `M${q.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}`, fill: false, width: width * this.at.r });
  }
  area(points: Point[], bent = false) {
    const q = points.map(this.p);
    if (!bent) this.solids += `M${q.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}z`;
    else {
      const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const from = mid(q[q.length - 1], q[0]);
      this.solids += `M${n(from[0])} ${n(from[1])}${q.map((a, i) => { const m = mid(a, q[(i + 1) % q.length]); return `Q${n(a[0])} ${n(a[1])} ${n(m[0])} ${n(m[1])}`; }).join('')}z`;
    }
  }
  dot(x: number, y: number, r: number) {
    const [a, b] = this.p([x, y]);
    const q = r * this.at.r;
    if (q > 0.004) this.solids += `M${n(a - q)} ${n(b)}a${n(q)} ${n(q)} 0 1 0 ${n(2 * q)} 0a${n(q)} ${n(q)} 0 1 0 ${n(-2 * q)} 0z`;
  }
  ring(x: number, y: number, r: number, width: number) {
    const [a, b] = this.p([x, y]);
    const q = r * this.at.r;
    this.shapes.push({ d: `M${n(a - q)} ${n(b)}a${n(q)} ${n(q)} 0 1 0 ${n(2 * q)} 0a${n(q)} ${n(q)} 0 1 0 ${n(-2 * q)} 0z`, fill: false, width: width * this.at.r });
  }
  done(): Shape[] {
    // All the dots and leaves of a frame are one shape: quick to draw, and even where they touch.
    return this.solids ? [...this.shapes, { d: this.solids, fill: true, width: 0 }] : this.shapes;
  }
}

type Draw = (s: Sheet, t: number, roll: () => number, lightInk: boolean) => void;

/** A year of a tree: it grows, comes into leaf, and lets its leaves go in the wind. */
const tree: Draw = (s, t, roll) => {
  const grown = ease((t + 0.12) / 0.58);
  const leaf = ease((t - 0.3) / 0.25);
  const fall = clamp((t - 0.68) / 0.32);
  const ends: { at: Point; angle: number; when: number; drift: number; turn: number }[] = [];
  const wind = (y: number) => Math.sin(t * 9 + y * 2) * 0.02 * (0.95 - y) + fall * 0.05 * (0.95 - y);
  const branch = (from: Point, angle: number, long: number, width: number, depth: number) => {
    const bend = (roll() - 0.5) * 0.7;
    // Every branch waits for the one that carries it.
    const own = clamp(grown * 7.5 - depth);
    const pts: Point[] = [];
    for (let i = 0; i <= 5; i++) {
      const k = (i / 5) * own;
      const a = angle + bend * k;
      pts.push([from[0] + Math.sin(a) * long * k, from[1] - Math.cos(a) * long * k]);
    }
    if (own > 0.02) s.line(pts.map(([x, y]) => [x + wind(y), y]), width * (0.35 + 0.65 * grown));
    const tip = pts[5];
    const more = depth < 2 ? 3 : 2;
    if (depth >= 3) for (let i = 0; i < 3; i++) ends.push({ at: [between(pts[2][0], tip[0], roll() * 1.3), between(pts[2][1], tip[1], roll() * 1.3)], angle: roll() * TAU, when: roll(), drift: roll(), turn: roll() });
    if (depth < 6) for (let i = 0; i < more; i++) branch(tip, angle + bend + (i - (more - 1) / 2) * between(0.5, 1, roll()) + (roll() - 0.5) * 0.25, long * between(0.66, 0.84, roll()), Math.max(0.007, width * 0.62), depth + 1);
  };
  branch([0, 0.95], (roll() - 0.5) * 0.15, 0.44, 0.075, 0);
  s.line([[-0.75, 0.96], [-0.3, 0.94], [0.2, 0.965], [0.8, 0.95]], 0.012);
  for (let i = 0; i < 9; i++) {
    const x = (roll() - 0.5) * 1.4;
    s.line([[x, 0.96], [x + wind(0.3) + (roll() - 0.5) * 0.04, 0.96 - 0.09 * grown * roll()]], 0.008);
  }
  for (const e of ends) {
    if (e.when > leaf * 1.02) continue;
    // Loose leaves sail off to the right and settle on the ground.
    const gone = clamp((fall * 1.6 - e.when * 0.75) / 0.6);
    const x = e.at[0] + wind(e.at[1]) + gone * (0.1 + e.drift * Math.min(0.6, 0.85 - e.at[0])) + Math.sin(gone * 7 + e.turn * 6) * 0.05 * gone;
    const y = between(e.at[1], 0.93 - e.turn * 0.03, gone * gone);
    const a = e.angle + gone * 6 * (e.turn - 0.5);
    const big = 0.034 * (0.5 + 0.5 * e.drift) * leaf + 0.008;
    const q = (u: number, v: number): Point => [x + Math.cos(a) * u * big - Math.sin(a) * v * big, y + Math.sin(a) * u * big + Math.cos(a) * v * big];
    s.area([q(-1, 0), q(-0.2, -0.55), q(1.1, 0), q(-0.2, 0.55)]);
  }
};

/** The moon in dots, as an engraver would: it fills and wanes over its craters. */
const moon: Draw = (s, t, roll, lightInk) => {
  const craters = Array.from({ length: 16 }, (_, i) => {
    const [a, d] = [roll() * TAU, Math.sqrt(roll()) * 0.8];
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: i < 4 ? 0.13 + roll() * 0.14 : 0.04 + roll() * 0.07 };
  });
  const seas = Array.from({ length: 5 }, () => ({ x: (roll() - 0.6) * 1, y: (roll() - 0.6) * 1, r: 0.2 + roll() * 0.2 }));
  const phase = between(0.78, -0.78, t) * Math.PI;
  const sun = [Math.sin(phase), 0.12, Math.cos(phase)];
  const dots = 1500;
  for (let i = 0; i < dots; i++) {
    const r = Math.sqrt((i + 0.5) / dots) * 0.96;
    const a = i * 2.399963;
    const [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
    let [nx, ny, nz] = [x, y, Math.sqrt(Math.max(0, 1 - r * r))];
    let shade = 1;
    for (const c of craters) {
      const d = Math.hypot(x - c.x, y - c.y) / c.r;
      if (d > 1.25) continue;
      // The bowl leans in, its rim leans out.
      const lean = d < 0.95 ? -1.1 * d : 1.3 * (1.25 - d) * 3;
      nx += ((x - c.x) / c.r / (d || 1)) * lean * 0.6;
      ny += ((y - c.y) / c.r / (d || 1)) * lean * 0.6;
    }
    for (const c of seas) if (Math.hypot(x - c.x, y - c.y) < c.r) shade = 0.6;
    const long = Math.hypot(nx, ny, nz);
    nz /= long;
    const lit = clamp(((nx / long) * sun[0] + (ny / long) * sun[1] + nz * sun[2]) * 1.25) * shade;
    // With light ink the dots are the light, with dark ink the shadow.
    s.dot(x, y, 0.0225 * Math.sqrt(lightInk ? lit : 1 - lit * 0.97));
  }
  s.ring(0, 0, 0.985, 0.01);
};

/** A camera's iris opens on an eye, whose pupil closes in the light. */
const shutter: Draw = (s, t, roll, lightInk) => {
  const blades = 6 + Math.floor(roll() * 6);
  const [seed, way] = [roll() * 90, roll() < 0.5 ? -1 : 1];
  const fibres = 70 + Math.floor(roll() * 50);
  const open = between(0.05, 0.66, ease(t));
  const turn = t * 1.1 * way + seed;
  s.ring(0, 0, 0.98, 0.02);
  s.ring(0, 0, 0.84, 0.012);
  s.ring(0, 0, 0.72, 0.026);
  // The aperture ring, with a longer mark at every full stop, turns as it opens.
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU + turn * 0.6;
    const long = i % 6 ? 0.045 : 0.09;
    s.line([[Math.cos(a) * 0.96, Math.sin(a) * 0.96], [Math.cos(a) * (0.96 - long), Math.sin(a) * (0.96 - long)]], i % 6 ? 0.008 : 0.018, false);
  }
  const corner = (k: number): Point => [Math.cos((k / blades) * TAU + turn) * open, Math.sin((k / blades) * TAU + turn) * open];
  for (let k = 0; k < blades; k++) {
    const [a, b] = [corner(k), corner(k + 1)];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ux, uy] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
    // Each edge runs on under the next blade, out to the ring.
    const along = -(a[0] * ux + a[1] * uy) + Math.sqrt(Math.max(0, (a[0] * ux + a[1] * uy) ** 2 + 0.7 ** 2 - open ** 2));
    const end: Point = [a[0] + ux * along, a[1] + uy * along];
    s.line([a, [a[0] + ux * along * 0.55 - uy * 0.02, a[1] + uy * along * 0.55 + ux * 0.02], end], 0.016);
    for (let h = 1; h < 5; h++) {
      // A few strokes for the shine of the steel.
      const g = along * (0.45 + h * 0.1);
      const m: Point = [a[0] + ux * g, a[1] + uy * g];
      const out = Math.hypot(...m);
      if (out < 0.66) s.line([m, [m[0] * (1 + 0.05 / out) + ux * 0.02, m[1] * (1 + 0.05 / out) + uy * 0.02]], 0.007, false);
    }
  }
  const window = open * Math.cos(Math.PI / blades) * 0.96;
  const pupil = Math.min(window * 0.9, between(0.3, 0.12, ease(t * 1.1 - 0.1)));
  if (window > 0.12) {
    if (lightInk) {
      // Light ink leaves the pupil dark, with a window shining in it.
      s.ring(0, 0, pupil, 0.012);
      s.dot(-pupil * 0.36, -pupil * 0.38, pupil * 0.24);
    } else s.dot(0, 0, pupil * 0.98);
    for (let i = 0; i < fibres; i++) {
      const a = (i / fibres) * TAU;
      const rough = (Math.sin((i + seed) * 12.9898) * 43758.5453) % 1;
      const from = pupil * 1.08;
      const to = Math.min(window, 0.4 + 0.05 * rough);
      if (to > from) s.line([[Math.cos(a) * from, Math.sin(a) * from], [Math.cos(a + 0.05 * rough) * ((from + to) / 2), Math.sin(a + 0.05 * rough) * ((from + to) / 2)], [Math.cos(a) * to, Math.sin(a) * to]], 0.008 + 0.006 * Math.abs(rough));
    }
    if (window > 0.42) s.ring(0, 0, 0.42, 0.018);
  }
};

/** A jellyfish swims up: the bell closes, the arms and threads follow late. */
const jelly: Draw = (s, t, roll) => {
  const beat = t * TAU * 1.5;
  const squeeze = 0.5 + 0.5 * Math.sin(beat);
  const wide = between(0.52, 0.36, squeeze);
  const tall = between(0.36, 0.5, squeeze);
  const y0 = between(0.12, -0.42, t) - 0.05 * Math.sin(beat - 0.6);
  const sway = Math.sin(t * 5) * 0.08;
  const dome = (k: number, w = 1): Point => [sway + Math.cos(k) * wide * w * (1 + 0.1 * Math.sin(k) ** 6), y0 - Math.sin(k) * tall];
  s.line(Array.from({ length: 33 }, (_, i) => dome((i / 32) * Math.PI)), 0.024);
  // The scalloped hem, turned in as it closes.
  const hem = Array.from({ length: 49 }, (_, i): Point => {
    const x = between(-1, 1, i / 48);
    return [sway + x * wide, y0 + 0.05 * Math.sqrt(Math.max(0, 1 - x * x)) + Math.abs(Math.sin((i / 48) * Math.PI * 8)) * 0.045 * (1 - 0.3 * squeeze)];
  });
  s.line(hem, 0.016);
  for (let i = 1; i < 12; i++) {
    const w = Math.cos((i / 12) * Math.PI);
    s.line(Array.from({ length: 9 }, (_, j) => dome(Math.PI / 2 - (j / 8) * (Math.PI / 2) * 0.97, w)), 0.007);
  }
  for (const [x, y] of [[-0.13, -0.42], [0.13, -0.42], [-0.07, -0.62], [0.07, -0.62]]) {
    s.line(Array.from({ length: 15 }, (_, i): Point => { const a = -2.4 + (i / 14) * 4.8 + (x < 0 ? Math.PI : 0); return [sway + x * wide * 2 + Math.cos(a) * 0.055, y0 + y * tall * 1.1 + Math.sin(a) * 0.05]; }), 0.014);
  }
  const strand = (x: number, long: number, late: number, reach: number, from = 0): Point[] =>
    Array.from({ length: 22 }, (_, i) => {
      const k = i / 21;
      return [sway * (1 - k) + x * wide * (1 - 0.35 * k * (1 - squeeze)) + Math.sin(beat - k * 5 - late) * reach * k, y0 + from + k * long * (1 + 0.12 * Math.sin(beat - 1))];
    });
  for (let i = 0; i < 17; i++) s.line(strand(between(-0.96, 0.96, i / 16), 0.75 + roll() * 0.5, roll() * 1.4, 0.07 + roll() * 0.05, 0.05), 0.007);
  for (let i = 0; i < 4; i++) {
    // Frilled arms: two edges that never quite match.
    const mid = strand(between(-0.32, 0.32, i / 3), 0.55 + roll() * 0.2, i * 0.5, 0.09);
    const seed = roll() * 9;
    for (const side of [-1, 1]) s.line(mid.flatMap(([x, y], j): Point[] => [[x + side * (0.028 + 0.022 * Math.sin(j * 2.1 + seed + side)) * (1 - j / 24), y]]), 0.011);
  }
  for (let i = 0; i < 26; i++) {
    const [x, y] = [(roll() - 0.5) * 1.8, ((roll() * 2 + t * (0.3 + roll() * 0.5)) % 2) - 1];
    if (Math.hypot(x, y) < 0.98) s.dot(x, y, 0.006 + roll() * 0.007);
  }
};

const WINGS: Point[] = [[0, -0.2], [0.07, -0.12], [0.2, -0.3], [0.46, -0.5], [0.78, -0.56], [0.98, -0.42], [0.84, -0.3], [0.62, -0.2], [0.44, -0.08], [0.24, 0.02], [0.1, 0.14], [0.2, 0.5], [0.1, 0.44], [0, 0.56]];
const inside = (x: number, y: number, shape: Point[]) => shape.reduce((odd, [ax, ay], i) => { const [bx, by] = shape[(i + 1) % shape.length]; return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd; }, false);

/** Starlings pour across the sky, wind into a whirl, and settle into one great bird. */
const flock: Draw = (s, t, roll) => {
  const shape: Point[] = [...WINGS, ...[...WINGS].reverse().map(([x, y]): Point => [-x, y])];
  for (let i = 0; i < 340; i++) {
    let end: Point = [0, 0];
    for (let k = 0; k < 60; k++) {
      end = [(roll() - 0.5) * 2, (roll() - 0.5) * 1.3];
      if (inside(...end, shape)) break;
    }
    const [a, d, late, flap] = [roll() * TAU, Math.sqrt(roll()), roll() * 0.22, roll() * TAU];
    const at = (now: number): Point => {
      const k = clamp((now - late) / 0.78);
      const swirl = Math.sin(k * Math.PI);
      const spin = a + k * 5 * (1.3 - d * 0.6);
      // A long cloud from the left, a turning ring, then the place in the wing.
      const cloud: Point = [-0.62 + Math.cos(a) * d * 0.36 + k * 1.2, 0.25 + Math.sin(a) * d * 0.17 + Math.sin(Math.cos(a) * d * 4) * 0.16 - k * 0.5];
      const ring: Point = [Math.cos(spin) * (0.25 + d * 0.55), Math.sin(spin) * (0.16 + d * 0.34)];
      const [x, y] = [between(cloud[0], ring[0], ease(k * 2)), between(cloud[1], ring[1], ease(k * 2))];
      const home = ease((k - 0.5) * 2);
      return [between(x, end[0], home), between(y, end[1], home) + swirl * 0.02];
    };
    const [p, q] = [at(t), at(t + 0.03)];
    const way = Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.002 ? Math.atan2(q[1] - p[1], q[0] - p[0]) : -Math.PI / 2;
    const big = 0.021 + 0.01 * d;
    const lift = 0.45 + 0.5 * Math.sin(flap + t * 40);
    const w = (u: number, v: number): Point => [p[0] + (Math.cos(way) * u - Math.sin(way) * v) * big, p[1] + (Math.sin(way) * u + Math.cos(way) * v) * big];
    s.area([w(0.9, 0), w(0, 0.25), w(-0.5, 1.25 * lift + 0.2), w(-0.3, 0.15), w(-0.9, 0), w(-0.3, -0.15), w(-0.5, -1.25 * lift - 0.2), w(0, -0.25)]);
  }
};

/** A drop of ink falls into still water and blooms: a ring rolls round itself, and heavier threads fall from it. */
const ink: Draw = (s, t, roll) => {
  const go = 0.1 + 0.9 * t;
  const head = -0.8 + 0.95 * Math.sqrt(go);
  const wide = 0.2 + 0.52 * go ** 0.8;
  s.line(Array.from({ length: 61 }, (_, i): Point => { const x = between(-0.95, 0.95, i / 60); return [x, -0.88 + 0.05 * (1 - 0.6 * go) * Math.exp(-Math.abs(x) * 2.5) * Math.cos(Math.abs(x) * 26 - t * 14)]; }), 0.009);
  for (let i = 0; i < 54; i++) {
    const a = (i / 54) * TAU + roll() * 0.08;
    const [side, depth, rough] = [Math.cos(a), Math.sin(a), roll()];
    const curl = 2.2 + 7.5 * go * (0.85 + 0.3 * rough);
    const core = { x: side * wide * 0.64, y: head + depth * 0.1 * wide };
    const pts: Point[] = [];
    if (i % 5 === 0) for (let k = 0; k < 14; k++) pts.push([side * between(0.09, 0.025, Math.sqrt(k / 13)) + Math.sin((k / 13) * 6 * go + a) * 0.03 * go * (k / 13), between(-0.86, core.y - wide * 0.3, k / 13)]);
    // From the top of the cap, over the outside, and in and in around the core of the ring.
    for (let k = 0; k <= 40; k++) {
      const turn = (k / 40) * curl;
      const r = wide * 0.36 * Math.exp(-turn * 0.2);
      const out = side * (1 + 0.08 * Math.sin(5 * a + rough));
      pts.push([core.x + out * Math.sin(turn - 1.9) * r, core.y - Math.cos(turn - 1.9) * r * 0.95]);
    }
    s.line(pts, 0.005 + 0.005 * (0.5 + 0.5 * depth));
    if (go > 0.4 && i % 6 === 2) {
      const deep = (go - 0.4) * (0.45 + rough * 0.75);
      const x = side * wide * 0.8;
      const y = core.y + wide * 0.3;
      const small = Math.min(0.075, deep * 0.3);
      s.line([[x, y], [x + 0.02 * Math.sin(a * 5), y + deep * 0.5], [x, y + deep]], 0.007);
      for (const way of [-1, 1]) for (const size of [1, 0.6]) s.line(Array.from({ length: 16 }, (_, k): Point => { const c = (k / 15) * 7; const r = small * size * Math.exp(-c * 0.22); return [x + way * (small * size - Math.cos(c) * r), y + deep - Math.sin(c) * r]; }), 0.006);
    }
  }
};

/** A butterfly comes out of the corner in loops, with patterned wings that beat. */
const butterfly: Draw = (s, t, roll) => {
  const at: Point = [between(-0.55, 0.4, t) + 0.16 * Math.sin(t * 9), between(0.5, -0.3, t) + 0.16 * Math.cos(t * 11) - 0.1];
  const lean = 0.5 + 0.35 * Math.sin(t * 8);
  const beat = between(0.16, 1, 0.5 + 0.5 * Math.cos(t * TAU * 2.5));
  const spots = Array.from({ length: 7 }, () => 0.7 + roll() * 0.6);
  const big = 0.62;
  const place = (side: number) => ([x, y]: Point): Point => {
    // The far wing looks narrower, so it seems to turn in the air.
    const u = side * x * beat * (side > 0 ? 1 : 0.86);
    const v = y - x * (1 - beat) * 0.25;
    return [at[0] + (Math.cos(lean) * u - Math.sin(lean) * v) * big, at[1] + (Math.sin(lean) * u + Math.cos(lean) * v) * big];
  };
  const fore: Point[] = [[0.03, -0.06], [0.2, -0.36], [0.5, -0.66], [0.82, -0.72], [0.9, -0.56], [0.8, -0.3], [0.66, -0.1], [0.4, 0.02], [0.03, 0.03]];
  const hind: Point[] = [[0.03, 0.03], [0.36, 0.04], [0.62, 0.14], [0.68, 0.36], [0.54, 0.56], [0.42, 0.6], [0.36, 0.82], [0.29, 0.62], [0.16, 0.46], [0.03, 0.16]];
  const inward = (w: Point[], k: number, to: Point): Point[] => w.map(([x, y]) => [between(to[0], x, k), between(to[1], y, k)]);
  for (const side of [-1, 1]) {
    const put = place(side);
    for (const [wing, to] of [[fore, [0.12, -0.08]], [hind, [0.12, 0.12]]] as [Point[], Point][]) {
      s.line([...wing, wing[0]].map(put), 0.022);
      s.line([...inward(wing, 0.86, to), inward(wing, 0.86, to)[0]].map(put), 0.007);
      for (let i = 2; i < wing.length - 1; i++) s.line(([to, [between(to[0], wing[i][0], 0.5) + 0.02, between(to[1], wing[i][1], 0.5)], inward([wing[i]], 0.86, to)[0]] as Point[]).map(put), 0.008);
      inward(wing, 0.93, to).slice(2, -1).forEach((q, i) => s.dot(...put(q), 0.011 * spots[i % 7]));
      const eye = put(inward([wing[4]], 0.58, to)[0]);
      s.ring(...eye, 0.034 * Math.sqrt(beat), 0.01);
      s.dot(...eye, 0.017 * Math.sqrt(beat));
    }
  }
  const body = place(1);
  s.area(([[-0.02, -0.14], [0.02, -0.14], [0.035, 0], [0.02, 0.3], [0, 0.4], [-0.02, 0.3], [-0.035, 0]] as Point[]).map(([x, y]) => body([x / beat, y - (Math.abs(x / beat) * (beat - 1)) * 0.25])), true);
  for (const side of [-1, 1]) s.line(([[0, -0.14], [0.06, -0.3], [0.17, -0.4]] as Point[]).map((q) => place(side)([q[0] / Math.max(0.5, beat), q[1]])), 0.008);
};

const FILMS: Record<FilmKind, Draw> = { tree, moon, shutter, jelly, flock, ink, butterfly };

/** Every film, in the order it is offered. */
export const FILM_NAMES: [FilmKind, string][] = [
  ['tree', 'A year of a tree'],
  ['moon', 'The moon, in dots'],
  ['shutter', 'A lens opens on an eye'],
  ['jelly', 'A jellyfish swims up'],
  ['flock', 'A flock becomes a bird'],
  ['ink', 'Ink drops into water'],
  ['butterfly', 'A butterfly gets away'],
];

/** The inner pages that carry a film, in the order they are flicked: right pages from the front, left pages from the back. */
export function filmPages(side: 'odd' | 'even', count: number): number[] {
  const right = Array.from({ length: count - 2 }, (_, i) => i + 2).filter((p) => (p % 2 === 1) === (side === 'odd'));
  return side === 'odd' ? right : right.reverse();
}

/** Where a film is on a page, in mm. Measured from the outer edge, the one that the thumb flicks. */
export function filmPlace(f: Pick<Film, 'x' | 'y' | 'size'>, pageNo: number, page: Size): { x: number; y: number; r: number } {
  const r = (f.size / 200) * Math.min(page.w, page.h);
  // The spine is on the left of odd pages.
  return { x: pageNo % 2 ? page.w * (1 - f.x) : page.w * f.x, y: f.y * page.h, r };
}

const isLight = (hex: string) => [1, 3, 5].reduce((sum, i, k) => sum + parseInt(hex.slice(i, i + 2), 16) * [0.3, 0.59, 0.11][k], 0) > 140;

/** One frame. Without an ink it looks pressed into the page, light with a soft shadow. */
export function filmArt(f: Pick<Film, 'kind' | 'opacity' | 'seed'>, t: number, at: { x: number; y: number; r: number }, inkColour: string | null): PathArt[] {
  const draw = (dx: number, colour: string): PathArt[] => {
    const s = new Sheet({ ...at, x: at.x + dx, y: at.y + dx });
    FILMS[f.kind](s, t, dice(f.seed), isLight(inkColour ?? '#ffffff'));
    return s.done().map(({ d, fill, width }) => ({ d, fill: fill ? colour : null, stroke: fill ? null : colour, widthMm: width, cap: 'round' }));
  };
  const group = (over: PathArt[], opacity: number): PathArt => ({ d: '', fill: null, stroke: null, widthMm: 0, cap: 'round', opacity, over });
  if (inkColour) return [group(draw(0, inkColour), f.opacity)];
  return [group([group(draw(at.r * 0.012, '#000000'), 0.6), ...draw(0, '#ffffff')], f.opacity)];
}
