import { describe, expect, it } from 'vitest';
import { photobook } from '../../books/photobook/kind';
import { fitPages, newDoc, planOf } from '../../src/studio/book';
import { risksOf } from '../../src/studio/risks';
import type { BookDoc } from '../../src/studio/types';

const risks = (design: string, over: Partial<BookDoc> = {}) => {
  const count = photobook.designs.find((d) => d.id === design)!.pages.start;
  const doc = { ...newDoc(photobook), design, count, pages: fitPages([], count), ...over };
  return Object.fromEntries(risksOf(planOf(photobook, doc), doc).map((r) => [r.id, r]));
};

describe('what can go wrong', () => {
  it('says what a mini zine needs, and what is taken care of', () => {
    const now = risks('mini-8');
    expect(now.creep).toMatchObject({ state: 'solved', figure: '0.5 mm' });
    expect(now.creases).toMatchObject({ state: 'watch', fix: 'foldFront' });
    expect(risks('mini-8', { foldFront: true }).creases.state).toBe('solved');
    expect(risks('mini-8', { compensate: false }).creep).toMatchObject({ state: 'watch', fix: 'compensate' });
    expect(now).not.toHaveProperty('printer');
    expect(now).not.toHaveProperty('ties');
    expect(now).toHaveProperty('scale');
  });

  it('asks for the printer to be measured only when the back is printed', () => {
    expect(risks('booklet').printer.state).toBe('watch');
    expect(risks('booklet', { backShift: { x: 0.6, y: -0.8 } }).printer).toMatchObject({ state: 'solved', figure: '1.0 mm' });
  });

  it('warns of heavy paper, of pages tied at the head, and of photos to the edge', () => {
    expect(risks('mini-8')).not.toHaveProperty('crack');
    expect(risks('mini-8', { paperGsm: 200 })).toHaveProperty('crack');
    expect(risks('quarto-8').ties.text).toContain('trim');
    expect(risks('mini-8', { border: 0 })).toHaveProperty('edge');
  });
});
