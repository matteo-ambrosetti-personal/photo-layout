import { foldLossMm } from '../model/foldShift';
import type { BookDoc, Design, PaperSort, PrintSheet, Slot } from './types';

/**
 * Paper has thickness, so a fold that goes round other layers uses some of the page. A page whose
 * spine fold wraps n layers of paper t mm thick gives a = π/4 · (n + 1) · t to the bend: half of a
 * half circle that runs along the middle of the paper. What was drawn u mm from the fold is then
 * seen u − a mm from the spine. The outer pages give the most, so the inner ones stick out.
 *
 * The correction moves each page's content away from the spine:
 * - Trimmed books (a stack cut flush): by a − A/2, where A is the outermost page's a. Every picture
 *   then sits at the same distance from the spine, and in the middle of the trimmed cover.
 * - Books that keep their edges: by (a − f)/2, where f is what a fold at the open edge takes. Each
 *   picture sits in the middle of what is seen of its own page.
 * - One photo across two separate sheets: by a, so its halves meet where the pages meet. When both
 *   pages are side by side on the paper it is already whole and does not move.
 * Books held along the side (`gutterMm`) have no folds round each other: there the content moves clear
 * of the binding instead.
 */
export interface Shift {
  /** How far the page's content moves, in mm to the right as the page is read. */
  page: number;
  /** The same for a photo that runs across this page and its neighbour. */
  across: number;
}

export const NO_SHIFT: Shift = { page: 0, across: 0 };

const besideOnPaper = (a: Slot, b: Slot) => Math.abs(a.y - b.y) < 0.01 && Math.abs(Math.abs(a.x - b.x) - a.w) < 0.01;

/** Whether two pages are printed side by side, with only a fold between them. */
function joined(sheets: PrintSheet[], a: number, b: number): boolean {
  return sheets.some((s) =>
    [s.front, s.back].some((side) => {
      const x = side?.slots.find((q) => q.page === a);
      const y = side?.slots.find((q) => q.page === b);
      return !!x && !!y && besideOnPaper(x, y);
    }),
  );
}

export function shiftsOf(design: Design, doc: Pick<BookDoc, 'compensate' | 'paperMm' | 'count'>, sheets: PrintSheet[], partner: (page: number) => number): (page: number) => Shift {
  const held = design.gutterMm ?? 0;
  // Clear of the binding: half of what it hides, so each picture is centred on what is seen.
  if (held) return (page) => (page < 1 ? NO_SHIFT : { page: ((page % 2 ? 1 : -1) * held) / 2, across: (page % 2 ? 1 : -1) * held });
  const folds = design.folds?.(doc.count);
  if (!folds || !doc.compensate) return () => NO_SHIFT;
  const loss = (layers: number | null) => (layers === null ? 0 : foldLossMm(layers, doc.paperMm));
  const most = Math.max(...folds.pages.map((p) => loss(p.spine)));
  return (page) => {
    const f = folds.pages[page - 1];
    if (!f) return NO_SHIFT;
    const a = loss(f.spine);
    // Odd pages are right-hand pages: their spine is on the left, so away from it is to the right.
    const out = page % 2 ? 1 : -1;
    return { page: out * (folds.trimmed ? a - most / 2 : (a - loss(f.open)) / 2), across: joined(sheets, page, partner(page)) ? 0 : out * a };
  };
}

/**
 * How thick a sheet is for its weight, in mm for each g/m². Smooth coatings are denser than plain paper, cotton is
 * looser. These are typical values (80 g/m² copy paper is 0.10 mm); a given paper can be a tenth more or less.
 */
const MM_PER_GSM: Record<PaperSort, number> = { plain: 0.00125, photo: 0.001, art: 0.00138 };
export const thicknessOf = (gsm: number, sort: PaperSort) => Math.round(gsm * MM_PER_GSM[sort] * 1000) / 1000;

/** How far the innermost pages stick out past the cover before trimming, in mm. */
export function creepOf(design: Design, doc: Pick<BookDoc, 'paperMm' | 'count'>): number {
  const spine = design.folds?.(doc.count).pages.map((p) => foldLossMm(p.spine, doc.paperMm)) ?? [0];
  return Math.max(...spine) - Math.min(...spine);
}
