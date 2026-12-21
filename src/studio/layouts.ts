import { BUILTIN_TEMPLATES, templateCount, templateRects, type GridTemplate } from '../model/templates';
import type { Box } from '../model/geometry';

export const SINGLE = 'p1-margin';

/** Album Studio's page layouts, without those that only change its margins: here the border and gap do that. */
export const LAYOUTS = BUILTIN_TEMPLATES.filter((t): t is GridTemplate => t.kind === 'grid' && t.scope === 'page' && t.marginScale !== 0 && templateCount(t) > 0 && templateCount(t) <= 9 && !['p1-framed', 'p1-caption'].includes(t.id));

export const COUNTS = [...new Set(LAYOUTS.map(templateCount))].sort((a, b) => a - b);

export const layoutOf = (id: string): GridTemplate => LAYOUTS.find((t) => t.id === id) ?? LAYOUTS.find((t) => t.id === SINGLE)!;
export const placesIn = (id: string): number => templateCount(layoutOf(id));

/** The frames of a layout inside an area, in the area's units. */
export function framesIn(id: string, area: Box, gap: number): Box[] {
  return templateRects(layoutOf(id), area.w, area.h, 0, gap).map((r) => ({ x: area.x + r.x * area.w, y: area.y + r.y * area.h, w: r.w * area.w, h: r.h * area.h }));
}
