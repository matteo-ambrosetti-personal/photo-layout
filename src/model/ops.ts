import { bindingSides, newPlacement, NO_BINDING, regionBoxMm, regionGapMm, regionMarginMm, type LayoutCtx } from './geometry';
import { spreadsForPages, bookPages, innerEdge, labelForSheet, type PageMap } from './bookPages';
import { bindingMarginMm, defaultProduction } from './production';
import { makeFormat, presetById } from './formats';
import { BUILTIN_TEMPLATES, findTemplate, templateCount, templateRects, type Template } from './templates';
import type { AlbumFormat, CustomLayout, Frame, Id, Photo, Placement, Project, Region, RegionSide, Shape, Sheet, TextBox, Tone } from './types';
import { copyRect, rebaseRect } from './graphics';
import { SCHEMA_VERSION } from './types';

/**
 * Document operations. They mutate an immer draft (or a fresh object) and
 * contain no UI code, so they are easy to unit-test.
 */

export function uid(): Id {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
}

export function createProject(name: string, format: AlbumFormat, pageOrSpreadCount: number): Project {
  const now = Date.now();
  const p: Project = {
    schemaVersion: SCHEMA_VERSION,
    id: uid(),
    name,
    createdAt: now,
    updatedAt: now,
    format,
    sheets: [],
    settings: { proxyLongEdge: 1600, units: 'mm', developedSuffixes: ['-Edit', '_Edit', '-edit', ' copy', '-HDR', '-Pano'], showGuides: true },
    production: defaultProduction(),
  };
  for (let i = 0; i < pageOrSpreadCount; i++) p.sheets.push(makePageSheet(format, 'p1-margin'));
  return p;
}

export function defaultProject(): Project {
  return createProject('Untitled album', makeFormat(presetById('sq-30')!, 'spreads'), 10);
}

export function makePageSheet(format: AlbumFormat, templateId = 'p1-margin'): Sheet {
  const sheet: Sheet = { id: uid(), kind: 'page', regions: [] };
  const sides: RegionSide[] = format.binding === 'spreads' ? ['left', 'right'] : ['full'];
  sheet.regions = sides.map((side) => makeRegion(format, sheet, side, templateId));
  return sheet;
}

export function makeCoverSheet(format: AlbumFormat): Sheet {
  const sheet: Sheet = { id: uid(), kind: 'cover', regions: [] };
  sheet.regions = [makeRegion(format, sheet, 'back', 'p0-blank'), makeRegion(format, sheet, 'spine', 'p0-blank'), makeRegion(format, sheet, 'front', 'p1-bleed')];
  return sheet;
}

export function makeRegion(format: AlbumFormat, sheet: Pick<Sheet, 'kind'>, side: RegionSide, templateId: string, customs: CustomLayout[] = []): Region {
  const region: Region = { id: uid(), side, templateId, frames: [], texts: [], shapes: [], background: '#ffffff', marginMm: null, gapMm: null };
  const t = findTemplate(templateId, customs) ?? BUILTIN_TEMPLATES[1];
  region.templateId = t.id;
  region.frames = computeRects(format, sheet, region, t).map((rect) => ({ id: uid(), rect, placement: null }));
  return region;
}

export function computeRects(format: AlbumFormat, sheet: Pick<Sheet, 'kind'>, region: Pick<Region, 'side' | 'marginMm' | 'gapMm'>, t: Template, ctx: LayoutCtx = NO_BINDING) {
  const box = regionBoxMm(format, sheet, region.side);
  return templateRects(t, box.w, box.h, regionMarginMm(format, region), regionGapMm(format, region), bindingSides(ctx));
}

/** Binding margin and spine side for a region of the project. */
export function layoutCtx(project: Pick<Project, 'sheets' | 'format' | 'production'>, sheetIndex: number, region: Pick<Region, 'side'>, map?: PageMap): LayoutCtx {
  const bindingMm = project.production ? bindingMarginMm(project.production) : 0;
  if (!bindingMm) return NO_BINDING;
  return { bindingMm, inner: innerEdge(project, sheetIndex, region, map) };
}

