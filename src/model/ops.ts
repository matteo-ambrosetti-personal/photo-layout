import { newPlacement, regionBoxMm, regionGapMm, regionMarginMm } from './geometry';
import { makeFormat, presetById } from './formats';
import { BUILTIN_TEMPLATES, findTemplate, templateCount, templateRects, type Template } from './templates';
import type { AlbumFormat, CustomLayout, Frame, Id, Placement, Project, Region, RegionSide, Sheet, Tone } from './types';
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
  const region: Region = { id: uid(), side, templateId, frames: [], texts: [], background: '#ffffff', marginMm: null, gapMm: null };
  const t = findTemplate(templateId, customs) ?? BUILTIN_TEMPLATES[1];
  region.templateId = t.id;
  region.frames = computeRects(format, sheet, region, t).map((rect) => ({ id: uid(), rect, placement: null }));
  return region;
}

function computeRects(format: AlbumFormat, sheet: Pick<Sheet, 'kind'>, region: Region, t: Template) {
  const box = regionBoxMm(format, sheet, region.side);
  return templateRects(t, box.w, box.h, regionMarginMm(format, region), regionGapMm(format, region));
}

/** Applies a template to a region, moving existing photos into the new frames in order. */
export function applyTemplate(format: AlbumFormat, sheet: Pick<Sheet, 'kind'>, region: Region, t: Template, extra: Placement[] = []): Placement[] {
  const placements = [...region.frames.map((f) => f.placement).filter((p): p is Placement => !!p), ...extra];
  const rects = computeRects(format, sheet, region, t);
  region.templateId = t.id;
  region.frames = rects.map((rect, i) => {
    const pl = placements[i];
    return { id: region.frames[i]?.id ?? uid(), rect, placement: pl ? { ...pl, zoom: 1 } : null };
  });
  return placements.slice(rects.length);
}

/** Recomputes template frames after a format, margin or gap change. Custom frames scale with the region. */
export function reflowRegion(format: AlbumFormat, sheet: Pick<Sheet, 'kind'>, region: Region, customs: CustomLayout[] = []): void {
  const t = findTemplate(region.templateId, customs);
  if (!t) return;
  const rects = computeRects(format, sheet, region, t);
  if (rects.length !== region.frames.length) {
    applyTemplate(format, sheet, region, t);
    return;
  }
  region.frames.forEach((f, i) => (f.rect = rects[i]));
}

export function reflowProject(project: Project, customs: CustomLayout[] = []): void {
  for (const sheet of project.sheets) for (const r of sheet.regions) reflowRegion(project.format, sheet, r, customs);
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
  applyTemplate(project.format, sheet, region, t, ids.map((id) => newPlacement(id, tone)));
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
  if (mode === 'spread') {
    const region = makeRegion(project.format, sheet, 'full', 's1-bleed');
    region.background = bg;
    if (placements.length) {
      const t = bestTemplateForCount(project.format, sheet, 'full', placements.length)!;
      region.frames = [];
      applyTemplate(project.format, sheet, region, t, placements);
    }
    region.texts = sheet.regions.flatMap((r) => r.texts);
    sheet.regions = [region];
  } else {
    const left = makeRegion(project.format, sheet, 'left', 'p1-margin');
    const right = makeRegion(project.format, sheet, 'right', 'p1-margin');
    left.background = right.background = bg;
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

/** Human page label: "Cover", "Pages 2-3", "Page 4". */
export function sheetLabel(project: Project, index: number): string {
  const sheet = project.sheets[index];
  if (sheet.kind === 'cover') return 'Cover';
  const pagesBefore = project.sheets.slice(0, index).filter((s) => s.kind === 'page').length;
  if (project.format.binding === 'spreads') return `Pages ${pagesBefore * 2 + 1}-${pagesBefore * 2 + 2}`;
  return `Page ${pagesBefore + 1}`;
}

export function pageCount(project: Project): number {
  const n = project.sheets.filter((s) => s.kind === 'page').length;
  return project.format.binding === 'spreads' ? n * 2 : n;
}
