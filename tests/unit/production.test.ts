import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { bookPages, innerEdge, labelForSheet, spreadsForPages } from '../../src/model/bookPages';
import { createProject, reflowProject } from '../../src/model/ops';
import { makeFormat, presetById } from '../../src/model/formats';
import { bindingMarginMm, creepPerSheetMm, paperById, recommendedSheetsPerFold, sidesConflict, spineWidthMm, withTechnique } from '../../src/model/production';
import { templateRects } from '../../src/model/templates';
import { findTemplate } from '../../src/model/templates';
import { migrateProject } from '../../src/model/migrations';
import type { Project } from '../../src/model/types';

const spreads = (n: number) => createProject('T', makeFormat(presetById('sq-20')!, 'spreads'), n);
const singles = (n: number) => createProject('T', makeFormat(presetById('pt-a4')!, 'single'), n);

describe('book pages', () => {
  it('spread-first numbering keeps the lab convention', () => {
    const p = spreads(3);
    expect(bookPages(p).pages.map((x) => x.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(labelForSheet(p, 0)).toBe('Pages 1-2');
  });

  it('book numbering puts page 1 on the right of the first spread', () => {
    const p = spreads(3);
    p.production.numbering = 'book';
    const m = bookPages(p);
    expect(m.unprinted).toEqual([
      { sheetIndex: 0, half: 'L' },
      { sheetIndex: 2, half: 'R' },
    ]);
    expect(m.pages.map((x) => [x.number, x.sheetIndex, x.half, x.recto])).toEqual([
      [1, 0, 'R', true],
      [2, 1, 'L', false],
      [3, 1, 'R', true],
      [4, 2, 'L', false],
    ]);
    expect(labelForSheet(p, 0)).toBe('Page 1');
    expect(labelForSheet(p, 1)).toBe('Pages 2-3');
    expect(labelForSheet(p, 2)).toBe('Page 4');
    expect(spreadsForPages(8, 'book')).toBe(5);
    expect(spreadsForPages(8, 'spread-first')).toBe(4);
  });

  it('single pages alternate recto and verso, so the spine side alternates', () => {
    const p = singles(4);
    expect(bookPages(p).pages.map((x) => x.recto)).toEqual([true, false, true, false]);
    expect(innerEdge(p, 0, p.sheets[0].regions[0])).toBe('left');
    expect(innerEdge(p, 1, p.sheets[1].regions[0])).toBe('right');
  });
});

describe('binding-aware margins', () => {
  it('adds the binding margin on the spine side only', () => {
    const t = findTemplate('p1-margin')!;
    const [r] = templateRects(t, 200, 200, 10, 4, { left: 15 });
    expect(r.x * 200).toBeCloseTo(25);
    expect((r.x + r.w) * 200).toBeCloseTo(190);
  });

  it('full-bleed layouts ignore the binding margin', () => {
    const [r] = templateRects(findTemplate('p1-bleed')!, 200, 200, 10, 4, { left: 15 });
    expect(r).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it('reflows spreads when a technique with a binding margin is chosen', () => {
    const p = spreads(2);
    const next = produce(p, (d: Project) => {
      d.production = withTechnique(d.production, 'stab');
      reflowProject(d);
    });
    const [left, right] = next.sheets[1].regions;
    // left page: spine on its right edge
    expect((1 - left.frames[0].rect.x - left.frames[0].rect.w) * 200).toBeCloseTo(10 + 15);
    expect(left.frames[0].rect.x * 200).toBeCloseTo(10);
    // right page: spine on its left edge
    expect(right.frames[0].rect.x * 200).toBeCloseTo(25);
  });

  it('single pages swap the margin side when pages move', () => {
    const p = singles(2);
    const next = produce(p, (d: Project) => {
      d.production = withTechnique(d.production, 'coil');
      reflowProject(d);
    });
    expect(next.sheets[0].regions[0].frames[0].rect.x * 210).toBeCloseTo(10 + 12);
    expect(next.sheets[1].regions[0].frames[0].rect.x * 210).toBeCloseTo(10);
    const moved = produce(next, (d: Project) => {
      d.sheets.reverse();
      reflowProject(d);
    });
    expect(moved.sheets[0].regions[0].frames[0].rect.x * 210).toBeCloseTo(22);
  });
});

describe('paper calculations', () => {
  it('creep, sheets per fold and spine width follow the caliper', () => {
    const p = withTechnique(createProject('T', makeFormat(presetById('sq-20')!, 'spreads'), 1).production, 'signatures');
    p.paper = paperById('silk-150')!;
    expect(creepPerSheetMm(p)).toBeCloseTo(0.13 * 1.2);
    expect(recommendedSheetsPerFold(paperById('office-80')!)).toBe(8);
    expect(recommendedSheetsPerFold(paperById('cotton-rag-300')!)).toBe(2);
    // 48 pages = 24 leaves × 0.13 + 3 sections × 0.3 + 2 covers × 0.38
    expect(spineWidthMm(p, 48, 3)).toBeCloseTo(24 * 0.13 + 0.9 + 0.76, 1);
    expect(bindingMarginMm(p)).toBe(4);
  });

  it('warns when a double-sided technique meets one-sided paper', () => {
    const p = withTechnique(createProject('T', makeFormat(presetById('sq-20')!, 'spreads'), 1).production, 'saddle');
    p.paper = paperById('lustre-260')!;
    expect(sidesConflict(p)).toContain('glue back to back');
    p.singleSided = 'blank-backs';
    expect(sidesConflict(p)).toContain('blank');
  });

  it('technique defaults', () => {
    const base = createProject('T', makeFormat(presetById('sq-20')!, 'spreads'), 1).production;
    expect(withTechnique(base, 'drum-leaf').numbering).toBe('spread-first');
    expect(withTechnique(base, 'drum-leaf').sides).toBe('single');
    expect(withTechnique(base, 'saddle').numbering).toBe('book');
    expect(withTechnique(base, 'signatures').variant).toBe('coptic');
  });
});

describe('migration', () => {
  it('adds production settings to version 1 projects', () => {
    const p = spreads(1) as Partial<Project>;
    delete p.production;
    (p as Project).schemaVersion = 1;
    const m = migrateProject(p);
    expect(m.production.techniqueId).toBe('lab');
    expect(m.production.numbering).toBe('spread-first');
    expect(m.schemaVersion).toBe(3);
  });

  it('gives version 2 pages an empty list of lines and boxes, and keeps them plain', () => {
    const p = spreads(1);
    p.schemaVersion = 2;
    for (const s of p.sheets) for (const r of s.regions) delete (r as Partial<typeof r>).shapes;
    const m = migrateProject(JSON.parse(JSON.stringify(p)));
    expect(m.schemaVersion).toBe(3);
    for (const s of m.sheets)
      for (const r of s.regions) {
        expect(r.shapes).toEqual([]);
        expect(r.fill ?? null).toBeNull();
        for (const f of r.frames) expect(f.border ?? null).toBeNull();
      }
  });
});