/** Applies a template to a region, moving existing photos into the new frames in order. */
export function applyTemplate(format: AlbumFormat, sheet: Pick<Sheet, 'kind'>, region: Region, t: Template, extra: Placement[] = [], ctx: LayoutCtx = NO_BINDING): Placement[] {
  const placements = [...region.frames.map((f) => f.placement).filter((p): p is Placement => !!p), ...extra];
  const rects = computeRects(format, sheet, region, t, ctx);
  region.templateId = t.id;
  region.frames = rects.map((rect, i) => {
    const pl = placements[i];
    return { id: region.frames[i]?.id ?? uid(), rect, placement: pl ? { ...pl, zoom: 1 } : null };
  });
  return placements.slice(rects.length);
}

/** Recomputes template frames after a format, margin or gap change. Custom frames scale with the region. */
export function reflowRegion(format: AlbumFormat, sheet: Pick<Sheet, 'kind'>, region: Region, customs: CustomLayout[] = [], ctx: LayoutCtx = NO_BINDING): void {
  const t = findTemplate(region.templateId, customs);
  if (!t) return;
  const rects = computeRects(format, sheet, region, t, ctx);
  if (rects.length !== region.frames.length) {
    applyTemplate(format, sheet, region, t, [], ctx);
    return;
  }
  // Only assign changed rects so unchanged regions keep their identity (cheap re-renders).
  region.frames.forEach((f, i) => {
    const a = f.rect;
    const b = rects[i];
    if (Math.abs(a.x - b.x) > 1e-9 || Math.abs(a.y - b.y) > 1e-9 || Math.abs(a.w - b.w) > 1e-9 || Math.abs(a.h - b.h) > 1e-9) f.rect = b;
  });
}

/** Keeps every template-based region consistent with the format, margins and binding. */
export function reflowProject(project: Project, customs: CustomLayout[] = []): void {
  const map = bookPages(project);
  project.sheets.forEach((sheet, i) => {
    for (const r of sheet.regions) reflowRegion(project.format, sheet, r, customs, layoutCtx(project, i, r, map));
  });
}

/** Where a margin or gap change applies: the page being edited, both pages of its sheet, or the whole book. */
export type SpacingScope = 'page' | 'sheet' | 'book';

/**
 * Sets the margin and/or the gap between photos for one page, every page of its sheet, or the
 * whole book, and lays the photos out again. For the whole book the album's value changes and
 * the pages' own values for it are dropped (only for the setting that changed). On a page,
 * null drops the page's own value, so it follows the book again.
 */
export function setSpacing(project: Project, at: { sheetIndex: number; regionId: Id }, scope: SpacingScope, v: { margin?: number | null; gap?: number | null }, customs: CustomLayout[] = []): void {
  const touched: [Sheet, Region, number][] = [];
  if (scope === 'book') {
    if (v.margin != null) project.format.marginMm = v.margin;
    if (v.gap != null) project.format.gapMm = v.gap;
    project.sheets.forEach((s, i) =>
      s.regions.forEach((r) => {
        if (v.margin !== undefined && r.marginMm !== null) r.marginMm = null;
        if (v.gap !== undefined && r.gapMm !== null) r.gapMm = null;
        touched.push([s, r, i]);
      }),
    );
  } else {
    const s = project.sheets[at.sheetIndex];
    if (!s) return;
    for (const r of s.regions) {
      if (scope === 'page' && r.id !== at.regionId) continue;
      if (v.margin !== undefined) r.marginMm = v.margin;
      if (v.gap !== undefined) r.gapMm = v.gap;
      touched.push([s, r, at.sheetIndex]);
    }
  }
  const map = bookPages(project);
  for (const [s, r, i] of touched) reflowRegion(project.format, s, r, customs, layoutCtx(project, i, r, map));
}

/**
 * Changes the background of one page with `fn`, then gives the same background to both pages of
 * the sheet or to every page of the book (every cover side, on the cover), as `scope` says.
 */
