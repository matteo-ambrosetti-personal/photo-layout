import type { Folding, Panel } from './folding';
import { Pages, type Joint, type LeafSpec } from './pages';
import type { PaperSort } from './types';

type P3 = [number, number, number];

/** Where a point of the paper belongs in the finished book: on a page, or in a fold at the spine between two pages. */
export type Tied =
  | { leaf: number; at: number; off: number; y: number; side: number }
  | { from: End; to: End; part: number; long: number; off: number; y: number; side: number };

interface End {
  leaf: number;
  at: number;
  off: number;
}

/** A panel as it lies in the shut book. */
interface Lying {
  panel: Panel;
  leaf: number;
  /** Its middle layer, and whether its printed side is up. */
  z: number;
  up: 1 | -1;
  end: number;
  /** Its folds at the spine: where on the sheet, and what they lead to. */
  spine: { crease: number; long: number; to: Lying; root: number }[];
}

/**
 * The finished book, ready to be read. It ties every point of the folded sheet to the pages it became, so that the
 * paper follows them when they turn. `shut` gives the place of a point in the shut book as you hold it: x from the
 * spine to the open side, y up the page, z towards you, in mm.
 */
export class Reading {
  readonly pages: Pages;
  /** The spine, the width and height of a page, and the table, in mm. */
  readonly spine: number;
  readonly wide: number;
  readonly foot: number;
  readonly high: number;
  readonly table: number;
  private lying: Lying[];
  /** Middle of each leaf in the shut book. */
  private middle: number[];

  constructor(private folding: Folding, private shut: (panel: Panel, x: number, y: number, off: number) => P3, leafOf: (panel: Panel) => number, paper: { mm: number; bends?: number; gsm: number; sort: PaperSort; glued: boolean }) {
    const { mm } = paper;
    const panels = folding.panels();
    this.lying = panels.map((panel) => {
      const b = folding.box(panel);
      const [x, y] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
      const [front, back] = [shut(panel, x, y, mm / 2), shut(panel, x, y, -mm / 2)];
      const ends = [b.x0, b.x1].map((e) => shut(panel, e, y, 0)[0]);
      return { panel, leaf: leafOf(panel), z: (front[2] + back[2]) / 2, up: front[2] > back[2] ? 1 : -1, end: Math.max(...ends), spine: [] };
    });
    const near = Math.min(...this.lying.map((l) => this.ends(l)[0])) + (panels.length + 2) * mm;
    for (const l of this.lying) {
      const b = folding.box(l.panel);
      const y = (b.y0 + b.y1) / 2;
      for (const [crease, way] of [[b.x0, -1], [b.x1, 1]] as const) {
        const to = this.lying.find((o) => o.panel.sheet === l.panel.sheet && o.panel.row === l.panel.row && o.panel.col === l.panel.col + way);
        if (!to || to.leaf === l.leaf || shut(l.panel, crease, y, 0)[0] > near) continue;
        const long = (Math.PI * Math.abs(to.z - l.z)) / 2;
        l.spine.push({ crease, long, to, root: shut(l.panel, crease - (way * long) / 2, y, 0)[0] });
      }
    }
    this.spine = Math.max(...this.lying.flatMap((l) => l.spine.map((s) => s.root)));
    const count = Math.max(...this.lying.map((l) => l.leaf)) + 1;
    const of = Array.from({ length: count }, (_, i) => this.lying.filter((l) => l.leaf === i));
    this.middle = of.map((ls) => ls.reduce((s, l) => s + l.z / ls.length, 0));
    this.table = Math.min(...this.lying.map((l) => l.z)) - mm / 2;
    this.wide = Math.min(...of.map((ls) => Math.max(...ls.map((l) => l.end)))) - this.spine;
    const b = folding.box(panels[0]);
    const ys = [b.y0, b.y1].map((y) => shut(panels[0], (b.x0 + b.x1) / 2, y, 0)[1]);
    [this.foot, this.high] = [Math.min(...ys), Math.abs(ys[0] - ys[1])];

    let under = this.lying.length;
    const leaves = of.map((ls): LeafSpec => {
      under -= ls.length;
      return { layers: ls.length, glued: paper.glued, z: ((under + ls.length / 2) * mm) / 1000 };
    });
    const joints = this.lying.flatMap((l) => l.spine.filter((s) => l.leaf < s.to.leaf).map((s): Joint => ({ a: l.leaf, b: s.to.leaf, inside: Math.max(0, Math.round((2 * s.long) / Math.PI / mm) - 1) })));
    this.pages = new Pages(leaves, joints, this.wide / 1000, this.high / 1000, { weight: paper.gsm / 1000, thick: mm / 1000, bends: (paper.bends ?? mm) / 1000, sort: paper.sort });
  }

