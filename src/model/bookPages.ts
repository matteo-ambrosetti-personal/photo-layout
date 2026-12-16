import type { Project, Region, Sheet } from './types';

/**
 * Turns the editor's sheets (pages or spreads) into numbered book pages.
 * With 'book' numbering page 1 is a right-hand page, so the left half of
 * the first spread is the inside of the front cover and is not printed.
 */

export interface BookPage {
  number: number;
  sheetIndex: number;
  /** Which part of the design sheet: left or right half of a spread, or the whole page. */
  half: 'L' | 'R' | 'whole';
  /** Right-hand page (odd page in book numbering). */
  recto: boolean;
}

export interface PageMap {
  pages: BookPage[];
  /** Spread halves that are not printed (inside covers). */
  unprinted: { sheetIndex: number; half: 'L' | 'R' }[];
}

export function bookPages(project: Pick<Project, 'sheets' | 'format' | 'production'>): PageMap {
  const pages: BookPage[] = [];
  const unprinted: PageMap['unprinted'] = [];
  const spreads = project.format.binding === 'spreads';
  const bookMode = project.production.numbering === 'book';
  let n = 1;
  let first = true;
  project.sheets.forEach((sheet, sheetIndex) => {
    if (sheet.kind !== 'page') return;
    if (!spreads) {
      pages.push({ number: n, sheetIndex, half: 'whole', recto: n % 2 === 1 });
      n++;
      return;
    }
    if (first && bookMode) unprinted.push({ sheetIndex, half: 'L' });
    else {
      pages.push({ number: n, sheetIndex, half: 'L', recto: bookMode ? n % 2 === 1 : false });
      n++;
    }
    pages.push({ number: n, sheetIndex, half: 'R', recto: bookMode ? n % 2 === 1 : true });
    n++;
    first = false;
  });
  // A bound book has an even number of pages: an odd last page is the inside of the back cover.
  if (spreads && bookMode && pages.length % 2 === 1) {
    const last = pages.pop()!;
    unprinted.push({ sheetIndex: last.sheetIndex, half: last.half as 'L' | 'R' });
  }
  return { pages, unprinted };
}

/** Spreads to create for a given number of book pages. */
export function spreadsForPages(pages: number, numbering: 'book' | 'spread-first'): number {
  return numbering === 'book' ? Math.floor(pages / 2) + 1 : Math.ceil(pages / 2);
}

export function pagesOnSheet(map: PageMap, sheetIndex: number): BookPage[] {
  return map.pages.filter((p) => p.sheetIndex === sheetIndex);
}

/** Which edge of a region faces the binding. */
export type InnerEdge = 'left' | 'right' | 'none';

export function innerEdge(project: Pick<Project, 'sheets' | 'format' | 'production'>, sheetIndex: number, region: Pick<Region, 'side'>, map?: PageMap): InnerEdge {
  const sheet: Sheet | undefined = project.sheets[sheetIndex];
  if (!sheet || sheet.kind !== 'page') return 'none';
  if (project.format.binding === 'spreads') return region.side === 'left' ? 'right' : region.side === 'right' ? 'left' : 'none';
  const page = (map ?? bookPages(project)).pages.find((p) => p.sheetIndex === sheetIndex);
  if (!page) return 'none';
  return page.recto ? 'left' : 'right';
}

export function isUnprinted(map: PageMap, sheetIndex: number, side: Region['side']): boolean {
  return map.unprinted.some((u) => u.sheetIndex === sheetIndex && ((u.half === 'L' && side === 'left') || (u.half === 'R' && side === 'right')));
}

/** The book pages a region fills: one page, or both pages of a spread for a region across the fold. */
export function pagesOfRegion(map: PageMap, sheetIndex: number, side: Region['side']): BookPage[] {
  const pages = pagesOnSheet(map, sheetIndex);
  if (side === 'left') return pages.filter((p) => p.half === 'L');
  if (side === 'right') return pages.filter((p) => p.half === 'R');
  if (side === 'full') return pages;
  return [];
}

/** The region being edited on a design sheet: the selected one, else the first that prints. */
export function activeRegion(project: Pick<Project, 'sheets'>, map: PageMap, sheetIndex: number, regionId: string | null): Region | undefined {
  const sheet = project.sheets[sheetIndex];
  if (!sheet) return undefined;
  const printed = sheet.kind === 'page' ? sheet.regions.filter((r) => !isUnprinted(map, sheetIndex, r.side)) : sheet.regions;
  return printed.find((r) => r.id === regionId) ?? printed[0] ?? sheet.regions[0];
}

/** The book pages being edited: those of the active region only, not the whole spread. */
export function activePages(project: Pick<Project, 'sheets'>, map: PageMap, sheetIndex: number, regionId: string | null): BookPage[] {
  if (project.sheets[sheetIndex]?.kind !== 'page') return [];
  const region = activeRegion(project, map, sheetIndex, regionId);
  return region ? pagesOfRegion(map, sheetIndex, region.side) : [];
}

/** The region that holds a book page (a region across the fold holds both pages of its spread). */
export function regionOfPage(project: Pick<Project, 'sheets'>, page: BookPage): Region | undefined {
  const regions = project.sheets[page.sheetIndex]?.regions ?? [];
  const side = page.half === 'L' ? 'left' : page.half === 'R' ? 'right' : 'full';
  return regions.find((r) => r.side === side) ?? regions.find((r) => r.side === 'full');
}

/** "Pages 2-3", "Page 1", "Cover". */
export function labelForSheet(project: Pick<Project, 'sheets' | 'format' | 'production'>, sheetIndex: number, map?: PageMap): string {
  const sheet = project.sheets[sheetIndex];
  if (!sheet) return '';
  if (sheet.kind === 'cover') return 'Cover';
  const nums = pagesOnSheet(map ?? bookPages(project), sheetIndex).map((p) => p.number);
  if (nums.length === 0) return 'Inside cover';
  if (nums.length === 1) return `Page ${nums[0]}`;
  return `Pages ${nums[0]}-${nums[nums.length - 1]}`;
}

/** One opening of the finished book: the pages on the left and on the right (null = nothing there). */
export interface Opening {
  left: number | null;
  right: number | null;
}

/**
 * How the finished book reads, opening by opening: page 1 alone on the right, then 2-3, 4-5...,
 * and an even last page alone on the left.
 */
export function readingOpenings(pageCount: number): Opening[] {
  const out: Opening[] = [];
  if (pageCount <= 0) return out;
  out.push({ left: null, right: 1 });
  for (let n = 2; n <= pageCount; n += 2) out.push({ left: n, right: n + 1 <= pageCount ? n + 1 : null });
  return out;
}

/** The half of a spread sheet that prints, when the other half is the inside of a cover. */
export function printedHalf(map: PageMap, sheetIndex: number): 'left' | 'right' | null {
  const off = map.unprinted.filter((u) => u.sheetIndex === sheetIndex);
  if (off.length !== 1) return null;
  return off[0].half === 'L' ? 'right' : 'left';
}
