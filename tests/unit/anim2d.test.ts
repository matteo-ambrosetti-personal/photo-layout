import { describe, expect, it } from 'vitest';
import { samplePlan } from '../../src/guide/samplePlan';
import { impose } from '../../src/export/imposition';
import { guideSteps } from '../../src/guide/steps';
import { chooseFolds, fold, foldAll, formPanels, middle, readOrder, readsAsBook, turnOver, type Panel } from '../../src/guide/anim2d/paper';

/**
 * The animations fold the real printed forms. These tests replay the folds the
 * steps show and read the result like a book: every page must come in order
 * and the right way up, so the pictures can never teach a wrong fold.
 */

const restack = (panels: Panel[], z: number) => panels.map((p) => ({ ...p, z: z + p.z }));

describe('2D folding animations', () => {
  it('folds every sheet of a saddle-stitched section into a book', () => {
    for (const sheets of [1, 2, 4]) {
      const { prod } = samplePlan('saddle');
      const plan = impose({ pageCount: sheets * 4, trimW: 140, trimH: 200, bleed: 3, prod });
      const steps = guideSteps(prod, plan);
      const step = steps.find((s) => s.scene.type === 'fold')!;
      if (step.scene.type !== 'fold') throw new Error('no fold step');
      expect(step.scene.turned).toBe(true);
      // the sheets lie inside up, sheet 1 at the bottom, then all are folded at once
      const stack = plan.forms.flatMap((f, i) => restack(turnOver(formPanels(f)), i * 10));
      expect(readsAsBook(foldAll(stack, step.scene.folds)), `${sheets} sheets`).toBe(true);
    }
  });

  it('folds a Japanese leaf with page 1 in front and page 2 behind it', () => {
    const { plan, prod } = samplePlan('japanese-fold');
    const step = guideSteps(prod, plan).find((s) => s.scene.type === 'fold')!;
    if (step.scene.type !== 'fold') throw new Error('no fold step');
    expect(step.scene.folds[0].valley).toBe(false);
    const leaves = plan.forms;
    const pages = leaves.flatMap((f, i) => restack(foldAll(formPanels(f), step.scene.type === 'fold' ? step.scene.folds : []), -i * 10));
    expect(readOrder(foldAll(formPanels(leaves[0]), step.scene.folds)).map((o) => o.page)).toEqual([1, 2]);
    expect(readsAsBook(pages)).toBe(true);
  });

  it('finds folds that turn the 16-page one-sheet booklet into a book', () => {
    const { plan } = samplePlan('zine-16-minibook');
    const start = formPanels(plan.forms[0]);
    const found = chooseFolds(start, [{ axis: 'y' }, { axis: 'x' }, { axis: 'x' }], middle);
    expect(found).not.toBeNull();
    const done = foldAll(start, found!.folds);
    expect(readsAsBook(found!.turn ? turnOver(done) : done)).toBe(true);
  });

  it('keeps a valley fold on top and a mountain fold underneath', () => {
    const { plan } = samplePlan('japanese-fold');
    const p = formPanels(plan.forms[0]);
    const w = plan.forms[0].w;
    const valley = fold(p, { axis: 'x', at: w / 2, move: 'high', valley: true });
    const mountain = fold(p, { axis: 'x', at: w / 2, move: 'high', valley: false });
    const moved = (ps: Panel[]) => ps.find((x) => x.front.page === 2)!.z;
    const still = (ps: Panel[]) => ps.find((x) => x.front.page === 1)!.z;
    expect(moved(valley)).toBeGreaterThan(still(valley));
    expect(moved(mountain)).toBeLessThan(still(mountain));
  });
});
