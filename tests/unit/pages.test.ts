import { describe, expect, it } from 'vitest';
import { Pages, type Joint, type LeafSpec } from '../../src/studio/pages';

/** A mini zine: four leaves of two layers, folded from one to the next. */
const book = (gsm = 80, leaves = 4, long = 0.074) => {
  const thick = gsm * 1.25e-6;
  const list: LeafSpec[] = Array.from({ length: leaves }, (_, i) => ({ layers: 2, glued: false, z: (2 * (leaves - 1 - i) + 1) * thick }));
  const joints: Joint[] = [
    ...Array.from({ length: leaves - 1 }, (_, i) => ({ a: i, b: i + 1, inside: 0 })),
    ...(leaves < 2 ? [] : [{ a: 0, b: leaves - 1, inside: 2 * leaves - 2 }]),
  ];
  return new Pages(list, joints, long, 0.105, { weight: gsm / 1000, thick, sort: 'plain' });
};
const run = (p: Pages, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    p.step(1 / 60);
    each?.();
  }
};

describe('pages that turn', () => {
  it('spring open a little when the book is let go, and come to rest', () => {
    const p = book();
    run(p, 5);
    expect(p.turned).toBe(0);
    const tip = p.place(0, 0.074, 0.5).z - 0.0007;
    expect(tip).toBeGreaterThan(0.0005);
    expect(tip).toBeLessThan(0.045);
    expect(p.still).toBe(true);
    expect(p.faults().overlap).toBeLessThan(0.0001);
  });

  it.each([60, 80, 200])('turn one after the other and back on %i g/m² paper, without stretching or passing through each other', (gsm) => {
    const p = book(gsm);
    run(p, 1);
    let worst = { stretch: 0, overlap: 0 };
    const watch = () => {
      const f = p.faults();
      worst = { stretch: Math.max(worst.stretch, f.stretch), overlap: Math.max(worst.overlap, f.overlap) };
    };
    for (let n = 1; n <= 4; n++) {
      expect(p.turn(true)).toBe(true);
      run(p, 2, watch);
      expect(p.turned).toBe(n);
    }
    expect(p.turn(true)).toBe(false);
    for (let n = 3; n >= 0; n--) {
      p.turn(false);
      run(p, 2, watch);
      expect(p.turned).toBe(n);
    }
    expect(worst.stretch).toBeLessThan(0.01);
    expect(worst.overlap).toBeLessThan(0.0008);
  });

  it('keeps up when asked for several pages at once', () => {
    const p = book();
    run(p, 1);
    for (let i = 0; i < 3; i++) p.turn(true);
    run(p, 3);
    expect(p.turned).toBe(3);
  });

  it.each([80, 275, 640])('come to rest without bouncing on %i g/m² paper', (gsm) => {
    const p = book(gsm);
    run(p, 1);
    p.turn(true);
    run(p, 1.05);
    // Swings back at most a little, and then no more.
    const seen: number[] = [];
    run(p, 1.5, () => seen.push(p.angle(0)));
    let way = 0;
    let swings = 0;
    seen.forEach((a, i) => {
      const d = a - (seen[i - 1] ?? a);
      if (Math.abs(d) < 0.01) return;
      if (way && Math.sign(d) !== way) swings++;
      way = Math.sign(d);
    });
    expect(swings).toBeLessThanOrEqual(gsm < 100 ? 4 : 1);
  });

  it('can turn heavy card too', () => {
    const p = book(640);
    run(p, 1);
    for (const n of [1, 2, 3, 4]) {
      p.turn(true);
      run(p, 2);
      expect(p.turned).toBe(n);
    }
    expect(p.faults().stretch).toBeLessThan(0.02);
  });

  it('sag under their own weight: thin paper more than thick', () => {
    const sag = (gsm: number) => {
      const p = book(gsm, 1, 0.148);
      p.grab(0, 0.03, 0.5);
      p.move(0.5);
      run(p, 3);
      const [root, near, tip] = [0, 0.03, 0.148].map((s) => p.place(0, s, 0.5));
      // How far the end hangs below the line of the held part.
      const slope = (near.z - root.z) / (near.x - root.x);
      return root.z + slope * (tip.x - root.x) - tip.z;
    };
    expect(sag(80)).toBeGreaterThan(sag(200) * 1.3);
    expect(sag(200)).toBeGreaterThan(0);
  });

  it('fall more slowly the lighter they are, because of the air', () => {
    const fall = (gsm: number) => {
      const p = book(gsm, 1, 0.148);
      p.grab(0, 0.14, 0.5);
      p.move(1.2);
      run(p, 1.5);
      p.drop();
      let t = 0;
      while (p.place(0, 0.148, 0.5).z > 0.006 && t < 3) {
        p.step(1 / 240);
        t += 1 / 240;
      }
      return t;
    };
    expect(fall(60)).toBeGreaterThan(fall(300) * 1.1);
    expect(fall(60)).toBeLessThan(1.5);
  });

  it('holds a thick booklet of 24 leaves', () => {
    const p = book(80, 24, 0.148);
    run(p, 1);
    p.turn(true);
    const t0 = performance.now();
    run(p, 2);
    expect(performance.now() - t0).toBeLessThan(1800);
    expect(p.turned).toBe(1);
    expect(p.faults().overlap).toBeLessThan(0.001);
  });
});
