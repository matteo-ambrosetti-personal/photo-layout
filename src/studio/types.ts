import type { FoldPlan } from './folding';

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
  | { kind: 'join' }
  | { kind: 'stack' }
  | { kind: 'sew' }
  | { kind: 'book' };

export interface Step {
  text: string;
  art: StepArt;
}

export interface Design {
  id: string;
  /** The heading it is listed under. Designs of a group are listed together. */
  group: string;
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
  /** How much of each page the binding hides beside the spine, in mm. The pictures move clear of it. */
  gutterMm?: number;
  pageSize(sheet: Size): Size;
  sheets(sheet: Size, pages: number): PrintSheet[];
  /** What the folds wrap, to correct for the paper's thickness. Leave out when no fold wraps others. */
  folds?(pages: number): Folds;
  steps(pages: number): Step[];
  /** The same, movement by movement, to follow on a model. */
  folding?(pages: number): FoldPlan;
}

export interface Folds {
  /** The finished book is trimmed along its open side. */
  trimmed: boolean;
  /** For each page, how many layers of paper lie inside the fold at its spine, and at its open side (null: a cut edge). */
  pages: { spine: number | null; open: number | null }[];
}

export interface BookKind {
  /** Also names the saved work in the browser, so it must never change. */
  id: string;
  name: string;
  /** What one of these is called in a sentence, e.g. "book". */
  noun: string;
  designs: Design[];
}

/** A place for a photo on a page, and how the photo sits in it. */
export interface PhotoFrame {
  photo: string | null;
  /** Fill the frame, cropped if needed, or show the whole photo inside it. */
  fit: 'cover' | 'contain';
  zoom: number;
  cx: number;
  cy: number;
  turn: 0 | 90 | 180 | 270;
  /** Its own colours, black and white, or one ink on white. */
  tone: 'colour' | 'mono' | 'ink';
  ink: string;
}

export type Pen = 'highlighter' | 'marker' | 'comic' | 'dots' | 'zigzag' | 'coil' | 'stitches' | 'zip' | 'tear' | 'vine' | 'ants' | 'heartbeat' | 'stave' | 'negative' | 'lightning' | 'smoke' | 'splash' | 'shatter' | 'glitch' | 'melt' | 'drops';

/** A line drawn by hand. Points are parts of the page's width and height. */
export interface Mark {
  kind: 'mark';
  id: string;
  /** `colour` brings back the colours of the photos under it; `words` is written along the line. */
  pen: Pen | 'colour' | 'words';
  color: string;
  /** Percent of the page's short side, or points for words. */
  size: number;
  /** 1 covers what is underneath. Without it, the pen's own. */
  opacity?: number;
  points: [number, number][];
  text?: string;
  /** What makes this line come out unlike any other of the same pen. */
  seed?: string;
}

/** Words to find with a magnifier. x and y are their top left corner. */
export interface Tiny {
  kind: 'tiny';
  id: string;
  text: string;
  x: number;
  y: number;
  pt: number;
  color: string;
}

/** Words hidden in a pattern, that stand out through a red film. x and y are the middle, `size` the width as a percentage of the page's. */
export interface Secret {
  kind: 'secret';
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
}

export type Extra = Mark | Tiny | Secret;
export type PaperSort = 'plain' | 'photo' | 'art';
export type FilmKind = 'tree' | 'moon' | 'shutter' | 'jelly' | 'flock' | 'ink' | 'butterfly';

/**
 * A little film played by flicking through the pages, in the same place on each of them. `x` is measured from the
 * outer edge and `y` from the top, as parts of the page, to the middle of the picture; `size` is its height in percent
 * of the page's short side. Without a colour it looks pressed into the page.
 */
export interface Film {
  kind: FilmKind;
  x: number;
  y: number;
  size: number;
  opacity: number;
  color: string | null;
  /** What makes this one grow, fly or fall unlike any other. */
  seed: string;
}

export type Side = 'top' | 'bottom' | 'left' | 'right';

