import { describe, expect, it } from 'vitest';
import { createProject } from '../../src/model/ops';
import { makeFormat, presetById } from '../../src/model/formats';
import { withTechnique } from '../../src/model/production';
import { plannedFiles } from '../../src/export/plannedFiles';

const lab = () => createProject('Summer 2026', makeFormat(presetById('sq-30')!, 'spreads'), 4);
const all = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('plannedFiles', () => {
  it('names the PDF of a lab album and the JPEG per spread', () => {
    const p = lab();
    expect(plannedFiles(p, 'pdf', all(4))).toEqual({ files: ['Summer 2026.pdf'], zip: 'Summer 2026' });
    expect(plannedFiles(p, 'proof', all(4)).files).toEqual(['Summer 2026-proof.pdf']);
    const jpeg = plannedFiles(p, 'jpeg', [1, 2]);
    expect(jpeg.files).toEqual([]);
    expect(jpeg.each?.count).toBe(2);
    expect(jpeg.each?.example).toMatch(/^spread-02_pages-\d{3}-\d{3}\.jpg$/);
    expect(plannedFiles(p, 'manifest', []).files).toEqual(['Summer 2026-layout.json', 'Summer 2026-layout.csv']);
    expect(plannedFiles(p, 'archive', []).files).toEqual(['Summer 2026.album']);
  });

  it('lists the printed sheets, and splits fronts and backs when you turn the paper by hand', () => {
    const p = lab();
    p.format = makeFormat(presetById('sq-30')!, 'single');
    p.production = { ...withTechnique(p.production, 'saddle'), sides: 'double', duplex: 'printer' };
    expect(plannedFiles(p, 'imposed', []).files).toEqual(['Summer 2026-sheets.pdf', 'PRINT-INSTRUCTIONS.txt', 'assembly-guide.html']);
    p.production = { ...p.production, duplex: 'manual' };
    expect(plannedFiles(p, 'imposed', []).files.slice(0, 2)).toEqual(['Summer 2026-sheets-1-fronts.pdf', 'Summer 2026-sheets-2-backs.pdf']);
    expect(plannedFiles(p, 'dummy', []).files).toEqual(['Summer 2026-dummy-1-fronts.pdf', 'Summer 2026-dummy-2-backs.pdf', 'PRINT-INSTRUCTIONS-dummy.txt']);
    expect(plannedFiles(p, 'pages', []).files).toEqual(['Summer 2026-pages.pdf', 'PRINT-INSTRUCTIONS.txt']);
  });

  it('adds the page shift test to the test sheets of a one-sheet zine', () => {
    const p = lab();
    p.production = withTechnique(p.production, 'mini-zine-8');
    expect(plannedFiles(p, 'templates', []).files).toEqual(['Summer 2026-templates.pdf', 'Summer 2026-page-shift-test.pdf']);
    p.production = withTechnique(p.production, 'saddle');
    expect(plannedFiles(p, 'templates', []).files).toEqual(['Summer 2026-templates.pdf']);
  });
});
