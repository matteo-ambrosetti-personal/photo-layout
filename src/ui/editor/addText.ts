import type { Box } from '../../model/geometry';
import { newTextBox } from '../../model/graphics';
import { uid } from '../../model/ops';
import type { Region, Sheet } from '../../model/types';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';

/**
 * Adds a text box to a page and selects it. `at` is a point on the page (0 to 1, from a
 * double-click); without it the text goes across the middle.
 */
export function addTextAt(sheet: Sheet, region: Region, rb: Box, at?: { x: number; y: number }): void {
  const id = uid();
  const t = newTextBox(id, region, rb, at);
  useProjectStore.getState().update((d) =>
    d.sheets
      .find((s) => s.id === sheet.id)
      ?.regions.find((x) => x.id === region.id)
      ?.texts.push(t),
  );
  useUI.getState().select({ type: 'text', regionId: region.id, textId: id });
}

/** The point of a double-click as a fraction of the page, from an element that starts at `originMm` on the sheet. */
export function pointOnPage(e: React.MouseEvent, originMm: { x: number; y: number }, rb: Box, scale: number): { x: number; y: number } {
  const r = e.currentTarget.getBoundingClientRect();
  return { x: (originMm.x + (e.clientX - r.left) / scale - rb.x) / rb.w, y: (originMm.y + (e.clientY - r.top) / scale - rb.y) / rb.h };
}
