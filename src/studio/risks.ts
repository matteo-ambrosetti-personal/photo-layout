import type { Plan } from './book';
import { creasesOf, springBack, type FoldPlan } from './folding';
import { edgeMm } from './pageArt';
import { creepOf } from './thickness';
import type { BookDoc } from './types';

/** Something that keeps a book from coming out aligned, how much it does with this paper, and what is done about it. */
export interface Risk {
  id: 'creep' | 'creases' | 'printer' | 'scale' | 'ties' | 'crack' | 'spring' | 'edge';
  /** `solved`: the print makes up for it. `watch`: it is up to the hands or the printer. */
  state: 'solved' | 'watch';
  figure: string;
  title: string;
  text: string;
  /** What a press turns on to deal with it. */
  fix?: 'compensate' | 'foldFront';
}

const mm = (v: number) => `${v < 0.095 ? v.toFixed(2) : v.toFixed(1)} mm`;
/** What careful hands are off by when they line up two edges of paper. */
const HAND_MM = 0.5;

/** How far the furthest fold line is from where equal pages would put it, in mm. */
export function creaseShift(plan: Plan, doc: BookDoc): number {
  const { design, sheet } = plan;
  const found = creasesOf(design, doc.count, sheet, design.sheets(sheet, doc.count), doc.paperMm);
  if (!found) return 0;
  return Math.max(...found.at.flatMap((row) => row.map((x, i) => Math.abs(x - (i * sheet.w) / (row.length - 1)))));
}

/** Layers of paper that go round the outside of the last fold, and whether an earlier fold holds them together at the head. */
function lastFold(plan: FoldPlan, sheets: number) {
  const folds = plan.steps.flatMap((s) => s.moves).flatMap((m) => (m.kind === 'fold' ? [m] : []));
  const panels = Array.from({ length: sheets * plan.rows * plan.cols }, (_, i) => ({ sheet: Math.floor(i / (plan.rows * plan.cols)), row: Math.floor(i / plan.cols) % plan.rows, col: i % plan.cols }));
  const last = folds[folds.length - 1];
  const layers = last ? panels.filter(last.bends).length / 2 : 1;
  const head = folds.findIndex((m) => m.axis === 'y' && panels.every(m.bends));
  return { layers, tied: head >= 0 && head < folds.length - 1 };
}

export function risksOf(plan: Plan, doc: BookDoc): Risk[] {
  const { design, sheets } = plan;
  const out: Risk[] = [];
  const fold = design.folding?.(doc.count);
  const trims = !!fold?.steps.some((s) => s.moves.some((m) => m.kind === 'trim'));
  const creep = creepOf(design, doc);
  const state = doc.compensate ? 'solved' : 'watch';
  if (creep > 0.05) out.push({ id: 'creep', state, figure: mm(creep), title: 'Pages that go round others look narrower', text: doc.compensate ? 'The pictures are moved to make up for it.' : 'Press to move the pictures and the folds.', fix: doc.compensate ? undefined : 'compensate' });
  const moved = creaseShift(plan, doc);
  if (moved > 0.05) out.push({ id: 'creases', state: doc.compensate && doc.foldFront ? 'solved' : 'watch', figure: mm(moved), title: 'The folds are not at equal distances', text: !doc.compensate ? 'Folded in equal parts, the inner pages press against the spine and stick out.' : doc.foldFront ? 'Fold along the printed lines, not edge to edge.' : 'Fold along the lines instead of edge to edge. Press to print them on the front.', fix: doc.compensate && !doc.foldFront ? 'foldFront' : undefined });
  if (sheets.some((s) => s.back)) {
    const set = doc.backShift.x || doc.backShift.y;
    out.push({ id: 'printer', state: set ? 'solved' : 'watch', figure: set ? mm(Math.hypot(doc.backShift.x, doc.backShift.y)) : '± 1 mm', title: 'Printers put the back a little off the front', text: set ? 'The back is moved by what you measured.' : 'Print the test sheet under Printer once, and type in what you read.' });
  }
  if (fold) {
    const { layers, tied } = lastFold(fold, sheets.length);
    if (tied) out.push({ id: 'ties', state: 'watch', figure: mm(Math.PI * doc.paperMm), title: 'The fold at the top holds the pages together', text: `The inner paper is this much too long there, so it waves a little near the corner${trims ? ' until you trim the top' : '. Thinner paper waves less'}.` });
    if (doc.paperGsm >= 160 || (doc.paperSort === 'photo' && doc.paperGsm >= 130)) out.push({ id: 'crack', state: 'watch', figure: `${doc.paperGsm} g/m²`, title: 'Heavy paper cracks at the fold', text: 'Press each line first with a ruler and an empty ballpoint, and fold away from the groove. Choose sheets with the grain along the spine.' });
    const opens = (springBack(Math.max(0, layers - 1), doc.paperSort) * 180) / Math.PI;
    out.push({ id: 'spring', state: 'watch', figure: `${Math.round(opens)}°`, title: 'It springs open when you let go', text: 'An estimate. Rub the folds with the back of a spoon and leave the book under a weight for a night.' });
  }
  if (sheets.length === 1 && edgeMm(doc, 'border', plan.page) < 2 * HAND_MM) out.push({ id: 'edge', state: 'watch', figure: `± ${HAND_MM} mm`, title: 'Photos that reach the fold show every slip', text: 'Where hands are half a millimetre off, a thin strip of the next page shows. A border of 2 mm or more hides it.' });
  out.push({ id: 'scale', state: 'watch', figure: '100%', title: 'Print at actual size', text: '“Fit to page” makes everything a few percent smaller, and the folds no longer match.' });
  return out;
}
