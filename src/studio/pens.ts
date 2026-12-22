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
};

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
  const [under, ...over] = penArt(m, p, w, line);
  return [{ ...under, opacity, over }];
}

function penArt(m: Mark, p: Point[], w: number, line: PathArt): PathArt[] {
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
  const stroke = (d: string, wide: number, color = m.color): PathArt => ({ d, fill: null, stroke: color, widthMm: w * wide, cap: 'round' });
  const solid = (d: string, color = m.color): PathArt => ({ d, fill: color, stroke: null, widthMm: 0, cap: 'round' });
  /** Evenly spread places, about `gap` widths apart, the first and last half a gap from the ends. */
  const places = (gap: number) => {
    const count = Math.max(1, Math.round(path.length / (w * gap)));
    return Array.from({ length: count }, (_, i) => (path.length * (i + 0.5)) / count);
  };
  const roll = dice(m.pen);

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
    default:
      return [line];
  }
}
