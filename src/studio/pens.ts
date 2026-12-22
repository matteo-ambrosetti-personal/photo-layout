import type { Mark, Pen, Size } from './types';

/** A line or a shape in mm on the page. */
export interface PathArt {
  d: string;
  fill: string | null;
  stroke: string | null;
  widthMm: number;
  cap: 'butt' | 'round';
  dash?: number[];
  /** How it meets what is underneath: `multiply` stains it as ink does, `difference` in white turns it into its negative. */
  blend?: 'multiply' | 'difference';
  opacity?: number;
  /** Drawn on top of this one, before `opacity` makes them see-through together. */
  over?: PathArt[];
}

export type Point = [number, number];
export const n = (v: number) => String(Math.round(v * 1000) / 1000);
export const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export const inMm = (points: Point[], page: Size, dx: number): Point[] => points.map(([x, y]) => [x * page.w + dx, y * page.h]);

/** A smooth line: every point bends it towards the middle of the next stretch. */
export function smooth(p: Point[]): string {
  if (p.length < 2) return p.length ? `M${n(p[0][0])} ${n(p[0][1])}h0.01` : '';
  let d = `M${n(p[0][0])} ${n(p[0][1])}`;
  for (let i = 1; i < p.length - 1; i++) d += `Q${n(p[i][0])} ${n(p[i][1])} ${n((p[i][0] + p[i + 1][0]) / 2)} ${n((p[i][1] + p[i + 1][1]) / 2)}`;
  return `${d}L${n(p[p.length - 1][0])} ${n(p[p.length - 1][1])}`;
}

/** The point at a distance along a line, and which way the line runs there. */
export function along(line: Point[]): { length: number; at(s: number): { x: number; y: number; angle: number } } {
  const p = line.length > 1 ? line : [line[0], line[0]];
  const upTo = [0];
  for (let i = 1; i < p.length; i++) upTo.push(upTo[i - 1] + dist(p[i - 1], p[i]));
  const length = upTo[upTo.length - 1];
  let i = 1;
  const point = (s: number): Point => {
    while (i < p.length - 1 && upTo[i] < s) i++;
    while (i > 1 && upTo[i - 1] > s) i--;
    const k = (s - upTo[i - 1]) / (upTo[i] - upTo[i - 1] || 1);
    return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k];
  };
  return {
    length,
    at: (s) => {
      const [x, y] = point(s);
      // Over a short stretch, so that a shaky hand does not make the letters dance.
      const a = point(Math.max(0, s - 0.8));
      const b = point(Math.min(length, s + 0.8));
      return { x, y, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
    },
  };
}

/** A piece of the page's photos, drawn again somewhere else: the shape it is cut to, and how the photos move under it. */
export interface PieceArt {
  d: string;
  /** As in SVG's matrix(), in mm. */
  move: [number, number, number, number, number, number];
  opacity?: number;
}

/** The same scatter every time, so the screen and the print agree. */
export function dice(seed: string) {
  let a = 2166136261;
  for (const c of seed) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}


/** How a pen starts out: its width in percent of the page's short side, and how much it covers. */
export const PEN_START: Record<Pen, { size: number; opacity: number }> = {
  highlighter: { size: 7, opacity: 0.45 },
  marker: { size: 3, opacity: 1 },
  comic: { size: 3, opacity: 1 },
  dots: { size: 3, opacity: 1 },
  zigzag: { size: 5, opacity: 1 },
  coil: { size: 7, opacity: 1 },
  stitches: { size: 4, opacity: 1 },
  zip: { size: 7, opacity: 1 },
  tear: { size: 12, opacity: 1 },
  vine: { size: 8, opacity: 1 },
  ants: { size: 6, opacity: 1 },
  heartbeat: { size: 8, opacity: 1 },
  stave: { size: 14, opacity: 1 },
  negative: { size: 16, opacity: 1 },
  lightning: { size: 14, opacity: 1 },
  smoke: { size: 24, opacity: 0.9 },
  splash: { size: 8, opacity: 1 },
  shatter: { size: 26, opacity: 1 },
  glitch: { size: 26, opacity: 1 },
  melt: { size: 18, opacity: 1 },
  drops: { size: 24, opacity: 1 },
};

