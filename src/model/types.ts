// Core document model. Everything in a Project is plain JSON so it can be
// autosaved to IndexedDB, kept in the undo history and written into a
// .album archive. Geometry inside regions is normalised (0..1) so a layout
// adapts when the album format changes.

export type Id = string;
export type Units = 'mm' | 'in';
export type Binding = 'single' | 'spreads';

export const SCHEMA_VERSION = 3;

export interface AlbumFormat {
  presetId: string | null;
  /** Trim size of ONE page. A spread is twice as wide. */
  widthMm: number;
  heightMm: number;
  binding: Binding;
  bleedMm: number;
  safeMm: number;
  marginMm: number;
  gapMm: number;
  exportDpi: number;
  /** Spine width used by the cover sheet. */
  spineMm: number;
}

/** Normalised rectangle (0..1) relative to the region it belongs to. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Tone = 'colour' | 'bw-neutral' | 'bw-contrast' | 'sepia';
export type Rotation = 0 | 90 | 180 | 270;

export interface Placement {
  photoId: Id;
  /** 1 = the image exactly covers (or fits) the frame. */
  zoom: number;
  /** Centre of the visible window in normalised displayed-image coordinates. */
  cx: number;
  cy: number;
  rotation: Rotation;
  flipH: boolean;
  fit: 'cover' | 'contain';
  tone: Tone;
  /** CSS-filter style multipliers, 1 = unchanged. */
  brightness: number;
  contrast: number;
  saturation: number;
}

export interface Frame {
  id: Id;
  rect: Rect;
  placement: Placement | null;
  /** A border drawn inside the edge of the photo. */
  border?: FrameBorder | null;
}

export interface FrameBorder {
  widthPt: number;
  color: string;
}

/** A two-colour gradient that fills a region instead of its plain background colour. */
export interface Gradient {
  type: 'linear' | 'radial';
  from: string;
  to: string;
  /** Linear only: CSS degrees, 0 = towards the top, 90 = towards the right, 180 = downwards. */
  angle: number;
}

export type ShapeKind = 'line' | 'box';
export type Dash = 'solid' | 'dashed' | 'dotted';

/**
 * A line or a box drawn on a page. Rect is normalised to the region; a line runs from (x, y) to
 * (x + w, y + h), so its w and h may be negative.
 */
export interface Shape {
  id: Id;
  kind: ShapeKind;
  rect: Rect;
  stroke: string;
  /** Line thickness in points; 0 draws no outline (a filled box). */
  strokePt: number;
  dash: Dash;
  /** Box only: fill colour, or null for an outline. */
  fill: string | null;
}

export interface TextBox {
  id: Id;
  rect: Rect;
  text: string;
  fontFamily: string;
  /** Where the font comes from: bundled with the app (default) or installed on the computer. */
  fontSource?: 'bundled' | 'local';
  fontSizePt: number;
  color: string;
  align: 'left' | 'center' | 'right';
  /** Where the lines sit in the box; missing means top (texts made before 0.5). */
  valign?: 'top' | 'middle' | 'bottom';
  weight: 400 | 700;
  italic: boolean;
  /** 0 normal, 90 / -90 for spine text. */
  rotation: 0 | 90 | -90;
}

export type RegionSide = 'full' | 'left' | 'right' | 'back' | 'spine' | 'front';

export interface Region {
  id: Id;
  side: RegionSide;
  /** Template id, or null when the frames were edited by hand. */
  templateId: string | null;
  frames: Frame[];
  texts: TextBox[];
  /** Lines and boxes, drawn above the photos and below the text. */
  shapes: Shape[];
  background: string;
  /** When set, a gradient replaces the plain background colour. */
  fill?: Gradient | null;
  /** Per-region overrides of the album margin and gap. */
  marginMm: number | null;
  gapMm: number | null;
}

export interface Sheet {
  id: Id;
  kind: 'page' | 'cover';
  regions: Region[];
}

export interface ProjectSettings {
  proxyLongEdge: number;
  units: Units;
  /** Suffixes stripped when matching developed files to RAW originals. */
  developedSuffixes: string[];
  showGuides: boolean;
}

export interface Project {
  schemaVersion: number;
  id: Id;
  name: string;
  createdAt: number;
  updatedAt: number;
  format: AlbumFormat;
  sheets: Sheet[];
  settings: ProjectSettings;
  production: Production;
  /** The album's colours, offered next to every colour field; missing means the Classic preset. */
  palette?: Palette;
}

/** A named set of colours. */
export interface Palette {
  name: string;
  colours: string[];
}

// ---------------------------------------------------------------- production (print & bind)

export type TechniqueId =
  | 'lab'
  | 'mini-zine-8'
  | 'zine-16-tslit'
  | 'zine-16-minibook'
  | 'saddle'
  | 'signatures'
  | 'stab'
  | 'screw-post'
  | 'glue'
  | 'coil'
  | 'japanese-fold'
  | 'drum-leaf'
  | 'back-to-back'
  | 'accordion'
  | 'flag-book';

