import { useCallback, useRef } from 'react';
import { rectToBox, type Box } from '../../model/geometry';
import type { Rect, Region } from '../../model/types';
import { useProjectStore } from '../../store/projectStore';
import { create } from 'zustand';

export type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export interface SnapTargets {
  xs: number[];
  ys: number[];
}

/** Snap guides currently shown (in region-local mm). */
export const useSnapLines = create<{ lines: { axis: 'x' | 'y'; pos: number; regionKey: string }[]; set(l: { axis: 'x' | 'y'; pos: number; regionKey: string }[]): void }>((set) => ({
  lines: [],
  set: (lines) => set({ lines }),
}));

const MIN_MM = 8;

/**
 * Moves or resizes a rectangle (in region-local mm) and snaps its edges and
 * centre to the given targets. Returns the new box and the snap lines hit.
 */
export function editBox(start: Box, handle: Handle, dx: number, dy: number, region: { w: number; h: number }, targets: SnapTargets, threshold: number, keepAspect = false): { box: Box; snaps: { axis: 'x' | 'y'; pos: number }[] } {
  let { x, y, w, h } = start;
  const snaps: { axis: 'x' | 'y'; pos: number }[] = [];
  const snap = (v: number, list: number[]) => {
    let best = v;
    let dist = threshold;
    for (const t of list) {
      const d = Math.abs(t - v);
      if (d < dist) {
        dist = d;
        best = t;
      }
    }
    return best;
  };
  if (handle === 'move') {
    x += dx;
    y += dy;
    const candX = [x, x + w / 2, x + w];
    const candY = [y, y + h / 2, y + h];
    let bestDx = 0;
    let bestX = Infinity;
    candX.forEach((c) => {
      const s = snap(c, targets.xs);
      if (s !== c && Math.abs(s - c) < Math.abs(bestX)) {
        bestX = s - c;
        bestDx = s;
      }
    });
    if (bestX !== Infinity) {
      x += bestX;
      snaps.push({ axis: 'x', pos: bestDx });
    }
    let bestY = Infinity;
    let bestDy = 0;
    candY.forEach((c) => {
      const s = snap(c, targets.ys);
      if (s !== c && Math.abs(s - c) < Math.abs(bestY)) {
        bestY = s - c;
        bestDy = s;
      }
    });
    if (bestY !== Infinity) {
      y += bestY;
      snaps.push({ axis: 'y', pos: bestDy });
    }
    x = Math.min(region.w - Math.min(w, region.w), Math.max(0, x));
    y = Math.min(region.h - Math.min(h, region.h), Math.max(0, y));
    return { box: { x, y, w, h }, snaps };
  }
  let x0 = x;
  let y0 = y;
  let x1 = x + w;
  let y1 = y + h;
  if (handle.includes('w')) x0 = snapEdge(x0 + dx, targets.xs, snap, snaps, 'x');
  if (handle.includes('e')) x1 = snapEdge(x1 + dx, targets.xs, snap, snaps, 'x');
  if (handle.includes('n')) y0 = snapEdge(y0 + dy, targets.ys, snap, snaps, 'y');
  if (handle.includes('s')) y1 = snapEdge(y1 + dy, targets.ys, snap, snaps, 'y');
  x0 = Math.max(0, Math.min(x0, x1 - MIN_MM));
  y0 = Math.max(0, Math.min(y0, y1 - MIN_MM));
  x1 = Math.min(region.w, Math.max(x1, x0 + MIN_MM));
  y1 = Math.min(region.h, Math.max(y1, y0 + MIN_MM));
  if (keepAspect && handle.length === 2) {
    const ratio = start.w / start.h;
    const nw = x1 - x0;
    const nh = nw / ratio;
    if (handle.includes('n')) y0 = y1 - nh;
    else y1 = y0 + nh;
  }
  return { box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, snaps };
}

function snapEdge(v: number, list: number[], snap: (v: number, l: number[]) => number, snaps: { axis: 'x' | 'y'; pos: number }[], axis: 'x' | 'y') {
  const s = snap(v, list);
  if (s !== v) snaps.push({ axis, pos: s });
  return s;
}

/**
 * Keeps a box out of a vertical keep-out band (the binding margin), all in region mm. Moving
 * slides the box out of the band; resizing stops the edge at the band.
 */
export function avoidZone(box: Box, handle: Handle, zone: Box | null, regionW: number): Box {
  if (!zone) return box;
  const z0 = zone.x;
  const z1 = zone.x + zone.w;
  if (box.x + box.w <= z0 + 0.01 || box.x >= z1 - 0.01) return box;
  const atLeft = z0 <= 0.01;
  let { x, w } = box;
  if (handle === 'move') {
    if (atLeft) x = z1;
    else x = z0 - w;
    if (x < 0 || x + w > regionW) {
      // too wide to slide out: shrink to the free side
      x = atLeft ? z1 : Math.max(0, x);
      w = atLeft ? Math.min(w, regionW - z1) : Math.min(w, z0 - x);
    }
  } else if (atLeft) {
    const right = x + w;
    x = z1;
    w = Math.max(MIN_MM, right - z1);
  } else {
    w = Math.max(MIN_MM, z0 - x);
  }
  return { ...box, x, w };
}