/** Pens that come out different every time. */
export const VARIES: Pen[] = ['tear', 'vine', 'ants', 'stave', 'lightning', 'smoke', 'splash', 'shatter', 'glitch', 'melt', 'drops'];
/** Pens that work on the photo and have no colour of their own. */
export const COLOURLESS: Pen[] = ['negative', 'shatter', 'melt', 'drops'];

const INK = '#1b1b1b';

/** What a stroke of a pen leaves on the page. */
export function markArt(m: Mark, page: Size, dx = 0): PathArt[] {
  const p = inMm(m.points, page, dx);
  const w = (m.size / 100) * Math.min(page.w, page.h);
  const opacity = m.opacity ?? (m.pen === 'colour' || m.pen === 'words' ? 1 : PEN_START[m.pen].opacity);
  const line: PathArt = { d: smooth(p), fill: null, stroke: m.color, widthMm: w, cap: 'round' };
  if (m.pen === 'highlighter')
    return [
      // A little of the colour itself, or it would drown in the dark parts of a photo. Then the stain.
      { ...line, cap: 'butt', opacity: opacity ** 2 },
      { ...line, cap: 'butt', blend: 'multiply', opacity: Math.min(1, opacity * 1.8) },
    ];
  if (m.pen === 'negative') return [{ ...line, stroke: '#ffffff', blend: 'difference', opacity }];
  // Stains by itself: inside a group it would not reach the photo.
  if (m.pen === 'glitch') return photoPen(m, p, w).paths.map((q) => ({ ...q, opacity: opacity * (q.opacity ?? 1) }));
  const [under, ...over] = photoPen(m, p, w).paths.concat(penArt(m, p, w, line));
  return under ? [{ d: '', fill: null, stroke: null, widthMm: 0, cap: 'round', opacity, over: [under, ...over] }] : [];
}

/** The pieces of the photos that a line moves about. */
export function pieceArt(m: Mark, page: Size, dx = 0): PieceArt[] {
  const { pieces } = photoPen(m, inMm(m.points, page, dx), (m.size / 100) * Math.min(page.w, page.h));
  return m.opacity === undefined || m.opacity >= 1 ? pieces : pieces.map((q) => ({ ...q, opacity: m.opacity }));
}

/** Everything a pen needs to know about its line. */
function follow(p: Point[], w: number) {
  const path = along(p);
  /** The point `s` along the line, then `u` further on and `v` to its side. */
  const put = (s: number, u = 0, v = 0): Point => {
    const { x, y, angle } = path.at(Math.max(0, Math.min(path.length, s)));
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return [x + cos * u - sin * v, y + sin * u + cos * v];
  };
  const at = (s: number, u = 0, v = 0) => put(s, u, v).map(n).join(' ');
  const poly = (points: string[]) => `M${points.join('L')}`;
  /** An oval lying along the line. */
  const oval = (s: number, u: number, v: number, a: number, b: number) =>
    `M${at(s, u - a, v)}C${at(s, u - a, v + b * 1.33)} ${at(s, u + a, v + b * 1.33)} ${at(s, u + a, v)}C${at(s, u + a, v - b * 1.33)} ${at(s, u - a, v - b * 1.33)} ${at(s, u - a, v)}z`;
  /** Evenly spread places, about `gap` widths apart, the first and last half a gap from the ends. */
  const places = (gap: number) => {
    const count = Math.max(1, Math.round(path.length / (w * gap)));
    return Array.from({ length: count }, (_, i) => (path.length * (i + 0.5)) / count);
  };
  /** Places a fixed way apart, so that what is drawn already stays as it is while the line grows. */
  const steps = (gap: number, most = 240) => {
    const by = Math.max(w * gap, path.length / most, 0.05);
    return Array.from({ length: Math.floor(path.length / by) + 1 }, (_, i) => i * by);
  };
  return { path, put, at, poly, oval, places, steps };
}

/** A value from 0 to 1 that wanders: it changes completely about once every unit of `t`. Ask for rising `t`. */
function wander(roll: () => number) {
  const at: number[] = [];
  return (t: number) => {
    const i = Math.floor(t);
    while (at.length < i + 2) at.push(roll());
    const k = t - i;
    return at[i] + (at[i + 1] - at[i]) * k * k * (3 - 2 * k);
  };
}

