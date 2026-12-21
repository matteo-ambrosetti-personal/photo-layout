import { placesIn, SINGLE } from './layouts';
import { shiftsOf, type Shift } from './thickness';
import type { BookDoc, BookKind, Design, PageContent, Paper, PhotoFrame, PrintSheet, PrintSide, Size, Slot, SheetLine } from './types';

export const PAPERS: Paper[] = [
  { id: 'a4', name: 'A4', w: 297, h: 210 },
  { id: 'a3', name: 'A3', w: 420, h: 297 },
  { id: 'letter', name: 'Letter', w: 279.4, h: 215.9 },
];

export const emptyFrame = (photo: string | null = null): PhotoFrame => ({ photo, fit: 'cover', zoom: 1, cx: 0.5, cy: 0.5, turn: 0 });

export const emptyPage = (over: Partial<PageContent> = {}): PageContent => ({ frames: [emptyFrame()], layout: SINGLE, bleed: false, across: null, background: null, text: '', font: null, scale: 1, bold: false, italic: false, align: 'center', valign: null, place: 'below', room: 0, color: null, ...over });

export function newDoc(kind: BookKind): BookDoc {
  const d = kind.designs[0];
  return {
    version: 3,
    design: d.id,
    paper: 'a4',
    count: d.pages.start,
    border: 7,
    gap: 3,
    background: '#ffffff',
    paperMm: 0.1,
    compensate: true,
    foldFront: false,
    foldBack: false,
    poster: false,
    font: 'DM Sans',
    info: { title: '', subtitle: '', author: '', date: '', issue: '', copies: '', about: '', link: '' },
    byHand: false,
    front: { style: 'middle', show: ['title', 'subtitle', 'author', 'date', 'issue'], font: null, scale: 1, color: null, accent: '#f4eddf' },
    back: { style: 'middle', show: ['about', 'copies', 'link'], font: null, scale: 1, color: null, accent: '#f4eddf' },
    numbers: { on: 'off', h: 'outside', v: 'bottom', scale: 1, color: null, covers: false },
    pages: fitPages([], d.pages.start),
    posterPage: emptyPage(),
    photos: [],
  };
}

interface OldPage extends Partial<PageContent> {
  photo?: string | null;
  fit?: 'cover' | 'contain' | 'full';
  zoom?: number;
  cx?: number;
  cy?: number;
  turn?: PhotoFrame['turn'];
  wide?: boolean;
  size?: 's' | 'm' | 'l';
  ink?: 'light' | 'dark';
}

/** Opens work saved by earlier versions: one photo per page, words on the covers, an on/off border. */
export function upgrade(kind: BookKind, saved: Partial<Omit<BookDoc, 'version' | 'border' | 'pages' | 'posterPage'>> & { version: number; border?: number | boolean; pages: OldPage[]; posterPage: OldPage }): BookDoc {
  const base = newDoc(kind);
  const border = typeof saved.border === 'number' ? saved.border : saved.border === false ? 0 : 7;
  if (saved.version >= 3) return { ...base, ...(saved as BookDoc) };
  const page = ({ photo = null, fit = 'cover', zoom = 1, cx = 0.5, cy = 0.5, turn = 0, wide = false, size, ink, ...rest }: OldPage): PageContent => {
    const old = size ? { scale: { s: 0.65, m: 1, l: 2 }[size], color: ink === 'dark' && rest.place === 'over' ? '#111111' : null } : {};
    const full = fit === 'full';
    return { ...emptyPage(), ...rest, ...old, frames: [{ photo, fit: full ? 'cover' : fit, zoom, cx, cy, turn }], bleed: full, across: wide ? 0 : null, ...(full ? { place: 'over' as const } : {}) };
  };
  const pages = saved.pages.map(page);
  const count = saved.count ?? base.count;
  const [title = '', ...subtitle] = (pages[0]?.text ?? '').trim().split('\n');
  const info = { ...base.info, title, subtitle: subtitle.join(' '), about: pages[count - 1]?.text ?? '' };
  const front = { ...base.front, font: pages[0]?.font ?? null, color: pages[0]?.color ?? null };
  for (const i of [0, count - 1]) if (pages[i]) pages[i] = { ...pages[i], text: '' };
  const { title: _title, ...rest } = saved as typeof saved & { title?: string };
  return { ...base, ...(rest as Partial<BookDoc>), version: 3, border, info, front, pages, posterPage: page(saved.posterPage) };
}

/** At least `count` pages; content past the end is kept so switching designs loses nothing. */
export function fitPages(pages: PageContent[], count: number): PageContent[] {
  const out = [...pages];
  while (out.length < count) out.push(emptyPage());
  return out;
}

export function designOf(kind: BookKind, doc: BookDoc): Design {
  return kind.designs.find((d) => d.id === doc.design) ?? kind.designs[0];
}

export function sheetSize(design: Design, paperId: string): Size {
  const p = PAPERS.find((x) => x.id === paperId) ?? PAPERS[0];
  return design.orientation === 'landscape' ? { w: p.w, h: p.h } : { w: p.h, h: p.w };
}

export interface Plan {
  design: Design;
  sheet: Size;
  page: Size;
  /** The printed sheets, with only the lines that are printed. */
  sheets: PrintSheet[];
  poster: boolean;
  /** How far each page's content moves on the sheet to make up for the paper's thickness. */
  shift(page: number): Shift;
}

