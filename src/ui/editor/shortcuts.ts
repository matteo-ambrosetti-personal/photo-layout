import { useEffect } from 'react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { duplicateItem, findFrame } from '../../model/ops';
import { moveRect } from '../../model/graphics';
import { regionBoxMm } from '../../model/geometry';
import type { Rotation } from '../../model/types';

export const SHORTCUTS: [string, string][] = [
  ['Cmd/Ctrl + Z', 'Undo'],
  ['Shift + Cmd/Ctrl + Z', 'Redo'],
  ['← / →', 'Previous / next page (when no text, line or box is selected)'],
  ['Arrow keys', 'Move the selected text, line or box by 1 mm (10 mm with Shift)'],
  ['Cmd/Ctrl + D', 'Duplicate the selected text, line or box'],
  ['Enter or double-click', 'Crop the selected photo (drag to move, scroll to zoom)'],
  ['Esc', 'Finish cropping / deselect'],
  ['B', 'Toggle black & white on the selected photo'],
  ['R / Shift + R', 'Rotate the selected photo right / left'],
  ['F', 'Toggle fill / fit'],
  ['Delete', 'Remove the photo, text, line or box (or the frame in edit mode)'],
  ['E', 'Change frames by hand (on / off)'],
  ['P', 'Preview the finished book full screen (Esc closes)'],
  ['G', 'Toggle guides'],
  ['Shift while resizing', 'Keep proportions'],
  ['Alt while moving', 'Disable snapping'],
  ['?', 'Show this list'],
];

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function useShortcuts() {
  useEffect(() => {
    // Holding or tapping an arrow key is one move: one undo step until the keys are let go.
    let nudging = false;
    const stopNudge = () => {
      if (!nudging) return;
      nudging = false;
      useProjectStore.getState().endGesture();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key in ARROWS) stopNudge();
    };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]')) return;
      const ui = useUI.getState();
      if (ui.dialog || ui.preview) return;
      const store = useProjectStore.getState();
      const project = store.project;
      if (!project) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        store.redo();
        return;
      }
      const sheet = project.sheets[ui.sheetIndex];
      const sel = ui.selection;
      const item = sel.type === 'text' ? { kind: 'text' as const, id: sel.textId } : sel.type === 'shape' ? { kind: 'shape' as const, id: sel.shapeId } : null;
      if (mod && e.key.toLowerCase() === 'd' && ui.layoutView === 'design') {
        // Also keeps Chrome from bookmarking the page.
        e.preventDefault();
        if (!item || sel.type === 'none') return;
        let copy: string | null = null;
        store.update((d) => void (copy = duplicateItem(d, ui.sheetIndex, sel.regionId, item.kind, item.id)));
        const c = copy as string | null;
        if (c) ui.select(item.kind === 'text' ? { type: 'text', regionId: sel.regionId, textId: c } : { type: 'shape', regionId: sel.regionId, shapeId: c });
        return;
      }
      if (mod) return;
      if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        ui.setPreview(true);
        return;
      }
      // The previews have their own keys (the finished book turns pages with the arrows).
      if (ui.layoutView !== 'design') return;
      if (item && sheet && e.key in ARROWS && sel.type !== 'none') {
        e.preventDefault();
        const region = sheet.regions.find((r) => r.id === sel.regionId);
        if (!region) return;
        const rb = regionBoxMm(project.format, sheet, region.side);
        const [dx, dy] = ARROWS[e.key];
        const step = e.shiftKey ? 10 : 1;
        if (!nudging) {
          store.beginGesture();
          nudging = true;
        }
        store.update(
          (d) => {
            const r = d.sheets[ui.sheetIndex].regions.find((x) => x.id === sel.regionId);
            const x = item.kind === 'text' ? r?.texts.find((t) => t.id === item.id) : r?.shapes.find((t) => t.id === item.id);
            if (x) x.rect = moveRect(x.rect, rb, dx * step, dy * step);
          },
          { history: false },
        );
        return;
      }
      const withPlacement = (fn: (p: NonNullable<ReturnType<typeof findFrame>>['placement'] & object) => void) => {
        if (sel.type !== 'frame' || !sheet) return false;
        store.update((d) => {
          const f = findFrame(d, sheet.id, sel.regionId, sel.frameId);
          if (f?.placement) fn(f.placement);
        });
        return true;
      };
      switch (e.key) {
        case 'ArrowLeft':
          if (ui.sheetIndex > 0) ui.setSheet(ui.sheetIndex - 1);
          break;
        case 'ArrowRight':
          if (ui.sheetIndex < project.sheets.length - 1) ui.setSheet(ui.sheetIndex + 1);
          break;
        case 'Escape':
          if (ui.cropFrameId) ui.setCrop(null);
          else ui.select({ type: 'none' });
          break;
        case 'Enter':
          if (sel.type === 'frame') ui.setCrop(ui.cropFrameId ? null : sel.frameId);
          break;
        case 'b':
        case 'B':
          withPlacement((p) => (p.tone = p.tone === 'colour' ? 'bw-neutral' : 'colour'));
          break;
        case 'r':
        case 'R':
          withPlacement((p) => (p.rotation = ((p.rotation + (e.shiftKey ? 270 : 90)) % 360) as Rotation));
          break;
        case 'f':
        case 'F':
          withPlacement((p) => ((p.fit = p.fit === 'cover' ? 'contain' : 'cover'), (p.zoom = 1)));
          break;
        case 'e':
        case 'E':
          ui.setLayoutEdit(!ui.layoutEdit);
          break;
        case 'g':
        case 'G':
          store.update((d) => void (d.settings.showGuides = !d.settings.showGuides), { history: false });
          break;
        case '?':
          ui.openDialog('shortcuts');
          break;
        case 'Delete':
        case 'Backspace': {
          if (!sheet) break;
          if (sel.type === 'text') {
            store.update((d) => {
              const r = d.sheets[ui.sheetIndex].regions.find((x) => x.id === sel.regionId);
              if (r) r.texts = r.texts.filter((x) => x.id !== sel.textId);
            });
            ui.select({ type: 'none' });
          } else if (sel.type === 'shape') {
            store.update((d) => {
              const r = d.sheets[ui.sheetIndex].regions.find((x) => x.id === sel.regionId);
              if (r) r.shapes = r.shapes.filter((x) => x.id !== sel.shapeId);
            });
            ui.select({ type: 'none' });
          } else if (sel.type === 'frame') {
            const f = findFrame(project, sheet.id, sel.regionId, sel.frameId);
            store.update((d) => {
              const r = d.sheets[ui.sheetIndex].regions.find((x) => x.id === sel.regionId);
              if (!r) return;
              if (f?.placement) {
                const ff = r.frames.find((x) => x.id === sel.frameId);
                if (ff) ff.placement = null;
              } else if (ui.layoutEdit) {
                r.frames = r.frames.filter((x) => x.id !== sel.frameId);
                r.templateId = null;
              }
            });
          }
          break;
        }
        default:
          return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', stopNudge);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', stopNudge);
      stopNudge();
    };
  }, []);
}