  private ends = (l: Lying) => {
    const b = this.folding.box(l.panel);
    const y = (b.y0 + b.y1) / 2;
    return [b.x0, b.x1].map((x) => this.shut(l.panel, x, y, 0)[0]).sort((p, q) => p - q);
  };

  /** Finds where a point of the sheet belongs. */
  tie(panel: Panel, x: number, y: number, off: number): Tied {
    const l = this.lying.find((o) => o.panel.sheet === panel.sheet && o.panel.row === panel.row && o.panel.col === panel.col)!;
    const p = this.shut(panel, x, y, off);
    const side = (p[1] - this.foot) / this.high;
    const fold = l.spine.find((s) => Math.abs(x - s.crease) < s.long / 2);
    if (!fold) return { leaf: l.leaf, at: p[0] - this.spine, off: p[2] - this.middle[l.leaf], y: p[1], side };
    const back = fold.to.spine.find((s) => s.to === l && s.crease === fold.crease) ?? fold.to.spine.find((s) => s.to === l)!;
    const end = (o: Lying, root: number): End => ({ leaf: o.leaf, at: root - this.spine, off: o.z - this.middle[o.leaf] });
    return { from: end(l, fold.root), to: end(fold.to, back.root), part: 0.5 - Math.abs(x - fold.crease) / fold.long, long: fold.long, off: -off * l.up, y: p[1], side };
  }

  /** The leaves a point follows. */
  static of = (t: Tied): number[] => ('leaf' in t ? [t.leaf] : [t.from.leaf, t.to.leaf]);

  private on(leaf: number, at: number, side: number, off: number) {
    const p = this.pages.place(leaf, at / 1000, side);
    return { x: p.x * 1000 - p.tz * off, z: p.z * 1000 + p.tx * off, tx: p.tx, tz: p.tz };
  }

  /** Where a point is now. */
  place(t: Tied, out: Float32Array | number[], k: number): void {
    let [x, z] = [0, 0];
    if ('leaf' in t) ({ x, z } = this.on(t.leaf, t.at, t.side, t.off));
    else {
      // Paper that runs out of one page, round the spine and into the other, as long as it is.
      const [a, b] = [this.on(t.from.leaf, t.from.at, t.side, t.from.off), this.on(t.to.leaf, t.to.at, t.side, t.to.off)];
      const pull = t.long * (1.136 + 0.136 * (a.tx * b.tx + a.tz * b.tz));
      const s = t.part;
      const [h1, h2, h3, h4] = [2 * s ** 3 - 3 * s ** 2 + 1, s ** 3 - 2 * s ** 2 + s, 3 * s ** 2 - 2 * s ** 3, s ** 3 - s ** 2];
      const [d1, d2, d3, d4] = [6 * s ** 2 - 6 * s, 3 * s ** 2 - 4 * s + 1, 6 * s - 6 * s ** 2, 3 * s ** 2 - 2 * s];
      const [dx, dz] = [d1 * a.x - d2 * pull * a.tx + d3 * b.x + d4 * pull * b.tx, d1 * a.z - d2 * pull * a.tz + d3 * b.z + d4 * pull * b.tz];
      const l = Math.hypot(dx, dz) || 1;
      x = h1 * a.x - h2 * pull * a.tx + h3 * b.x + h4 * pull * b.tx - (dz / l) * t.off;
      z = h1 * a.z - h2 * pull * a.tz + h3 * b.z + h4 * pull * b.tz + (dx / l) * t.off;
    }
    out[k] = x + this.spine;
    out[k + 1] = t.y;
    out[k + 2] = z + this.table;
  }

  /** The leaf on top of the pile on one side, or -1. */
  top(left: boolean): number {
    const n = this.pages.turned;
    return left ? n - 1 : n < this.pages.count ? n : -1;
  }
}
