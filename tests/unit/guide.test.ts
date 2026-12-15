import { describe, expect, it } from 'vitest';
import { TECHNIQUES } from '../../src/model/techniques';
import { createProject } from '../../src/model/ops';
import { samplePlan } from '../../src/guide/samplePlan';
import { guideSteps } from '../../src/guide/steps';
import { stepDiagram } from '../../src/guide/diagrams';
import { explodedSvg } from '../../src/guide/explodedSvg';
import { innerLines, sideSvg } from '../../src/guide/sheetSvg';
import { assemblyGuideHtml } from '../../src/guide/assemblyGuide';
import type { AlbumFormat } from '../../src/model/types';

// house style: no em dashes in anything the user reads
const EM_DASH = String.fromCharCode(0x2014);
const diy = TECHNIQUES.filter((t) => t.id !== 'lab');

describe('technique guides', () => {
  it('covers every technique and variant with a fitting sample', () => {
    expect(diy).toHaveLength(14);
    for (const t of diy) {
      for (const variant of t.variants?.map((v) => v.id) ?? [null]) {
        const { plan, prod } = samplePlan(t.id);
        const p = { ...prod, variant };
        expect(plan.fits, `${t.id} sample fits its sheet`).toBe(true);
        const steps = guideSteps(p, plan);
        expect(['print', 'test']).toContain(steps[0].kind);
        expect(steps.at(-1)!.kind).toBe('press');
        expect(new Set(steps.map((s) => s.id)).size, `${t.id}/${variant}: step ids are unique`).toBe(steps.length);
        for (const s of steps) {
          const svg = stepDiagram(s, plan, p);
          expect(svg.startsWith('<svg'), `${t.id}/${s.kind} diagram`).toBe(true);
          expect(svg).not.toMatch(/NaN|undefined|Infinity/);
          expect(s.title + s.text + (s.tip ?? '') + svg).not.toContain(EM_DASH);
        }
      }
    }
  });

  it('draws 2D sheets and cross-sections without invalid numbers', () => {
    for (const t of diy) {
      const { plan } = samplePlan(t.id);
      const ex = explodedSvg(plan, 640);
      expect(ex).toContain('<svg');
      expect(ex).not.toMatch(/NaN|Infinity/);
      for (const sh of plan.sheets) {
        const front = sideSvg(plan, sh.front, { width: 300, showFoldLines: true, lines: innerLines(plan, sh.index, false) });
        expect(front).not.toMatch(/NaN|Infinity/);
        if (sh.back) expect(sideSvg(plan, sh.back, { width: 300, showFoldLines: true, lines: innerLines(plan, sh.index, true) })).not.toMatch(/NaN|Infinity/);
      }
    }
  });

  it('names real sheets and pages in the saddle steps', () => {
    const { plan, prod } = samplePlan('saddle');
    const steps = guideSteps(prod, plan);
    expect(steps.find((s) => s.kind === 'print')!.text).toContain(`Print ${plan.sheets.length} sheets on both sides`);
    expect(steps.find((s) => s.kind === 'nest')!.text).toContain(`sheet ${plan.sheets.length} in the centre`);
  });

  it('writes a self-contained offline assembly guide', () => {
    const { plan, prod } = samplePlan('japanese-fold');
    const page = plan.forms[0].front.find((s) => s.kind === 'page')!;
    const format: AlbumFormat = { presetId: null, widthMm: page.w, heightMm: page.h, binding: 'spreads', bleedMm: 3, safeMm: 5, marginMm: 10, gapMm: 4, exportDpi: 300, spineMm: 0 };
    const project = { ...createProject('Summer & sea', format, 16), production: prod };
    const html = assemblyGuideHtml(project, plan);
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('Summer &amp; sea');
    expect(html).not.toMatch(/<script|https?:\/\/(?!www\.w3\.org)/);
    const steps = guideSteps(prod, plan);
    expect(html.match(/class="step"/g)).toHaveLength(steps.length);
    expect(html.match(/class="sheet"/g)).toHaveLength(plan.sheets.length);
    expect(html).not.toContain(EM_DASH);
  });
});