export function setBackground(project: Project, at: { sheetIndex: number; regionId: Id }, scope: SpacingScope, fn: (r: Region) => void): void {
  const sheet = project.sheets[at.sheetIndex];
  const region = sheet?.regions.find((r) => r.id === at.regionId);
  if (!sheet || !region) return;
  fn(region);
  const targets = scope === 'page' ? [] : scope === 'sheet' ? sheet.regions : project.sheets.filter((s) => s.kind === sheet.kind).flatMap((s) => s.regions);
  for (const r of targets) {
    if (r === region) continue;
    r.background = region.background;
    r.fill = region.fill ? { ...region.fill } : null;
  }
}

/** A copy of a text, line or box on the same page, a little lower and to the right; returns its id. */
export function duplicateItem(project: Project, sheetIndex: number, regionId: Id, kind: 'text' | 'shape', id: Id): Id | null {
  const sheet = project.sheets[sheetIndex];
  const region = sheet?.regions.find((r) => r.id === regionId);
  if (!sheet || !region) return null;
  const rb = regionBoxMm(project.format, sheet, region.side);
  const newId = uid();
  if (kind === 'text') {
    const i = region.texts.findIndex((t) => t.id === id);
    if (i < 0) return null;
    const t: TextBox = JSON.parse(JSON.stringify(region.texts[i]));
    region.texts.splice(i + 1, 0, { ...t, id: newId, rect: copyRect(t.rect, rb) });
  } else {
    const i = (region.shapes ?? []).findIndex((x) => x.id === id);
    if (i < 0) return null;
    const x: Shape = JSON.parse(JSON.stringify(region.shapes[i]));
    region.shapes.splice(i + 1, 0, { ...x, id: newId, rect: copyRect(x.rect, rb) });
  }
  return newId;
}

export function setFormat(project: Project, format: AlbumFormat, customs: CustomLayout[] = []): void {
  if (format.binding !== project.format.binding) throw new Error('Binding cannot be changed after creation');
  project.format = format;
  reflowProject(project, customs);
}

export function findSheet(project: Project, sheetId: Id): Sheet | undefined {
  return project.sheets.find((s) => s.id === sheetId);
}

export function findRegion(project: Project, sheetId: Id, regionId: Id): Region | undefined {
  return findSheet(project, sheetId)?.regions.find((r) => r.id === regionId);
}

export function findFrame(project: Project, sheetId: Id, regionId: Id, frameId: Id): Frame | undefined {
  return findRegion(project, sheetId, regionId)?.frames.find((f) => f.id === frameId);
}

export interface FrameAddress {
  sheetId: Id;
  regionId: Id;
  frameId: Id;
}

export function placePhoto(project: Project, at: FrameAddress, photoId: Id, tone: Tone = 'colour'): void {
  const f = findFrame(project, at.sheetId, at.regionId, at.frameId);
  if (f) f.placement = newPlacement(photoId, tone);
}

export function swapFrames(project: Project, a: FrameAddress, b: FrameAddress): void {
  const fa = findFrame(project, a.sheetId, a.regionId, a.frameId);
  const fb = findFrame(project, b.sheetId, b.regionId, b.frameId);
  if (!fa || !fb || fa === fb) return;
  const pa = fa.placement;
  const pb = fb.placement;
  fa.placement = pb ? { ...pb, zoom: 1, cx: 0.5, cy: 0.5 } : null;
  fb.placement = pa ? { ...pa, zoom: 1, cx: 0.5, cy: 0.5 } : null;
}

/**
 * Drops one or more photos on a region: fills empty frames first and, when
 * there are not enough, switches to a template with the right photo count.
 */
export function dropPhotosOnRegion(project: Project, sheetId: Id, regionId: Id, photoIds: Id[], tone: Tone, customs: CustomLayout[] = []): void {
  const sheet = findSheet(project, sheetId);
  const region = sheet?.regions.find((r) => r.id === regionId);
  if (!sheet || !region) return;
  const ids = photoIds.filter((id) => !region.frames.some((f) => f.placement?.photoId === id));
  const empty = region.frames.filter((f) => !f.placement);
  if (ids.length <= empty.length) {
    ids.forEach((id, i) => (empty[i].placement = newPlacement(id, tone)));
    return;
  }
  const filled = region.frames.filter((f) => f.placement).length;
  const target = filled + ids.length;
  const t = bestTemplateForCount(project.format, sheet, region.side, target, customs);
  if (!t) return;
  applyTemplate(project.format, sheet, region, t, ids.map((id) => newPlacement(id, tone)), layoutCtx(project, project.sheets.indexOf(sheet), region));
}