export function snapTargetsFor(regionW: number, regionH: number, marginMm: number, gapMm: number, others: Box[]): SnapTargets {
  const xs = [0, marginMm, regionW / 2, regionW - marginMm, regionW];
  const ys = [0, marginMm, regionH / 2, regionH - marginMm, regionH];
  for (const o of others) {
    xs.push(o.x, o.x + o.w, o.x + o.w / 2, o.x - gapMm, o.x + o.w + gapMm);
    ys.push(o.y, o.y + o.h, o.y + o.h / 2, o.y - gapMm, o.y + o.h + gapMm);
  }
  return { xs, ys };
}

/**
 * What a text, line or box snaps to on its page: the edges, margins and middle of the page,
 * and the edges and centres of the photos, texts, lines and boxes on it (all but `skipId`).
 */
export function pageSnapTargets(region: Region, rb: { w: number; h: number }, marginMm: number, skipId: string): SnapTargets {
  const local = { x: 0, y: 0, w: rb.w, h: rb.h };
  const bounds = (b: Box): Box => ({ x: Math.min(b.x, b.x + b.w), y: Math.min(b.y, b.y + b.h), w: Math.abs(b.w), h: Math.abs(b.h) });
  const boxes = [
    ...region.frames.map((f) => rectToBox(f.rect, local)),
    ...region.texts.filter((t) => t.id !== skipId).map((t) => rectToBox(t.rect, local)),
    ...(region.shapes ?? []).filter((s) => s.id !== skipId).map((s) => bounds(rectToBox(s.rect, local))),
  ];
  return snapTargetsFor(rb.w, rb.h, marginMm, 0, boxes);
}

/** Snaps a point (mm) to the nearest target on each axis within `threshold` mm. */
export function snapPoint(x: number, y: number, targets: SnapTargets, threshold: number): { x: number; y: number; snaps: { axis: 'x' | 'y'; pos: number }[] } {
  const near = (v: number, list: number[]) => list.reduce((best, t) => (Math.abs(t - v) < Math.abs(best - v) ? t : best), Infinity);
  const nx = near(x, targets.xs);
  const ny = near(y, targets.ys);
  const snaps: { axis: 'x' | 'y'; pos: number }[] = [];
  if (Math.abs(nx - x) < threshold) snaps.push({ axis: 'x', pos: (x = nx) });
  if (Math.abs(ny - y) < threshold) snaps.push({ axis: 'y', pos: (y = ny) });
  return { x, y, snaps };
}

/**
 * Pointer handling for moving/resizing a rect stored normalised to its region.
 * `apply` receives the new normalised rect and must write it to the project.
 */
export function useRectDrag(opts: {
  rect: Rect;
  regionMm: { w: number; h: number };
  scale: number;
  targets: () => SnapTargets;
  regionKey: string;
  /** A band the box may not enter (the binding margin), region mm. */
  keepOut?: Box | null;
  apply(r: Rect): void;
}) {
  const ref = useRef(opts);
  ref.current = opts;
  return useCallback((e: React.PointerEvent, handle: Handle) => {
    e.stopPropagation();
    e.preventDefault();
    const o = ref.current;
    const startX = e.clientX;
    const startY = e.clientY;
    const start: Box = { x: o.rect.x * o.regionMm.w, y: o.rect.y * o.regionMm.h, w: o.rect.w * o.regionMm.w, h: o.rect.h * o.regionMm.h };
    const targets = o.targets();
    const store = useProjectStore.getState();
    store.beginGesture();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const c = ref.current;
      const dx = (ev.clientX - startX) / c.scale;
      const dy = (ev.clientY - startY) / c.scale;
      const edited = editBox(start, handle, dx, dy, c.regionMm, ev.altKey ? { xs: [], ys: [] } : targets, 6 / c.scale, ev.shiftKey);
      const snaps = edited.snaps;
      const box = avoidZone(edited.box, handle, c.keepOut ?? null, c.regionMm.w);
      c.apply({ x: box.x / c.regionMm.w, y: box.y / c.regionMm.h, w: box.w / c.regionMm.w, h: box.h / c.regionMm.h });
      useSnapLines.getState().set(snaps.map((s) => ({ ...s, regionKey: c.regionKey })));
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      useSnapLines.getState().set([]);
      useProjectStore.getState().endGesture();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }, []);
}

/** Resize handles: a 20 px area takes the pointer around a smaller square that shows (see `.handle` in the CSS). */
export const HANDLES: { h: Handle; style: React.CSSProperties; cursor: string }[] = [
  { h: 'nw', style: { left: -10, top: -10 }, cursor: 'nwse-resize' },
  { h: 'n', style: { left: 'calc(50% - 10px)', top: -10 }, cursor: 'ns-resize' },
  { h: 'ne', style: { right: -10, top: -10 }, cursor: 'nesw-resize' },
  { h: 'e', style: { right: -10, top: 'calc(50% - 10px)' }, cursor: 'ew-resize' },
  { h: 'se', style: { right: -10, bottom: -10 }, cursor: 'nwse-resize' },
  { h: 's', style: { left: 'calc(50% - 10px)', bottom: -10 }, cursor: 'ns-resize' },
  { h: 'sw', style: { left: -10, bottom: -10 }, cursor: 'nesw-resize' },
  { h: 'w', style: { left: -10, top: 'calc(50% - 10px)' }, cursor: 'ew-resize' },
];