/** Everything the fixed part needs to show and print the book. */
export function planOf(kind: BookKind, doc: BookDoc): Plan {
  const design = designOf(kind, doc);
  const sheet = sheetSize(design, doc.paper);
  const poster = doc.poster && design.posterBack;
  const made = design.sheets(sheet, doc.count);
  const sheets = made.map(({ front, back }) => {
    const blank: PrintSide = { slots: poster ? [{ page: 0, x: 0, y: 0, ...sheet, turned: false }] : [], lines: [] };
    const other = back ?? (poster || doc.foldBack ? blank : null);
    return {
      front: { ...front, lines: front.lines.filter((l) => l.kind === 'cut' || doc.foldFront) },
      // The same lines seen from behind.
      back: other && { ...other, lines: doc.foldBack ? front.lines.map((l) => ({ ...l, x1: sheet.w - l.x1, x2: sheet.w - l.x2 })) : [] },
    };
  });
  return { design, sheet, page: design.pageSize(sheet), sheets, poster, shift: shiftsOf(design, doc, made, (p) => partnerOf(p, doc.count)) };
}

/** A sheet divided into equal panels. `turned` rows are written as negative page numbers. */
export function gridSlots(sheet: Size, rows: number[][]): Slot[] {
  const h = sheet.h / rows.length;
  return rows.flatMap((row, r) => {
    const w = sheet.w / row.length;
    return row.map((p, c) => ({ page: Math.abs(p), turned: p < 0, x: c * w, y: r * h, w, h }));
  });
}

/** Lines given in cells of a cols x rows grid, as mm on the sheet. */
export function gridLines(sheet: Size, cols: number, rows: number, lines: [SheetLine['kind'], number, number, number, number][]): SheetLine[] {
  const w = sheet.w / cols;
  const h = sheet.h / rows;
  return lines.map(([kind, x1, y1, x2, y2]) => ({ kind, x1: x1 * w, y1: y1 * h, x2: x2 * w, y2: y2 * h }));
}

/** Pages seen together: back with cover, then 2-3, 4-5... */
export function spreadsOf(count: number): [number, number][] {
  const out: [number, number][] = [[count, 1]];
  for (let p = 2; p < count; p += 2) out.push([p, p + 1]);
  return out;
}

export function partnerOf(page: number, count: number): number {
  if (page === 1) return count;
  if (page === count) return 1;
  return page % 2 ? page - 1 : page + 1;
}


export function contentOf(doc: BookDoc, page: number): PageContent {
  return page === 0 ? doc.posterPage : (doc.pages[page - 1] ?? emptyPage());
}

export const isCover = (doc: Pick<BookDoc, 'count'>, page: number) => page === 1 || page === doc.count;

const runsAcross = (c: PageContent) => c.across !== null && !!c.frames[c.across]?.photo;

/** Whether a page shows its neighbour's photo. Its own photos wait underneath and come back later. */
export function isCovered(doc: BookDoc, page: number): boolean {
  if (page === 0) return false;
  const other = partnerOf(page, doc.count);
  return runsAcross(contentOf(doc, other)) && (!runsAcross(contentOf(doc, page)) || other < page);
}

/** The page whose photos a page shows: itself, or the neighbour whose photo runs across both. */
export const ownerOf = (doc: BookDoc, page: number): number => (isCovered(doc, page) ? partnerOf(page, doc.count) : page);

/** The frames a page shows, by their place in its list. */
export function shownFrames(c: PageContent): number[] {
  if (runsAcross(c)) return [c.across!];
  return Array.from({ length: placesIn(c.layout) }, (_, i) => i);
}

/** Ids of the photos that appear somewhere in the book as it stands. */
export function usedPhotos(doc: BookDoc, poster: boolean): Set<string> {
  const used = new Set<string>();
  for (let p = poster ? 0 : 1; p <= doc.count; p++) {
    if (isCovered(doc, p)) continue;
    const c = contentOf(doc, p);
    for (const i of shownFrames(c)) if (c.frames[i]?.photo) used.add(c.frames[i].photo!);
  }
  return used;
}

/** Puts photos that are not in the book yet in its empty places, in order. */
export function fillEmpty(doc: BookDoc, poster: boolean, only?: number): BookDoc {
  const used = usedPhotos(doc, poster);
  // Photos waiting under one that runs across have their place already.
  for (let p = 1; p <= doc.count; p++) if (isCovered(doc, p)) for (const f of contentOf(doc, p).frames) if (f.photo) used.add(f.photo);
  const spare = doc.photos.filter((p) => !used.has(p.id));
  const pages = doc.pages.map((c, i) => {
    if (!spare.length || i >= doc.count || (only !== undefined && only !== i + 1) || isCovered(doc, i + 1)) return c;
    // A page of words stays one.
    if (only === undefined && !isCover(doc, i + 1) && c.text.trim() && !c.frames.some((f) => f.photo)) return c;
    const frames = [...c.frames];
    for (const k of shownFrames(c)) if (!frames[k]?.photo && spare.length) frames[k] = emptyFrame(spare.shift()!.id);
    return { ...c, frames: Array.from(frames, (f) => f ?? emptyFrame()) };
  });
  return { ...doc, pages };
}

export function withFrame(c: PageContent, index: number, patch: Partial<PhotoFrame>): PageContent {
  const frames = Array.from({ length: Math.max(c.frames.length, index + 1) }, (_, i) => c.frames[i] ?? emptyFrame());
  frames[index] = { ...frames[index], ...patch };
  return { ...c, frames };
}

/** Puts a photo in a frame, whole and centred. A photo that ran across leaves both pages. */
export const withPhoto = (c: PageContent, photo: string | null, index = 0): PageContent => ({ ...withFrame(c, index, { ...emptyFrame(photo), fit: c.frames[index]?.fit ?? 'cover' }), across: photo || c.across !== index ? c.across : null });
