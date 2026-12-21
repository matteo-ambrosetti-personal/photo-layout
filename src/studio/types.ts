/**
 * The contract between the two halves of a book maker.
 *
 * - The fixed half (src/studio) brings photos in, keeps the work, shows and edits pages, and writes
 *   the print files. It knows nothing about any particular book.
 * - The flexible half (books/<name>) is a BookKind: a list of designs. A design says how big its
 *   pages are, where each page sits on the printed sheets, and how the sheet becomes a book.
 */

export interface Size {
  w: number;
  h: number;
}

/** Where one page is printed on a sheet, in mm from the top left corner. Page 0 is the poster. */
export interface Slot extends Size {
  page: number;
  x: number;
  y: number;
  /** Printed upside down. */
  turned: boolean;
}

export interface SheetLine {
  kind: 'cut' | 'fold';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PrintSide {
  slots: Slot[];
  lines: SheetLine[];
}

/** A sheet of paper. The back is described as seen after turning the sheet over left to right. */
export interface PrintSheet {
  front: PrintSide;
  back: PrintSide | null;
}

export interface Paper extends Size {
  id: string;
  name: string;
}

/** A small drawing for a step of the folding guide. Grid lines are in cells. */
export type StepArt =
  | { kind: 'grid'; cols: number; rows: number; portrait?: boolean; lines: { kind: 'fold' | 'crease' | 'cut'; from: [number, number]; to: [number, number] }[]; mark?: [number, number] }
  | { kind: 'plus' }
  | { kind: 'zigzag' }
  | { kind: 'nest' }
  | { kind: 'staple' }
  | { kind: 'book' };

export interface Step {
  text: string;
  art: StepArt;
}

export interface Design {
  id: string;
  name: string;
  /** One short line: what you get. */
  summary: string;
  /** What you need besides a printer. */
  needs: string;
  /** Page count: fixed when min equals max. */
  pages: { min: number; max: number; step: number; start: number };
  /** The back of the sheet stays hidden, so it can carry one large photo. */
  posterBack: boolean;
  /** Printed on both sides even without a poster. */
  twoSided: boolean;
  /** How the paper is held: pages are laid out on the sheet this way round. */
  orientation: 'landscape' | 'portrait';
  pageSize(sheet: Size): Size;
  sheets(sheet: Size, pages: number): PrintSheet[];
  /** What the folds wrap, to correct for the paper's thickness. Leave out when no fold wraps others. */
  folds?(pages: number): Folds;
  steps(pages: number): Step[];
}

export interface Folds {
  /** The finished book is trimmed along its open side. */
  trimmed: boolean;
  /** For each page, how many layers of paper lie inside the fold at its spine, and at its open side (null: a cut edge). */
  pages: { spine: number; open: number | null }[];
}

export interface BookKind {
  /** Also names the saved work in the browser, so it must never change. */
  id: string;
  name: string;
  /** What one of these is called in a sentence, e.g. "zine". */
  noun: string;
  designs: Design[];
}

/**
 * - cover: the photo fills the space inside the border, cropped if needed
 * - contain: all of the photo shows inside the border
 * - full: the photo fills the page to its edges, whatever the border
 */
export type Fit = 'cover' | 'contain' | 'full';

/** What the person put on one page. */
export interface PageContent {
  photo: string | null;
  fit: Fit;
  zoom: number;
  cx: number;
  cy: number;
  turn: 0 | 90 | 180 | 270;
  /** The photo runs across this page and the one beside it. */
  wide: boolean;
  /** Colour of the page, or null for the book's. */
  background: string | null;
  text: string;
  /** Font family, or null for the book's. */
  font: string | null;
  /** Size of the words: 1 is a caption, 2 a title. It follows the page size. */
  scale: number;
  bold: boolean;
  italic: boolean;
  align: 'left' | 'center' | 'right';
  /** Null puts captions at the bottom, titles and pages of words in the middle. */
  valign: 'top' | 'middle' | 'bottom' | null;
  /** Beside the photo, which makes room, or on top of it. */
  place: 'below' | 'over';
  /** Null picks white or black, whichever reads best. */
  color: string | null;
}

export interface PhotoInfo {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Name, size and date of the file, to notice the same photo added twice. */
  key: string;
}

export interface BookDoc {
  version: 2;
  design: string;
  paper: string;
  /** Pages in the book; the list below may be longer after switching to a shorter design. */
  count: number;
  /** Empty edge around the photos, as a percentage of the page's short side. */
  border: number;
  background: string;
  /** Thickness of the paper in mm, and whether pages are moved to make up for it. */
  paperMm: number;
  compensate: boolean;
  /** Print the folding lines on the front, and on the back, of the sheet. */
  foldFront: boolean;
  foldBack: boolean;
  poster: boolean;
  font: string;
  title: string;
  pages: PageContent[];
  posterPage: PageContent;
  photos: PhotoInfo[];
}
