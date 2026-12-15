import { frameBoxMm, newPlacement, regionBoxMm, regionGapMm, regionMarginMm } from './geometry';
import { makePageSheet, templatesForRegion, applyTemplate, layoutCtx } from './ops';
import { bookPages, isUnprinted } from './bookPages';
import { bindingSides, type LayoutCtx } from './geometry';
import { templateCount, templateRects, type Template } from './templates';
import type { CustomLayout, Photo, Project, Region, Sheet, Tone } from './types';

export interface AutofillOptions {
  startSheet: number;
  perPage: 'auto' | 1 | 2 | 3 | 4 | 6;
  createPages: boolean;
  tone: Tone;
}

const AUTO_PATTERN = [1, 3, 2, 4, 1, 2, 3, 6, 2, 1, 4, 3];

/**
 * Lays photos out in order (usually by capture date), choosing for each
 * page a layout whose frame shapes best match the photos' orientations.
 * Pages that already contain photos are left alone.
 */
export function autofill(project: Project, photos: Photo[], opts: AutofillOptions, customs: CustomLayout[] = []): number {
  let queue = [...photos];
  let step = 0;
  let placed = 0;
  let sheetIndex = opts.startSheet;
  while (queue.length) {
    if (sheetIndex >= project.sheets.length) {
      if (!opts.createPages) break;
      project.sheets.push(makePageSheet(project.format));
    }
    const sheet = project.sheets[sheetIndex];
    if (sheet.kind === 'cover') {
      sheetIndex++;
      continue;
    }
    const map = bookPages(project);
    for (const region of sheet.regions) {
      if (!queue.length) break;
      if (region.frames.some((f) => f.placement)) continue;
      if (isUnprinted(map, sheetIndex, region.side)) continue;
      const want = opts.perPage === 'auto' ? AUTO_PATTERN[step++ % AUTO_PATTERN.length] : opts.perPage;
      const k = Math.min(want, queue.length);
      const group = queue.slice(0, k);
      const ctx = layoutCtx(project, sheetIndex, region);
      const choice = bestTemplate(project, sheet, region, group, customs, ctx);
      if (!choice) continue;
      queue = queue.slice(k);
      region.frames = [];
      applyTemplate(project.format, sheet, region, choice.template, [], ctx);
      choice.order.forEach((photoIdx, frameIdx) => {
        region.frames[frameIdx].placement = newPlacement(group[photoIdx].id, opts.tone);
      });
      placed += k;
    }
    sheetIndex++;
  }
  return placed;
}

function bestTemplate(project: Project, sheet: Sheet, region: Region, group: Photo[], customs: CustomLayout[], ctx: LayoutCtx): { template: Template; order: number[] } | null {
  const rb = regionBoxMm(project.format, sheet, region.side);
  const candidates = templatesForRegion(project.format, region.side, customs).filter((t) => templateCount(t) === group.length);
  let best: { template: Template; order: number[]; score: number } | null = null;
  const photoAspects = group.map((p) => Math.log(p.width / p.height));
  for (const t of candidates) {
    const rects = templateRects(t, rb.w, rb.h, regionMarginMm(project.format, region), regionGapMm(project.format, region), bindingSides(ctx));
    const frameAspects = rects.map((r) => {
      const b = frameBoxMm(project.format, sheet, region.side, r);
      return Math.log(b.w / b.h);
    });
    const { order, cost } = assign(frameAspects, photoAspects);
    // Prefer full-bleed singles only occasionally: slight penalty keeps variety tasteful.
    const penalty = t.kind === 'grid' && t.marginScale === 0 ? 0.15 : 0;
    const score = cost + penalty;
    if (!best || score < best.score) best = { template: t, order, score };
  }
  return best ? { template: best.template, order: best.order } : null;
}

/** Minimal-cost matching of photos to frames (exhaustive up to 6, greedy beyond). */
function assign(frames: number[], photos: number[]): { order: number[]; cost: number } {
  const n = frames.length;
  if (n <= 6) {
    let bestOrder: number[] = [];
    let bestCost = Infinity;
    const perm = (prefix: number[], rest: number[]) => {
      if (!rest.length) {
        const c = prefix.reduce((s, p, i) => s + Math.abs(frames[i] - photos[p]), 0);
        // Keep chronological order when costs tie.
        const tie = prefix.reduce((s, p, i) => s + Math.abs(p - i) * 1e-4, 0);
        if (c + tie < bestCost) {
          bestCost = c + tie;
          bestOrder = prefix;
        }
        return;
      }
      rest.forEach((r, i) => perm([...prefix, r], [...rest.slice(0, i), ...rest.slice(i + 1)]));
    };
    perm([], photos.map((_, i) => i));
    return { order: bestOrder, cost: bestCost };
  }
  const used = new Set<number>();
  const order: number[] = [];
  let cost = 0;
  for (let i = 0; i < n; i++) {
    let bi = -1;
    let bc = Infinity;
    photos.forEach((a, j) => {
      if (used.has(j)) return;
      const c = Math.abs(frames[i] - a);
      if (c < bc) {
        bc = c;
        bi = j;
      }
    });
    used.add(bi);
    order.push(bi);
    cost += bc;
  }
  return { order, cost };
}
