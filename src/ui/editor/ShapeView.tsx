import { memo } from 'react';
import type { AlbumFormat, Rect, Region, Shape, Sheet } from '../../model/types';
import { PT_TO_MM, rectToBox, regionBoxMm, regionMarginMm } from '../../model/geometry';
import { dashPattern, lineEnds } from '../../model/graphics';
import { useUI } from '../../store/uiStore';
import { useProjectStore } from '../../store/projectStore';
import { snapTargetsFor, useRectDrag, type Handle } from './boxEdit';

const BOX_HANDLES: { h: Handle; fx: number; fy: number; cursor: string }[] = [
  { h: 'nw', fx: 0, fy: 0, cursor: 'nwse-resize' },
  { h: 'n', fx: 0.5, fy: 0, cursor: 'ns-resize' },
  { h: 'ne', fx: 1, fy: 0, cursor: 'nesw-resize' },
  { h: 'e', fx: 1, fy: 0.5, cursor: 'ew-resize' },
  { h: 'se', fx: 1, fy: 1, cursor: 'nwse-resize' },
  { h: 's', fx: 0.5, fy: 1, cursor: 'ns-resize' },
  { h: 'sw', fx: 0, fy: 1, cursor: 'nesw-resize' },
  { h: 'w', fx: 0, fy: 0.5, cursor: 'ew-resize' },
];

/** Writes a shape's rect back to the project. */
function setRect(sheetId: string, regionId: string, shapeId: string, r: Rect) {
  useProjectStore.getState().update((d) => {
    const s = d.sheets
      .find((x) => x.id === sheetId)
      ?.regions.find((x) => x.id === regionId)
      ?.shapes.find((x) => x.id === shapeId);
    if (s) s.rect = r;
  });
}

/**
 * A line or a box on a page. Drawn as SVG over the whole region (so lines may run anywhere);
 * only the stroke, the fill and the handles take the pointer.
 */