/** What the person put on one page. */
export interface PageContent {
  /** At least as many as the layout shows. Photos past the end wait for a layout with more places. */
  frames: PhotoFrame[];
  /** How many photos and where: a template of src/studio/layouts.ts. */
  layout: string;
  /** The photos reach the page's edges, whatever the border. */
  bleed: boolean;
  /** The frame whose photo runs over this page and the one beside it, or null. */
  across: number | null;
  /** Colour of the page, or null for the book's. */
  background: string | null;
  /** Words, on the inner pages. The front and back have a CoverLook instead. */
  text: string;
  /** Font family, or null for the book's. */
  font: string | null;
  /** Size of the words: 1 is a caption, 2 a title. It follows the page size. */
  scale: number;
  bold: boolean;
  italic: boolean;
  align: 'left' | 'center' | 'right';
  /** Where the words sit in their space. Null picks for you. */
  valign: 'top' | 'middle' | 'bottom' | null;
  /** Beside the photos, which make room, on top of them, or in the empty places the layout leaves. */
  place: 'below' | 'over' | 'gaps';
  /** Which side of the photos the words are on, when they are beside them. */
  side: Side;
  /** Words for the second and later empty places of the layout. The first one has `text`. */
  more: string[];
  /** Share of the page kept for words beside the photos, in percent; 0 takes what the words need. */
  room: number;
  /** Null picks white or black, whichever reads best. */
  color: string | null;
  /** Drawn lines, tiny words and secrets, the last one on top. */
  extras: Extra[];
}

export type CoverField = 'title' | 'subtitle' | 'author' | 'date' | 'issue' | 'copies' | 'about' | 'link';
export type CoverStyle = 'middle' | 'top' | 'label' | 'band' | 'frame' | 'side' | 'bottom' | 'giant' | 'stacked' | 'masthead' | 'split' | 'column' | 'rules' | 'corners' | 'ticket' | 'tall';

/** How the front or the back is dressed. What it says is in the book's `info`, typed once for both. */
export interface CoverLook {
  style: CoverStyle;
  show: CoverField[];
  font: string | null;
  scale: number;
  color: string | null;
  /** Colour of the band, label, strip or frame. */
  accent: string;
}

/** Automatic numbers: one per page, or one per picture. */
export interface Numbers {
  on: 'off' | 'page' | 'photo';
  /** Outside is away from the spine, so it changes side from page to page. */
  h: 'outside' | 'centre' | 'inside';
  /** From the top of the page, 0, to the bottom, 1. */
  y: number;
  scale: number;
  color: string | null;
  /** Number the front and back too. */
  covers: boolean;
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
  version: 5;
  design: string;
  /** A size from the list, or 'custom'. */
  paper: string;
  /** The paper's sides in mm when it is not in the list. */
  custom: Size;
  /** Pages in the book; the list below may be longer after switching to a shorter design. */
  count: number;
  /** Empty edge around the photos, and the space between photos on the same page. */
  border: number;
  gap: number;
  /** What those two are measured in: percent of the page's short side, or millimetres that stay the same on any paper. */
  edgeUnit: '%' | 'mm';
  background: string;
  /** The paper as its packet names it: its weight in g/m² and what sort it is. */
  paperGsm: number;
  paperSort: PaperSort;
  /** Its thickness in mm, worked out from those two unless it was measured, and whether pages are moved to make up for it. */
  paperMm: number;
  compensate: boolean;
  /** Print the folding lines on the front, and on the back, of the sheet. */
  foldFront: boolean;
  foldBack: boolean;
  /** Where the printer puts the back, read on its test sheet in mm: to the right and down as seen from the front. */
  backShift: { x: number; y: number };
  poster: boolean;
  font: string;
  info: Record<CoverField, string>;
  /** The edition line leaves a blank, to number each copy by hand. */
  byHand: boolean;
  front: CoverLook;
  back: CoverLook;
  numbers: Numbers;
  /** One film on the right-hand pages, played from the front, and one on the left-hand ones, played from the back. */
  films: { odd: Film | null; even: Film | null };
  pages: PageContent[];
  posterPage: PageContent;
  photos: PhotoInfo[];
}