export type PaperFinish = 'uncoated' | 'matte' | 'satin' | 'lustre' | 'gloss' | 'textured';
export type PaperTexture = 'none' | 'smooth' | 'felt' | 'watercolour' | 'laid' | 'fibre' | 'washi';

export interface PaperSpec {
  id: string;
  name: string;
  gsm: number;
  /** Thickness of one sheet in millimetres. */
  caliperMm: number;
  finish: PaperFinish;
  /** Colour of the paper white (hex). */
  tone: string;
  texture: PaperTexture;
  /** Which sides can be printed. */
  sides: 'one' | 'both';
  notes: string;
}

export interface SheetSize {
  presetId: string | null;
  widthMm: number;
  heightMm: number;
}

/** Page numbering: 'book' puts page 1 on a right-hand page; 'spread-first' makes the first spread pages 1-2. */
export type PageNumbering = 'book' | 'spread-first';

export interface Production {
  techniqueId: TechniqueId;
  /** Technique variant, e.g. coptic / kettle for sewn signatures, staples / pamphlet stitch for saddle. */
  variant: string | null;
  paper: PaperSpec;
  coverPaper: PaperSpec;
  sides: 'single' | 'double';
  /** Strategy when a double-sided technique is printed on one-sided paper. */
  singleSided: 'mount' | 'blank-backs';
  sheet: SheetSize;
  /** Area the printer cannot print near the sheet edges. */
  printerMarginMm: number;
  /** Extra inner margin for the binding; null uses the technique default. */
  bindingMarginMm: number | null;
  numbering: PageNumbering;
  sheetsPerSignature: number;
  creep: { mode: 'auto' | 'manual' | 'off'; manualMm: number; factor: number };
  /** 0 = automatic. */
  nUpCols: number;
  nUpRows: number;
  cutAndStack: boolean;
  /** How many copies of each folded sheet, leaf or zine to print; copies share a sheet when they fit (1 = one book). */
  copies: number;
  marks: { crop: boolean; fold: boolean; labels: boolean };
  duplex: 'printer' | 'manual';
  /** Correction applied to back sides (manual duplex), measured with the alignment test. */
  backOffsetMm: { x: number; y: number };
  reverseBacks: boolean;
  /** 1 = 100 %. */
  scale: number;
  colour: { mode: 'rgb' | 'cmyk'; profileId: string | null; intent: 'relative' | 'perceptual'; pdfx: 'x4' | 'x1a' };
  sewingStations: number;
  autoSpine: boolean;
  accordionTabMm: number;
  /** Paper preview in the editor. */
  preview: boolean;
  /**
   * One-sheet zines: how far each page's content moves sideways on the printed sheet (mm,
   * positive = to the right as the page is read), so the picture sits in the middle of the
   * folded page. Keyed by book page number. Missing before 0.6.
   */
  pageShiftMm?: Record<number, number>;
}

export type PhotoKind = 'jpeg' | 'png' | 'webp' | 'avif' | 'tiff' | 'heic' | 'raw';

/** A pointer to a file inside a linked folder (usually on the external SSD). */
export interface FileRef {
  folderId: Id;
  relativePath: string;
  fileName: string;
  size: number;
  lastModified: number;
  fingerprint: string;
  kind: PhotoKind;
  /** Pixel dimensions of the decoded, orientation-corrected image. */
  width: number;
  height: number;
}

export type PrintSource = 'original' | 'developed' | 'embedded-preview' | 'proxy-only';

/** The low-res proxy record and its mapping to the high-res file(s). */
export interface Photo {
  id: Id;
  projectId: Id;
  fileName: string;
  stem: string;
  /** Content fingerprint of the file it was imported from (low-res copies included). Missing before 0.6. */
  fingerprint?: string;
  /** Original file (null when only low-res copies were imported). */
  original: FileRef | null;
  /** Developed TIFF/JPEG linked to a RAW (or replacing any original). */
  developed: FileRef | null;
  printSource: PrintSource;
  /** Pixel size of the print source, orientation applied. */
  width: number;
  height: number;
  /** EXIF orientation of the original (1..8), used when a decoder ignores it. */
  orientation: number;
  captureDate: number | null;
  camera: string | null;
  colorProfile: string | null;
  proxyWidth: number;
  proxyHeight: number;
  rating: number;
  /** Chosen for the book in the Photos step ("Use this"). Older records lack it: see normalisePicks. */
  picked?: boolean;
  importedAt: number;
}

export interface LinkedFolder {
  id: Id;
  name: string;
  handle: FileSystemDirectoryHandle;
  addedAt: number;
}

export type LinkStatus = 'linked' | 'modified' | 'missing' | 'offline' | 'no-permission' | 'unlinked' | 'unknown';

export interface CustomLayout {
  id: Id;
  name: string;
  scope: 'page' | 'spread';
  rects: Rect[];
  createdAt: number;
}