export const ShapeView = memo(function ShapeView({ shape, region, sheet, format, scale, interactive }: { shape: Shape; region: Region; sheet: Sheet; format: AlbumFormat; scale: number; interactive: boolean }) {
  const rb = regionBoxMm(format, sheet, region.side);
  const b = format.bleedMm;
  const selected = useUI((s) => s.selection.type === 'shape' && s.selection.shapeId === shape.id);
  const select = useUI((s) => s.select);
  const width = shape.strokePt * PT_TO_MM * scale;
  const { dash, cap } = dashPattern(shape.dash, width);
  const local = { x: 0, y: 0, w: rb.w * scale, h: rb.h * scale };
  const hit = Math.max(width, 10);
  const pick = () => select({ type: 'shape', regionId: region.id, shapeId: shape.id });

  const dragBox = useRectDrag({
    rect: shape.rect,
    regionMm: rb,
    scale,
    regionKey: region.id,
    targets: () =>
      snapTargetsFor(
        rb.w,
        rb.h,
        regionMarginMm(format, region),
        0,
        region.frames.map((f) => rectToBox(f.rect, { x: 0, y: 0, w: rb.w, h: rb.h })),
      ),
    apply: (r) => setRect(sheet.id, region.id, shape.id, r),
  });

  /** Moves the whole line, or one of its ends (Shift keeps it at a multiple of 45 degrees). */
  const dragLine = (e: React.PointerEvent, which: 'move' | 'a' | 'b') => {
    e.stopPropagation();
    e.preventDefault();
    pick();
    const start = { ...shape.rect };
    const sx = e.clientX;
    const sy = e.clientY;
    const store = useProjectStore.getState();
    store.beginGesture();
    const el = e.currentTarget as Element;
    el.setPointerCapture(e.pointerId);
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / scale / rb.w;
      const dy = (ev.clientY - sy) / scale / rb.h;
      let ax = start.x;
      let ay = start.y;
      let bx = start.x + start.w;
      let by = start.y + start.h;
      if (which === 'move') {
        // Keep both ends on the page.
        const mx = Math.max(-Math.min(ax, bx), Math.min(1 - Math.max(ax, bx), dx));
        const my = Math.max(-Math.min(ay, by), Math.min(1 - Math.max(ay, by), dy));
        ax += mx;
        bx += mx;
        ay += my;
        by += my;
      } else {
        const [fx, fy] = which === 'a' ? [bx, by] : [ax, ay];
        let px = clamp((which === 'a' ? ax : bx) + dx);
        let py = clamp((which === 'a' ? ay : by) + dy);
        if (ev.shiftKey) {
          // Snap the angle (measured in mm) to 45 degree steps around the fixed end.
          const vx = (px - fx) * rb.w;
          const vy = (py - fy) * rb.h;
          const len = Math.hypot(vx, vy);
          const ang = Math.round(Math.atan2(vy, vx) / (Math.PI / 4)) * (Math.PI / 4);
          px = clamp(fx + (Math.cos(ang) * len) / rb.w);
          py = clamp(fy + (Math.sin(ang) * len) / rb.h);
        }
        if (which === 'a') [ax, ay] = [px, py];
        else [bx, by] = [px, py];
      }
      setRect(sheet.id, region.id, shape.id, { x: ax, y: ay, w: bx - ax, h: by - ay });
    };
    const up = () => {
      el.removeEventListener('pointermove', move as EventListener);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      useProjectStore.getState().endGesture();
    };
    el.addEventListener('pointermove', move as EventListener);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  // An outline box takes the pointer on its edge only, so photos inside it stay reachable.
  const events = (fn: (e: React.PointerEvent) => void, area: 'all' | 'stroke' = 'all') => (interactive ? { onPointerDown: fn, style: { pointerEvents: area, cursor: 'move' } } : {});
  let body: React.ReactNode;
  if (shape.kind === 'line') {
    const e = lineEnds(shape.rect, local);
    body = (
      <>
        <line x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} stroke={shape.stroke} strokeWidth={width} strokeDasharray={dash.join(' ') || undefined} strokeLinecap={cap} />
        {interactive && <line className="shape-hit" x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} stroke="transparent" strokeWidth={hit} {...events((ev) => dragLine(ev, 'move'))} />}
        {interactive && selected && (
          <>
            <line x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} stroke="var(--focus)" strokeWidth={1} strokeDasharray="4 3" pointerEvents="none" />
            <circle className="shape-handle" data-end="a" cx={e.x1} cy={e.y1} r={6} {...events((ev) => dragLine(ev, 'a'))} />
            <circle className="shape-handle" data-end="b" cx={e.x2} cy={e.y2} r={6} {...events((ev) => dragLine(ev, 'b'))} />
          </>
        )}
      </>
    );
  } else {
    const r = rectToBox(shape.rect, local);
    body = (
      <>
        <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={shape.fill ?? 'none'} stroke={width > 0 ? shape.stroke : 'none'} strokeWidth={width} strokeDasharray={dash.join(' ') || undefined} strokeLinecap={cap} />
        {interactive && (
          <rect
            className="shape-hit"
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            fill={shape.fill ? 'transparent' : 'none'}
            stroke="transparent"
            strokeWidth={hit}
            {...events(
              (ev) => {
                pick();
                dragBox(ev, 'move');
              },
              shape.fill ? 'all' : 'stroke',
            )}
          />
        )}
        {interactive && selected && (
          <>
            <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke="var(--focus)" strokeWidth={1} strokeDasharray="4 3" pointerEvents="none" />
            {BOX_HANDLES.map(({ h, fx, fy, cursor }) => (
              <rect key={h} className="shape-handle" x={r.x + fx * r.w - 5} y={r.y + fy * r.h - 5} width={10} height={10} onPointerDown={(ev) => dragBox(ev, h)} style={{ pointerEvents: 'all', cursor }} />
            ))}
          </>
        )}
      </>
    );
  }
  return (
    <svg className="shape" data-shape={shape.id} data-kind={shape.kind} width={local.w} height={local.h} style={{ left: (rb.x + b) * scale, top: (rb.y + b) * scale }} onClick={(e) => e.stopPropagation()}>
      {body}
    </svg>
  );
});