const circle = (x: number, y: number, r: number) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0z`;

/** Turns and scales about a point, then moves. */
const about = (x: number, y: number, turn: number, sx: number, sy: number, dx = 0, dy = 0): PieceArt['move'] => {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const [a, b, c, d] = [cos * sx, sin * sx, -sin * sy, cos * sy];
  return [a, b, c, d, x + dx - a * x - c * y, y + dy - b * x - d * y];
};

/** The part of a shape that lies closer to `a` than to `b`. */
function nearer(shape: Point[], a: Point, b: Point): Point[] {
  const side = (q: Point) => dist(q, b) ** 2 - dist(q, a) ** 2;
  return shape.flatMap((q, i) => {
    const next = shape[(i + 1) % shape.length];
    const [s, t] = [side(q), side(next)];
    const cut: Point[] = s >= 0 !== t >= 0 ? [[q[0] + ((next[0] - q[0]) * s) / (s - t), q[1] + ((next[1] - q[1]) * s) / (s - t)]] : [];
    return s >= 0 ? [q, ...cut] : cut;
  });
}

/** Pens that break, bend or wet the photos under them. */
function photoPen(m: Mark, p: Point[], w: number): { pieces: PieceArt[]; paths: PathArt[] } {
  const pieces: PieceArt[] = [];
  const paths: PathArt[] = [];
  if (!p.length || !['shatter', 'glitch', 'melt', 'drops'].includes(m.pen)) return { pieces, paths };
  const { path, put, steps } = follow(p, w);
  const roll = dice(m.seed ?? m.pen);
  const spread = (by: number) => (roll() - 0.5) * 2 * by;
  const poly = (q: Point[]) => `M${q.map((v) => v.map(n).join(' ')).join('L')}`;

  if (m.pen === 'shatter') {
    // Blows along the line. From each, cracks run out like rays, and shorter ones join them into splinters.
    const blows: Point[] = [];
    for (const s of steps(0.8, 40)) {
      const q = put(s, spread(w * 0.2), spread(w * 0.2));
      if (blows.every((b) => dist(b, q) > w * 0.45)) blows.push(q);
    }
    const dark: string[] = [];
    const light: string[] = [];
    const shine: string[] = [];
    for (const blow of blows) {
      const rays = 9 + Math.floor(roll() * 5);
      const start = roll() * 7;
      const web = Array.from({ length: rays }, (_, i) => {
        const angle = start + ((i + (roll() - 0.5) * 0.75) / rays) * Math.PI * 2;
        const reach = w * (0.42 + roll() ** 2 * 0.65);
        return [0.12 + roll() * 0.08, 0.36 + roll() * 0.2, 1].map((k): Point => [blow[0] + Math.cos(angle) * reach * k, blow[1] + Math.sin(angle) * reach * k]);
      });
      for (let i = 0; i < rays; i++) {
        const [a, b] = [web[i], web[(i + 1) % rays]];
        // Some splinters stay whole from one ring of cracks to the next.
        const cells = roll() < 0.3 ? [[blow, a[1], b[1]], [a[1], a[2], b[2], b[1]]] : roll() < 0.4 ? [[blow, a[0], b[0]], [a[0], a[2], b[2], b[0]]] : [[blow, a[0], b[0]], [a[0], a[1], b[1], b[0]], [a[1], a[2], b[2], b[1]]];
        for (const cell of cells) {
          // Where two blows meet, each keeps its own side.
          const t = blows.reduce((q, other) => (other === blow || dist(other, blow) > w * 2.4 ? q : nearer(q, blow, other)), cell);
          if (t.length < 3) continue;
          const x = t.reduce((v, q) => v + q[0], 0) / t.length;
          const y = t.reduce((v, q) => v + q[1], 0) / t.length;
          const far = Math.min(1, dist(blow, [x, y]) / (w * 0.4));
          const shape = `${poly(t)}z`;
          pieces.push({ d: shape, move: about(x, y, spread(0.22), 1.02 + roll() * 0.14, 1.02 + roll() * 0.14, spread(w * 0.1) * (0.4 + far), spread(w * 0.1) * (0.4 + far)) });
          if (roll() < 0.2) shine.push(shape);
          for (const [k, q] of t.entries()) {
            const edge = poly([q, t[(k + 1) % t.length]]);
            if (roll() < 0.42) light.push(edge);
            else if (roll() < 0.5) dark.push(edge);
          }
        }
      }
    }
    paths.push(
      { d: shine.join(''), fill: '#ffffff', stroke: null, widthMm: 0, cap: 'butt', opacity: 0.16 },
      { d: dark.join(''), fill: null, stroke: '#0b0f12', widthMm: w * 0.012, cap: 'round', opacity: 0.6 },
      { d: light.join(''), fill: null, stroke: '#ffffff', widthMm: w * 0.0075, cap: 'round', opacity: 0.85 },
    );
  } else if (m.pen === 'glitch') {
    const tint: string[] = [];
    for (const s of steps(0.13, 160)) {
      const [x, y] = put(s, 0, 0);
      // Mostly slivers, now and then a slab that jumps far.
      const big = roll() < 0.15;
      const [bw, bh] = [w * (0.35 + roll() * (big ? 1.7 : 1)), w * (big ? 0.12 + roll() * 0.14 : 0.025 + roll() * 0.07)];
      const [bx, by] = [x - bw / 2 + spread(w * 0.2), y - bh / 2 + spread(w * 0.42)];
      const jump = spread(w * (big ? 0.7 : 0.35));
      const box = (dx = 0, k = 1) => `M${n(bx + dx)} ${n(by)}h${n(bw * k)}v${n(bh)}h${n(-bw * k)}z`;
      pieces.push({ d: box(), move: [1, 0, 0, 1, jump, 0] });
      if (roll() < 0.24) tint.push(box(jump * 0.4, 0.3 + roll() * 0.6));
    }
    if (tint.length) paths.push({ d: tint.join(''), fill: m.color, stroke: null, widthMm: 0, cap: 'butt', blend: 'multiply', opacity: 0.85 }, { d: tint.join(''), fill: m.color, stroke: null, widthMm: 0, cap: 'butt', opacity: 0.25 });
  } else if (m.pen === 'melt') {
    // The colours along the line run down. Each drip has its own width and length, and they flow into each other.
    const every = steps(0.045, 260);
    const drips: { c: number; r: number; h: number }[] = [];
    for (let c = 0; c < path.length; c += w * (0.1 + roll() * 0.2)) {
      const r = w * (0.06 + roll() * 0.09);
      const h = w * (0.15 + roll() ** 3 * 2.4);
      if (c > r && c < path.length - r) drips.push({ c, r, h });
    }
    const slow = wander(roll);
    const low = every.map((s) => {
      const near = Math.min(1, s / (w * 0.15), (path.length - s) / (w * 0.15));
      return Math.max(0.01 * w, near * Math.max(w * (0.06 + 0.22 * slow(s / (w * 0.5))), ...drips.map((q) => (Math.abs(s - q.c) < q.r ? q.h * (1 - ((s - q.c) / q.r) ** 4) ** 0.5 : 0))));
    });
    const top = every.map((s) => put(s));
    const run = 14;
    for (let i = 1; i < every.length; i++) {
      const [a, b] = [top[i - 1], top[i]];
      const over = (b[0] >= a[0] ? 1 : -1) * 0.06;
      const y = (a[1] + b[1]) / 2;
      pieces.push({ d: `${poly([[a[0] - over, a[1]], [b[0] + over, b[1]], [b[0] + over, b[1] + low[i]], [a[0] - over, a[1] + low[i - 1]]])}z`, move: [1, 0, 0, run, 0, y - run * y] });
    }
    if (every.length > 1) {
      const rim = (by: number) => poly(top.map(([x, y], i) => [x, y + Math.max(0, low[i] - by)]));
      paths.push({ d: rim(w * 0.012), fill: null, stroke: '#000000', widthMm: w * 0.024, cap: 'round', opacity: 0.3 }, { d: rim(w * 0.045), fill: null, stroke: '#ffffff', widthMm: w * 0.014, cap: 'round', opacity: 0.35 });
    }
  } else {
    // Drops of water: each is a small lens that shows the photo upside down.
    const drops: { x: number; y: number; r: number }[] = [];
    for (const s of steps(0.05, 420)) {
      const r = w * (0.025 + roll() ** 4 * 0.2);
      const [x, y] = put(s, 0, w * 0.5 * (roll() + roll() - 1));
      if (drops.every((q) => Math.hypot(q.x - x, q.y - y) > q.r + r + w * 0.008)) drops.push({ x, y, r });
    }
    const all = (f: (q: (typeof drops)[0]) => string) => drops.map(f).join('');
    for (const { x, y, r } of drops) pieces.push({ d: circle(x, y, r), move: about(x, y, Math.PI, 0.55, 0.55) });
    paths.push(
      { d: all(({ x, y, r }) => `M${n(x - r * 0.94)} ${n(y)}a${n(r * 0.94)} ${n(r * 0.94)} 0 0 1 ${n(r * 1.88)} 0`), fill: null, stroke: '#000000', widthMm: w * 0.012, cap: 'butt', opacity: 0.4 },
      { d: all(({ x, y, r }) => `M${n(x + r * 0.8)} ${n(y + r * 0.25)}a${n(r * 0.84)} ${n(r * 0.84)} 0 0 1 ${n(-r * 1.6)} 0`), fill: null, stroke: '#ffffff', widthMm: w * 0.012, cap: 'round', opacity: 0.65 },
      { d: all(({ x, y, r }) => circle(x - r * 0.38, y - r * 0.42, r * 0.17)), fill: '#ffffff', stroke: null, widthMm: 0, cap: 'butt', opacity: 0.95 },
    );
  }
  return { pieces, paths };
}

function penArt(m: Mark, p: Point[], w: number, line: PathArt): PathArt[] {
  const { path, put, at, poly, oval, places, steps } = follow(p, w);
  const stroke = (d: string, wide: number, color = m.color): PathArt => ({ d, fill: null, stroke: color, widthMm: w * wide, cap: 'round' });
  const solid = (d: string, color = m.color): PathArt => ({ d, fill: color, stroke: null, widthMm: 0, cap: 'round' });
  const roll = dice(m.seed ?? m.pen);

  switch (m.pen) {
    case 'comic':
      return [{ ...line, stroke: '#111111', widthMm: w * 1.45 }, line];
    case 'dots':
      return [{ ...line, dash: [0.001, w * 1.7] }];
    case 'zigzag': {
      const steps = Math.max(2, Math.round(path.length / (w * 0.75)));
      return [stroke(poly(Array.from({ length: steps + 1 }, (_, i) => at((path.length * i) / steps, 0, i % 2 ? w * 0.6 : -w * 0.6))), 0.34)];
    }
    case 'coil': {
      const turns = Math.max(1, Math.round(path.length / (w * 0.42)));
      const steps = turns * 16;
      return [stroke(poly(Array.from({ length: steps + 1 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2;
        return at((path.length * i) / steps, w * 0.3 * Math.sin(a), -w * 0.5 * Math.cos(a));
      })), 0.13)];
    }
    case 'stitches': {
      const all = places(1.5);
      const half = w * 0.48;
      return [
        solid(all.flatMap((s) => [oval(s, -half, 0, w * 0.2, w * 0.2), oval(s, half, 0, w * 0.2, w * 0.2)]).join(''), INK),
        // The thread lies a little askew, as sewn by hand.
        stroke(all.map((s) => { const v = (roll() - 0.5) * w * 0.16; return poly([at(s, -half, -v), at(s, half, v)]); }).join(''), 0.3),
      ];
    }
    case 'zip': {
      const teeth = Math.max(2, Math.round(path.length / (w * 0.17)));
      const tooth = (i: number) => {
        const s = (path.length * i) / teeth;
        const side = i % 2 ? 1 : -1;
        return poly([at(s, -w * 0.06, side * w * 0.24), at(s, w * 0.06, side * w * 0.24), at(s, w * 0.045, -side * w * 0.06), at(s, -w * 0.045, -side * w * 0.06)]) + 'z';
      };
      const end = path.length;
      return [
        { ...line, cap: 'butt' },
        { ...line, cap: 'butt', stroke: INK, widthMm: w * 0.5 },
        solid(Array.from({ length: teeth + 1 }, (_, i) => tooth(i)).join(''), '#e4e4e0'),
        solid(`${poly([at(end, -w * 0.3, -w * 0.2), at(end, w * 0.3, -w * 0.36), at(end, w * 0.3, w * 0.36), at(end, -w * 0.3, w * 0.2)])}z`, INK),
        solid(`${poly([at(end, -w * 0.22, -w * 0.14), at(end, w * 0.22, -w * 0.27), at(end, w * 0.22, w * 0.27), at(end, -w * 0.22, w * 0.14)])}z`, '#e4e4e0'),
        { ...solid(oval(end, w * 0.62, 0, w * 0.5, w * 0.14), '#e4e4e0'), stroke: INK, widthMm: w * 0.07 },
      ];
    }
    case 'tear': {
      const steps = Math.max(2, Math.round(path.length / (w * 0.07)));
      /** An edge that wanders as torn paper does, close to the line at both ends. */
      const edge = (side: number, far: number, rough: number) => {
        let drift = 0;
        return Array.from({ length: steps + 1 }, (_, i) => {
          drift = drift * 0.8 + (roll() - 0.5) * 0.16;
          const open = Math.min(1, Math.sin((Math.PI * i) / steps) * 1.7);
          return at((path.length * i) / steps, 0, side * w * Math.max(0.01, (far + drift) * open + (roll() - 0.5) * rough));
        });
      };
      const shape = (far: number, rough: number) => `${poly([...edge(1, far, rough), ...edge(-1, far, rough).reverse()])}z`;
      return [solid(shape(0.5, 0.07), '#ffffff'), { ...solid(shape(0.45, 0.02), '#ffffff'), stroke: '#c9c5bd', widthMm: w * 0.012 }, solid(shape(0.32, 0.05))];
    }
    case 'vine': {
      const leaf = (s: number, side: number, long: number) => {
        const [u, v] = [long * 0.62, long * 0.78 * side];
        return `M${at(s)}C${at(s, u * 0.05, v * 0.75)} ${at(s, u * 0.4, v * 1.05)} ${at(s, u, v)}C${at(s, u * 1.05, v * 0.4)} ${at(s, u * 0.75, v * 0.02)} ${at(s)}z`;
      };
      const all = places(0.42);
      return [
        stroke(line.d, 0.07),
        solid(all.map((s, i) => leaf(s, i % 2 ? 1 : -1, w * (0.52 + roll() * 0.2))).join('')),
      ];
    }
    case 'ants': {
      const legs: string[] = [];
      const bodies: string[] = [];
      for (const s of places(1.35)) {
        const v = (roll() - 0.5) * w * 0.3;
        bodies.push(oval(s, -w * 0.3, v, w * 0.2, w * 0.14), oval(s, 0, v, w * 0.13, w * 0.075), oval(s, w * 0.24, v, w * 0.12, w * 0.105));
        for (const side of [1, -1]) {
          for (const [i, u] of [-0.06, 0.01, 0.08].entries()) {
            const step = (i - 1) * 0.2 + ((i % 2 ? side : -side) * 0.05);
            legs.push(poly([at(s, w * u, v), at(s, w * (u + step * 0.6), v + side * w * 0.22), at(s, w * (u + step * 1.5), v + side * w * 0.38)]));
          }
          legs.push(poly([at(s, w * 0.32, v + side * w * 0.04), at(s, w * 0.42, v + side * w * 0.16), at(s, w * 0.55, v + side * w * 0.15)]));
        }
      }
      return [stroke(legs.join(''), 0.035), solid(bodies.join(''))];
    }
    case 'heartbeat': {
      const beats = places(2.6);
      const far = path.length / beats.length;
      // The wave of a heart: a small rise, the sharp beat, a round one after it.
      const wave = [[-0.32, 0], [-0.26, -0.1], [-0.2, 0], [-0.12, 0], [-0.09, 0.12], [-0.03, -1], [0.03, 0.42], [0.07, 0], [0.16, 0], [0.22, -0.16], [0.29, 0]];
      return [stroke(poly([at(0), ...beats.flatMap((s) => wave.map(([u, v]) => at(s + u * far, 0, v * w))), at(path.length)]), 0.11)];
    }
    case 'stave': {
      const steps = Math.max(2, Math.round(path.length / (w * 0.12)));
      const lines = [-2, -1, 0, 1, 2].map((k) => poly(Array.from({ length: steps + 1 }, (_, i) => at((path.length * i) / steps, 0, k * w * 0.17)))).join('');
      const heads: string[] = [];
      const stems: string[] = [];
      let high = 0;
      for (const [i, s] of places(0.62).entries()) {
        // A tune that moves by small steps and stays on the lines.
        high = Math.max(-4, Math.min(4, high + Math.round((roll() - 0.5) * 6)));
        const v = high * w * 0.085;
        const up = high > 0 ? -1 : 1;
        heads.push(oval(s, 0, v, w * 0.115, w * 0.08));
        stems.push(poly([at(s, -up * w * 0.1, v), at(s, -up * w * 0.1, v + up * w * 0.5), ...(i % 3 === 1 ? [at(s, -up * w * 0.1 + w * 0.14, v + up * w * 0.3)] : [])]));
      }
      return [stroke(lines, 0.018), stroke(stems.join(''), 0.035), solid(heads.join(''))];
    }
    case 'lightning': {
      const thick: string[] = [];
      const fine: string[] = [];
      const branch = (from: Point, angle: number, long: number, depth: number) => {
        const q: Point[] = [from];
        let a = angle;
        for (let i = 0; i < long; i++) {
          a = angle + (roll() - 0.5) * 1.9;
          const step = w * (0.07 + roll() * 0.13);
          const last = q[q.length - 1];
          const next: Point = [last[0] + Math.cos(a) * step, last[1] + Math.sin(a) * step];
          q.push(next);
          if (depth < 2 && roll() < 0.13) branch(next, angle + (roll() < 0.5 ? 1 : -1) * (0.4 + roll() * 0.6), long * 0.5, depth + 1);
        }
        fine.push(poly(q.map((v) => v.map(n).join(' '))));
      };
      const main = [...steps(0.16), path.length].map((s, i) => (i ? put(s, 0, (roll() - 0.5) * w * 0.34) : put(s)));
      thick.push(poly(main.map((v) => v.map(n).join(' '))));
      for (let i = 1; i < main.length; i++) {
        if (roll() > 0.3) continue;
        const way = Math.atan2(main[i][1] - main[i - 1][1], main[i][0] - main[i - 1][0]);
        branch(main[i], way + (roll() < 0.5 ? 1 : -1) * (0.4 + roll() * 0.7), 3 + roll() * 7, 0);
      }
      return [
        { ...stroke(thick.join(''), 0.42), opacity: 0.14 },
        { ...stroke([...thick, ...fine].join(''), 0.17), opacity: 0.28 },
        stroke(fine.join(''), 0.03),
        stroke(thick.join(''), 0.085),
        stroke([...thick, ...fine].join(''), 0.018, '#ffffff'),
      ];
    }
    case 'smoke': {
      // Threads that share a slow drift, each a little out of step with the next, so they fold into veils.
      const all = [...steps(0.06, 160), path.length];
      const [open, bend, fold, turn] = [wander(roll), wander(roll), wander(roll), wander(roll)];
      const drift = all.map((s) => ({ s, open: 0.06 + open(s / w) * 0.5, bend: (bend(s / (w * 0.9)) - 0.5) * 0.5, fold: fold(s / (w * 1.3)) * 9, turn: turn(s / (w * 0.8)) * 5 }));
      const threads = 26;
      return Array.from({ length: threads }, (_, k) => {
        const q = drift.map((e) => put(e.s, 0, w * (e.bend + e.open * Math.sin(e.fold + (k / threads) * 2.6 + 0.9 * Math.sin(e.turn + (k / threads) * 2)))));
        return { ...stroke(smooth(q), 0.012), opacity: 0.6 };
      });
    }
    case 'splash': {
      const [one, two] = [wander(roll), wander(roll)];
      const all = steps(0.12);
      const side = (f: (t: number) => number, sign: number) => all.map((s) => put(s, 0, sign * w * (0.1 + 0.42 * f(s / (w * 0.55)) ** 1.5)));
      const body = [...side(one, 1), ...side(two, -1).reverse()];
      const blots: string[] = [];
      const runs: string[] = [];
      for (const s of steps(0.16)) {
        // Most fall close by, a few fly far. The further, the smaller.
        const far = 0.3 + roll() ** 3 * 2.2;
        const [x, y] = put(s, (roll() - 0.5) * w, (roll() < 0.5 ? 1 : -1) * w * far);
        blots.push(circle(x, y, (w * (0.03 + roll() ** 2 * 0.16)) / (0.6 + far * 0.6)));
        if (roll() < 0.07) {
          const [rx, ry] = put(s);
          const long = w * (0.6 + roll() * 1.9);
          runs.push(`M${n(rx)} ${n(ry)}v${n(long)}`);
          blots.push(circle(rx, ry + long, w * 0.085));
        }
      }
      return [stroke(line.d, 0.2), solid(`${smooth(body)}z`), stroke(runs.join(''), 0.09), solid(blots.join(''))];
    }
    case 'shatter':
    case 'melt':
    case 'drops':
      return [];
    default:
      return [line];
  }
}