export function templatesForRegion(format: AlbumFormat, side: RegionSide, customs: CustomLayout[] = []): Template[] {
  const spreadish = side === 'full' && format.binding === 'spreads';
  const all: Template[] = [...BUILTIN_TEMPLATES, ...customs.map((c) => ({ kind: 'free' as const, id: `custom:${c.id}`, name: c.name, scope: c.scope, rects: c.rects }))];
  if (side === 'spine') return all.filter((t) => templateCount(t) === 0);
  return all.filter((t) => (spreadish || side === 'back' || side === 'front' || format.binding === 'single' ? true : t.scope === 'page'));
}

export function bestTemplateForCount(format: AlbumFormat, sheet: Pick<Sheet, 'kind'>, side: RegionSide, count: number, customs: CustomLayout[] = []): Template | undefined {
  const list = templatesForRegion(format, side, customs);
  const spreadish = side === 'full' && (format.binding === 'spreads' || sheet.kind === 'cover');
  const exact = list.filter((t) => templateCount(t) === count);
  const preferred = exact.find((t) => (spreadish ? t.scope === 'spread' : t.scope === 'page')) ?? exact[0];
  if (preferred) return preferred;
  return list.filter((t) => templateCount(t) >= count).sort((a, b) => templateCount(a) - templateCount(b))[0];
}

export function setSpreadMode(project: Project, sheetId: Id, mode: 'pages' | 'spread'): void {
  const sheet = findSheet(project, sheetId);
  if (!sheet || sheet.kind !== 'page' || project.format.binding !== 'spreads') return;
  const placements = sheet.regions.flatMap((r) => r.frames.map((f) => f.placement).filter((p): p is Placement => !!p));
  const bg = sheet.regions[0]?.background ?? '#ffffff';
  const fill = sheet.regions[0]?.fill ?? null;
  // Text, lines and boxes stay where they are on the sheet, in whichever new region holds their centre.
  const loose = sheet.regions.flatMap((r) => {
    const rb = regionBoxMm(project.format, sheet, r.side);
    return [...r.texts.map((t) => ({ kind: 'text' as const, item: t, rb })), ...(r.shapes ?? []).map((t) => ({ kind: 'shape' as const, item: t, rb }))];
  });
  const adopt = (regions: Region[]) => {
    for (const { kind, item, rb } of loose) {
      const cx = rb.x + (item.rect.x + item.rect.w / 2) * rb.w;
      const target = regions.find((r) => {
        const b = regionBoxMm(project.format, sheet, r.side);
        return cx >= b.x - 0.01 && cx <= b.x + b.w + 0.01;
      }) ?? regions[0];
      item.rect = rebaseRect(item.rect, rb, regionBoxMm(project.format, sheet, target.side));
      if (kind === 'text') target.texts.push(item as TextBox);
      else target.shapes.push(item as Shape);
    }
  };
  if (mode === 'spread') {
    const region = makeRegion(project.format, sheet, 'full', 's1-bleed');
    region.background = bg;
    region.fill = fill;
    if (placements.length) {
      const t = bestTemplateForCount(project.format, sheet, 'full', placements.length)!;
      region.frames = [];
      applyTemplate(project.format, sheet, region, t, placements);
    }
    adopt([region]);
    sheet.regions = [region];
  } else {
    const left = makeRegion(project.format, sheet, 'left', 'p1-margin');
    const right = makeRegion(project.format, sheet, 'right', 'p1-margin');
    left.background = right.background = bg;
    left.fill = fill ? { ...fill } : null;
    right.fill = fill ? { ...fill } : null;
    adopt([left, right]);
    const half = Math.ceil(placements.length / 2);
    const lp = placements.slice(0, Math.max(1, half));
    const rp = placements.slice(Math.max(1, half));
    if (lp.length) applyTemplate(project.format, sheet, left, bestTemplateForCount(project.format, sheet, 'left', lp.length)!, []);
    left.frames.forEach((f, i) => (f.placement = lp[i] ? { ...lp[i], zoom: 1 } : null));
    if (rp.length) applyTemplate(project.format, sheet, right, bestTemplateForCount(project.format, sheet, 'right', rp.length)!, []);
    right.frames.forEach((f, i) => (f.placement = rp[i] ? { ...rp[i], zoom: 1 } : null));
    sheet.regions = [left, right];
  }
}

