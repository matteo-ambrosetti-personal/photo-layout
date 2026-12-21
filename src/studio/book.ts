import type { BookDoc, BookKind, Design, PageContent, Paper, PrintSheet, Size, Slot, SheetLine } from './types';

export const PAPERS: Paper[] = [
  { id: 'a4', name: 'A4', w: 297, h: 210 },
  { id: 'a3', name: 'A3', w: 420, h: 297 },
  { id: 'letter', name: 'Letter', w: 279.4, h: 215.9 },
];

export const emptyPage = (over: Partial<PageContent> = {}): PageContent => ({ photo: null, fit: 'cover', zoom: 1, cx: 0.5, cy: 0.5, turn: 0, wide: false, text: '', size: 'm', place: 'below', ink: 'light', ...over });

export const coverPage = () => emptyPage({ size: 'l', place: 'over' });

export function newDoc(kind: BookKind): BookDoc {
  const d = kind.designs[0];
  return { version: 1, design: d.id, paper: 'a4', count: d.pages.start, border: true, poster: false, font: 'DM Sans', title: '', pages: fitPages([], d.pages.start), posterPage: emptyPage(), photos: [] };
}

/** At least `count` pages; content past the end is kept so switching designs loses nothing. */
export function fitPages(pages: PageContent[], count: number): PageContent[] {
  const out = [...pages];
  while (out.length < count) out.push(out.length === 0 ? coverPage() : emptyPage());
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
  sheets: PrintSheet[];
  poster: boolean;
}

/** Everything the fixed part needs to show and print the book. */
export function planOf(kind: BookKind, doc: BookDoc): Plan {
  const design = designOf(kind, doc);
  const sheet = sheetSize(design, doc.paper);
  const poster = doc.poster && design.posterBack;
  const sheets = design.sheets(sheet, doc.count).map((s) => (poster && !s.back ? { ...s, back: { slots: [{ page: 0, x: 0, y: 0, ...sheet, turned: false }], lines: [] } } : s));
  return { design, sheet, page: design.pageSize(sheet), sheets, poster };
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

/** The page whose photo fills a spread: the cover for the outside, the left page inside. */
export function ownerOf(page: number, count: number): number {
  const other = partnerOf(page, count);
  return page === 1 || other === 1 ? 1 : Math.min(page, other);
}

export function contentOf(doc: BookDoc, page: number): PageContent {
  return page === 0 ? doc.posterPage : (doc.pages[page - 1] ?? emptyPage());
}

/** Whether the photo shown on a page belongs to its neighbour. */
export function isCovered(doc: BookDoc, page: number): boolean {
  if (page === 0) return false;
  const owner = ownerOf(page, doc.count);
  return owner !== page && contentOf(doc, owner).wide && !!contentOf(doc, owner).photo;
}

/** Ids of the photos that appear somewhere in the book as it stands. */
export function usedPhotos(doc: BookDoc, poster: boolean): Set<string> {
  const used = new Set<string>();
  for (let p = poster ? 0 : 1; p <= doc.count; p++) {
    const id = contentOf(doc, p).photo;
    if (id && !isCovered(doc, p)) used.add(id);
  }
  return used;
}

/** Puts photos that are not in the book yet on its empty pages, in order. */
export function fillEmpty(doc: BookDoc, poster: boolean): BookDoc {
  const used = usedPhotos(doc, poster);
  const spare = doc.photos.filter((p) => !used.has(p.id));
  const pages = [...doc.pages];
  for (let p = 1; p <= doc.count && spare.length; p++) {
    const c = pages[p - 1];
    if (c.photo || c.text.trim() || isCovered(doc, p)) continue;
    pages[p - 1] = withPhoto(c, spare.shift()!.id);
  }
  return { ...doc, pages };
}

export function withPhoto(c: PageContent, photo: string | null): PageContent {
  return { ...c, photo, zoom: 1, cx: 0.5, cy: 0.5, turn: 0, wide: photo ? c.wide : false };
}
