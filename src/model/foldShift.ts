import { ZINE_GRIDS } from '../export/imposition';
import type { Production, TechniqueId } from './types';

/**
 * Where a one-sheet zine's pages lose paper when it is folded, and how far to move each
 * page so its picture sits in the middle of what you see.
 *
 * A fold that wraps other layers uses paper to go round them: the outer layer's bend is a
 * half circle about as wide as the stack inside it, and each of the two pages it joins
 * loses about a quarter of that circle (π/4 × (layers inside + 1) × paper thickness) from its
 * flat face. A page that loses more on one side than the other looks off-centre: moving
 * its content half the difference towards the other side puts it back in the middle.
 *
 * For 80 gsm office paper (0.1 mm) this is well under a millimetre. Folding by hand usually
 * adds more, which is why the test sheet measures the real shift.
 */

/** For each page of the zine: the layers a fold wraps on its spine and fore-edge sides (null = a cut or sheet edge). */
type Edges = Record<number, { spine: number | null; fore: number | null }>;

const FOLDS: Partial<Record<TechniqueId, Edges>> = {
  // 8-page mini zine, layers front to back: 1, 2, 3, 4, 5, 6, 7, 8. The cover fold (1 with 8)
  // wraps the six inner layers; 2|3, 4|5 and 6|7 are spreads joined at the spine by tight
  // folds; 3|4 and 7|8 are loops folded at the fore-edge; 1|2 and 5|6 are joined at head and
  // foot by the long fold, so their fore-edges are the sheet's cut edges.
  'mini-zine-8': {
    1: { spine: 6, fore: null },
    2: { spine: 0, fore: null },
    3: { spine: 0, fore: 0 },
    4: { spine: 0, fore: 0 },
    5: { spine: 0, fore: null },
    6: { spine: 0, fore: null },
    7: { spine: 0, fore: 0 },
    8: { spine: 6, fore: 0 },
  },
};

/** Paper a fold takes from each of the two pages it joins (mm). */
export const foldLossMm = (layersInside: number, caliperMm: number): number => (Math.PI / 4) * (layersInside + 1) * caliperMm;

/** True when the app can estimate the page shift of this zine from the paper. */
export const canEstimateShift = (id: TechniqueId): boolean => !!FOLDS[id];

/**
 * The shift that centres each page once folded, from the paper thickness (mm, positive = right
 * as the page is read), or null when the app has no model of this zine's folds.
 * Page 1 is a right-hand page (spine on its left): odd pages have the spine on the left.
 */
export function estimatePageShift(id: TechniqueId, caliperMm: number): Record<number, number> | null {
  const folds = FOLDS[id];
  if (!folds) return null;
  const out: Record<number, number> = {};
  for (const [k, e] of Object.entries(folds)) {
    const page = Number(k);
    const spine = e.spine === null ? 0 : foldLossMm(e.spine, caliperMm);
    const fore = e.fore === null ? 0 : foldLossMm(e.fore, caliperMm);
    const towardsFore = (spine - fore) / 2;
    out[page] = round(page % 2 ? towardsFore : -towardsFore);
  }
  return out;
}

/**
 * From the test sheet: the millimetres of ruler still visible between the frame and the
 * page edge on the left and on the right (as the folded page is read). Moving the page half
 * the difference towards the side with more room centres it.
 */
export const shiftFromRulers = (leftMm: number, rightMm: number): number => round((rightMm - leftMm) / 2);

/**
 * Moves the right half of the sheet (as printed) right and the left half left by `mm`, or
 * the other way for a negative value: the halves move apart from the sheet's middle.
 */
export function halvesApart(id: TechniqueId, mm: number): Record<number, number> {
  const grid = ZINE_GRIDS[id as keyof typeof ZINE_GRIDS];
  const out: Record<number, number> = {};
  if (!grid) return out;
  for (const g of [grid.front, grid.back])
    g?.forEach((row) =>
      row.forEach(([page, rotation], c) => {
        const onSheet = c >= row.length / 2 ? mm : -mm;
        out[page] = round(rotation === 180 ? -onSheet : onSheet);
      }),
    );
  return out;
}

/** The pages on the right half of the printed sheet (front), in reading order. */
export function rightHalfPages(id: TechniqueId): number[] {
  const grid = ZINE_GRIDS[id as keyof typeof ZINE_GRIDS];
  if (!grid) return [];
  return grid.front.flatMap((row) => row.filter((_, c) => c >= row.length / 2).map(([p]) => p)).sort((a, b) => a - b);
}

/** The page shifts set for this album, with 0 for pages not set. */
export function pageShifts(prod: Production, pages: number): number[] {
  return Array.from({ length: pages }, (_, i) => prod.pageShiftMm?.[i + 1] ?? 0);
}

const round = (v: number) => Math.round(v * 100) / 100 || 0;
