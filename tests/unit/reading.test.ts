import { describe, expect, it } from 'vitest';
import { photobook } from '../../books/photobook/kind';
import { creasesOf, Folding, type P3, type Panel } from '../../src/studio/folding';
import { Reading } from '../../src/studio/reading';

/** The shut book, seen from its cover: x from the spine to the open side, y up the page, z towards the reader. */
function open(id: string, mm = 0.1) {
  const d = photobook.designs.find((x) => x.id === id)!;
  const sheet = { w: 297, h: 210 };
  const count = d.pages.start;
  const made = d.sheets(sheet, count);
  const plan = d.folding!(count);
  const f = new Folding(plan, sheet, made.length, mm, creasesOf(d, count, sheet, made, mm)?.at ?? null);
  f.to({ step: plan.steps.length - 1, t: 1 });
  const slotOf = (p: Panel, page?: number) => {
    const [x, y] = [((p.col + 0.5) * sheet.w) / plan.cols, ((p.row + 0.5) * sheet.h) / plan.rows];
    for (const [side, at, list] of [[1, x, made[p.sheet].front.slots], [-1, sheet.w - x, made[p.sheet].back?.slots ?? []]] as const) {
      const slot = list.find((s) => (page ? s.page === page : s.page > 0) && at > s.x && at < s.x + s.w && y > s.y && y < s.y + s.h);
      if (slot) return { side, slot };
    }
  };
  const panels = f.panels();
  const cover = panels.find((p) => slotOf(p, 1))!;
  const { side, slot } = slotOf(cover, 1)!;
  const b = f.box(cover);
  const [x, y] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  const less = (p: P3, q: P3): P3 => { const v = [p[0] - q[0], p[1] - q[1], p[2] - q[2]]; const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
  const at = (px: number, py: number, off = 0): P3 => { const p = f.follow(cover, px, py, off); return [p[0], -p[1], p[2]]; };
  const out = less(at(x, y, side), at(x, y));
  const up = less(at(x, y - (slot.turned ? -1 : 1)), at(x, y));
  const right: P3 = [up[1] * out[2] - up[2] * out[1], up[2] * out[0] - up[0] * out[2], up[0] * out[1] - up[1] * out[0]];
  const shut = (p: Panel, px: number, py: number, off: number): P3 => {
    const [u, v, w] = f.follow(p, px, py, off);
    return [right, up, out].map((a) => a[0] * u - a[1] * v + a[2] * w) as P3;
  };
  const r = new Reading(f, shut, (p) => Math.ceil(slotOf(p)!.slot.page / 2) - 1, { mm, gsm: 80, sort: 'plain', glued: !!plan.glued });
  return { r, f, panels, shut, count, mm };
}
const far = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const DESIGNS = photobook.designs.filter((d) => d.folding).map((d) => d.id);

describe('reading the finished book', () => {
  it.each(DESIGNS)('%s: starts where the folding ends', (id) => {
    const { r, f, panels, shut, count, mm } = open(id);
    expect(r.pages.count).toBe(count / 2);
    let worst = 0;
    for (const p of panels) {
      const b = f.box(p);
      for (let i = 0; i <= 40; i++)
        for (const off of [mm / 2, -mm / 2]) {
          const [x, y] = [b.x0 + ((b.x1 - b.x0) * i) / 40, (b.y0 + b.y1) / 2];
          const now = [0, 0, 0];
          r.place(r.tie(p, x, y, off), now, 0);
          worst = Math.max(worst, far(now, shut(p, x, y, off)));
        }
    }
    // The folds are drawn as curves rather than as true circles.
    expect(worst).toBeLessThan(0.2);
  });

  it.each(DESIGNS)('%s: turns every page without tearing the paper at the spine', (id) => {
    const { r, f, panels, count } = open(id);
    const points = panels.flatMap((p) => {
      const b = f.box(p);
      const xs = Array.from({ length: 60 }, (_, i) => b.x0 + 3 * (1 - i / 59) ** 2).concat(Array.from({ length: 60 }, (_, i) => b.x1 - 3 * (1 - i / 59) ** 2)).sort((q, s) => q - s);
      return [{ xs, row: xs.map((x) => r.tie(p, x, (b.y0 + b.y1) / 2, 0)) }];
    });
    const [now, last] = [[0, 0, 0], [0, 0, 0]];
    let torn = 0;
    for (let n = 1; n <= count / 2; n++) {
      expect(r.pages.turn(true)).toBe(true);
      for (let i = 0; i < 75; i++) {
        r.pages.step(1 / 50);
        if (i % 15) continue;
        for (const { xs, row } of points)
          row.forEach((t, k) => {
            r.place(t, now, 0);
            if (k) torn = Math.max(torn, far(now, last) - (xs[k] - xs[k - 1]));
            [last[0], last[1], last[2]] = now;
          });
      }
      expect(r.pages.turned).toBe(n);
    }
    // Two neighbouring points never get further apart than a fraction of a millimetre more than the paper between them.
    expect(torn).toBeLessThan(0.5);
  });
});
