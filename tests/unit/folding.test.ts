import { describe, expect, it } from 'vitest';
import { photobook } from '../../books/photobook/kind';
import { creasesOf, Folding, Loop, lossMm, type Panel, type P3 } from '../../src/studio/folding';
import type { Design } from '../../src/studio/types';

const design = (id: string): Design => photobook.designs.find((d) => d.id === id)!;
const ZINES = ['mini-8', 'french-4', 'zigzag-6', 'quarto-8', 'zigzag-10', 'minibook-16', 'snake-18', 'booklet'];
const model = (id: string, mm = 0.1) => {
  const d = design(id);
  const sheet = d.orientation === 'landscape' ? { w: 297, h: 210 } : { w: 210, h: 297 };
  const count = d.pages.start;
  const made = d.sheets(sheet, count);
  const c = creasesOf(d, count, sheet, made, mm);
  const f = new Folding(d.folding!(count), sheet, made.length, mm, 'plain', c?.at ?? null);
  /** A page's panel, and which side of it the page is on. */
  const pageAt = (n: number): { p: Panel; side: 1 | -1; turned: boolean } => {
    for (const p of f.panels()) {
      const [x, y] = [((p.col + 0.5) * sheet.w) / f.plan.cols, ((p.row + 0.5) * sheet.h) / f.plan.rows];
      const has = (list: typeof made[0]['front']['slots'], at: number) => list.find((s) => s.page === n && at > s.x && at < s.x + s.w && y > s.y && y < s.y + s.h);
      const front = has(made[p.sheet].front.slots, x);
      if (front) return { p, side: 1, turned: front.turned };
      const back = has(made[p.sheet].back?.slots ?? [], sheet.w - x);
      if (back) return { p, side: -1, turned: back.turned };
    }
    throw new Error(`no page ${n}`);
  };
  const shut = f.moves.find((m) => m.move.kind === 'rest')!.step - 1;
  return { d, f, count, sheet, c, pageAt, shut, mm };
};
const dist = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('folding model', () => {
  it.each(ZINES)('%s: shuts with its pages in order, each on its own side, the right way up', (id) => {
    const { f, count, pageAt, shut, mm } = model(id);
    f.to({ step: shut, t: 1 });
    const seen = Array.from({ length: count }, (_, i) => {
      const { p, side, turned } = pageAt(i + 1);
      const b = f.box(p);
      const [x, y] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
      const on = f.follow(p, x, y, (side * mm) / 2);
      const mid = f.follow(p, x, y, 0);
      const up = f.follow(p, x, y - 5, 0);
      return { z: on[2], faces: Math.sign(on[2] - mid[2]), up: Math.sign(mid[1] - up[1]) * (turned ? -1 : 1) };
    });
    // From the cover to the back, or the other way round when the book ends face down.
    const way = seen[0].faces;
    for (let i = 1; i < count; i++) expect((seen[i - 1].z - seen[i].z) * way, `page ${i + 1} lies under page ${i}`).toBeGreaterThan(-1e-3);
    seen.forEach((s, i) => expect(s.faces * way, `page ${i + 1} faces its reader`).toBe(i % 2 ? -1 : 1));
    seen.forEach((s) => expect(s.up).toBe(seen[0].up));
    // Nothing takes the same place, and nothing is in the air: the stack is as thick as its paper.
    const leaves = new Set(f.panels().map((p) => { const b = f.box(p); return Math.round(f.follow(p, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 0)[2] / mm); }));
    expect(leaves.size).toBe(f.panels().length);
    expect(Math.max(...leaves) - Math.min(...leaves)).toBe(f.panels().length - 1);
  });

  it.each(ZINES)('%s: the paper is never stretched or torn while it is folded', (id) => {
    const { f } = model(id);
    const steps = f.plan.steps.length;
    for (let step = 0; step < steps; step++)
      for (const t of [0.13, 0.5, 0.81, 1]) {
        f.to({ step, t });
        for (const p of f.panels()) {
          const b = f.box(p);
          const y = (b.y0 + b.y1) / 2;
          let long = 0;
          const n = 400;
          let last = f.follow(p, b.x0, y, 0);
          for (let i = 1; i <= n; i++) {
            const q = f.follow(p, b.x0 + ((b.x1 - b.x0) * i) / n, y, 0);
            long += dist(last, q);
            last = q;
          }
          expect(Math.abs(long - (b.x1 - b.x0)), `${id} step ${step} at ${t}, panel ${p.row},${p.col}`).toBeLessThan(0.05);
        }
      }
  });

  it('the strips of a mini zine stay joined at both ends all the way', () => {
    const { f } = model('mini-8', 0.2);
    for (const step of [2, 3]) for (let t = 0.05; t <= 1; t += 0.05) {
      f.to({ step, t });
      expect(f.gap, `step ${step} at ${t.toFixed(2)}`).toBeLessThan(0.05);
    }
  });

  it('folded where the model says, a mini zine shuts flush; in equal parts it cannot', () => {
    const { c, sheet, f, pageAt, shut, mm } = model('mini-8', 0.2);
    f.to({ step: shut, t: 1 });
    const open = (n: number) => {
      const { p } = pageAt(n);
      const b = f.box(p);
      return Math.max(...Array.from({ length: 400 }, (_, i) => f.follow(p, b.x0 + ((b.x1 - b.x0) * i) / 399, (b.y0 + b.y1) / 2, 0)[0]));
    };
    const edges = [1, 2, 3, 4, 5, 6].map(open);
    expect(Math.max(...edges) - Math.min(...edges)).toBeLessThan(mm);
    // The last leaf is set back by what the cover needs to get round the others.
    expect(open(6) - open(8)).toBeCloseTo(c!.setBack, 0);
    expect(c!.setBack).toBeCloseTo(6 * lossMm(0, mm));
    /** How far the folds at the spine stick through the inside of the cover's fold, which goes round them. */
    const pokes = (at: { back: number[]; front: number[] }) => {
      const loop = new Loop(at, mm);
      loop.set(1, 1);
      const inside = Math.max(loop.place('front', at.front[3], mm / 2)[0], loop.place('front', at.front[3], -mm / 2)[0]);
      const folds = [['back', 1], ['back', 3], ['front', 1]] as const;
      return inside - Math.min(...folds.flatMap(([k, i]) => [1, -1].map((s) => loop.place(k, at[k][i], (s * mm) / 2)[0])));
    };
    const even = [0, 1, 2, 3, 4].map((i) => (i * sheet.w) / 4);
    expect(pokes({ back: even, front: even })).toBeGreaterThan(2 * mm);
    expect(pokes({ back: c!.at[0], front: c!.at[1] })).toBeLessThan(0.5 * mm);
  });

  it('nested sheets creep as the formula says', () => {
    const { f, shut, sheet, mm } = model('booklet');
    f.to({ step: shut - 1, t: 1 });
    const end = (s: number) => f.follow({ sheet: s, row: 0, col: 1 }, sheet.w, 100, 0)[0];
    for (let s = 1; s < 4; s++) expect(end(s) - end(0)).toBeCloseTo(lossMm(6, mm) - lossMm(6 - 2 * s, mm));
  });
});