export function duplicateSheet(sheet: Sheet): Sheet {
  const copy: Sheet = structuredClone(sheet);
  copy.id = uid();
  for (const r of copy.regions) {
    r.id = uid();
    for (const f of r.frames) f.id = uid();
    for (const t of r.texts) t.id = uid();
    for (const t of r.shapes ?? []) t.id = uid();
  }
  return copy;
}

export function moveSheet(project: Project, from: number, to: number): void {
  const [s] = project.sheets.splice(from, 1);
  project.sheets.splice(to, 0, s);
}

/** Photo ids placed anywhere in the project, with usage counts. */
export function photoUsage(project: Project): Map<Id, number> {
  const m = new Map<Id, number>();
  for (const s of project.sheets)
    for (const r of s.regions)
      for (const f of r.frames)
        if (f.placement) m.set(f.placement.photoId, (m.get(f.placement.photoId) ?? 0) + 1);
  return m;
}

/**
 * Photos saved before the Photos step have no pick flag: the ones already on a
 * page count as picked, the rest are not. Returns only the records that changed.
 */
export function normalisePicks(project: Project, photos: Photo[]): Photo[] {
  const used = photoUsage(project);
  const changed: Photo[] = [];
  for (const p of photos) if (p.picked === undefined) changed.push({ ...p, picked: used.has(p.id) });
  return changed;
}

/** Placing a photo on a page also picks it. */
export function isPicked(photo: Photo, used: Map<Id, number>): boolean {
  return !!photo.picked || used.has(photo.id);
}

export function forEachPlacement(project: Project, fn: (p: Placement, ctx: { sheet: Sheet; region: Region; frame: Frame; sheetIndex: number }) => void): void {
  project.sheets.forEach((sheet, sheetIndex) => {
    for (const region of sheet.regions) for (const frame of region.frames) if (frame.placement) fn(frame.placement, { sheet, region, frame, sheetIndex });
  });
}

export function removePhotoEverywhere(project: Project, photoId: Id): void {
  forEachPlacement(project, (_p, { frame }) => {
    if (frame.placement?.photoId === photoId) frame.placement = null;
  });
}

/** Points every placement of one photo at another (when extra copies of the same file are merged). */
export function replacePhotoEverywhere(project: Project, from: Id, to: Id): void {
  forEachPlacement(project, (p) => {
    if (p.photoId === from) p.photoId = to;
  });
}

/**
 * Adds pages at the end, or removes trailing pages that are empty, until the album has
 * `pages` book pages. Returns how many sheets over the target were kept because they hold photos or text.
 */
export function setBookPageCount(project: Project, pages: number): number {
  const want = project.format.binding === 'spreads' ? spreadsForPages(pages, project.production.numbering) : pages;
  const count = () => project.sheets.filter((s) => s.kind === 'page').length;
  while (count() < want) project.sheets.push(makePageSheet(project.format));
  for (let i = project.sheets.length - 1; i >= 0 && count() > want; i--) {
    const s = project.sheets[i];
    if (s.kind === 'page' && s.regions.every((r) => r.frames.every((f) => !f.placement) && !r.texts.length)) project.sheets.splice(i, 1);
  }
  return count() - want;
}

/** Human page label: "Cover", "Pages 2-3", "Page 1". */
export function sheetLabel(project: Project, index: number): string {
  return labelForSheet(project, index);
}

/** Number of printed book pages. */
export function pageCount(project: Project): number {
  return bookPages(project).pages.length;
}
