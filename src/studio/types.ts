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
  steps(pages: number): Step[];
}

export interface BookKind {
  /** Also names the saved work in the browser, so it must never change. */
  id: string;
  name: string;
  /** What one of these is called in a sentence, e.g. "zine". */
  noun: string;
  designs: Design[];
}

export type TextSize = 's' | 'm' | 'l';

/** What the person put on one page. */
export interface PageContent {
  photo: string | null;
  fit: 'cover' | 'contain';
  zoom: number;
  cx: number;
  cy: number;
  turn: 0 | 90 | 180 | 270;
  /** The photo runs across this page and the one beside it. */
  wide: boolean;
  text: string;
  size: TextSize;
  place: 'below' | 'over';
  ink: 'light' | 'dark';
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
  version: 1;
  design: string;
  paper: string;
  /** Pages in the book; the list below may be longer after switching to a shorter design. */
  count: number;
  border: boolean;
  poster: boolean;
  font: string;
  title: string;
  pages: PageContent[];
  posterPage: PageContent;
  photos: PhotoInfo[];
}
