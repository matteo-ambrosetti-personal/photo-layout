import { memo, useMemo, useRef, type CSSProperties } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { ImagePlus } from 'lucide-react';
import type { AlbumFormat, Frame, Photo, Placement, Region, Sheet } from '../../model/types';
import { dpiLevel, frameBoxMm, frameDpi, layoutPlacement, regionBoxMm, regionGapMm, regionMarginMm, rectToBox, toneFilter, type Box } from '../../model/geometry';
import { usePhotoUrl } from '../components/common';
import { useUI } from '../../store/uiStore';
import { useProjectStore } from '../../store/projectStore';
import { findFrame } from '../../model/ops';
import { HANDLES, snapTargetsFor, useRectDrag } from './boxEdit';
import { useSoftProof } from './softProof';
import { addTextAt, pointOnPage } from './addText';

/** The image inside a frame, positioned exactly like the export renderer does. */
export function PlacedImage({ placement, photo, w, h, url, ghost }: { placement: Placement; photo: Photo; w: number; h: number; url: string | null; ghost?: boolean }) {
  const l = layoutPlacement(w, h, photo.width, photo.height, placement);
  const swap = placement.rotation === 90 || placement.rotation === 270;
  const iw = swap ? l.display.h : l.display.w;
  const ih = swap ? l.display.w : l.display.h;
  if (!url) return null;
  return (
    <div className={`img-wrap ${ghost ? 'ghost' : ''}`} style={{ left: l.display.x, top: l.display.y, width: l.display.w, height: l.display.h }}>
      <img
        src={url}
        alt=""
        draggable={false}
        style={{
          width: iw,
          height: ih,
          transform: `translate(-50%, -50%) scaleX(${placement.flipH ? -1 : 1}) rotate(${placement.rotation}deg)`,
          filter: toneFilter(placement),
        }}
      />
    </div>
  );
}

export const StaticFrame = memo(function StaticFrame({ frame, photo, style, quality }: { frame: Frame; photo?: Photo; style: CSSProperties; quality: 'proxy' | 'thumb' }) {
  const version = useProjectStore((s) => (frame.placement ? s.blobVersion[frame.placement.photoId] ?? 0 : 0));
  const url = useSoftProof(frame.placement?.photoId, quality, usePhotoUrl(frame.placement?.photoId, quality, version), version);
  const w = Number(style.width);
  const h = Number(style.height);
  return (
    <div className={`frame ${frame.placement ? '' : 'empty'}`} style={{ ...style, cursor: 'inherit' }}>
      {frame.placement && photo && <PlacedImage placement={frame.placement} photo={photo} w={w} h={h} url={url} />}
    </div>
  );
});

let lastWheelAt = 0;

interface FrameViewProps {
  sheet: Sheet;
  region: Region;
  frame: Frame;
  photo?: Photo;
  style: CSSProperties;
  /** The binding margin, region mm: frames edited by hand stay out of it. */
  keepOut?: Box | null;
  scale: number;
  format: AlbumFormat;
}

export const FrameView = memo(function FrameView({ sheet, region, frame, photo, style, keepOut, scale, format }: FrameViewProps) {
  const addr = useMemo(() => ({ sheetId: sheet.id, regionId: region.id, frameId: frame.id }), [sheet.id, region.id, frame.id]);
  const selected = useUI((s) => s.selection.type === 'frame' && s.selection.frameId === frame.id);
  const cropping = useUI((s) => s.cropFrameId === frame.id);
  const layoutEdit = useUI((s) => s.layoutEdit);
  const select = useUI((s) => s.select);
  const setCrop = useUI((s) => s.setCrop);
  const version = useProjectStore((s) => (frame.placement ? s.blobVersion[frame.placement.photoId] ?? 0 : 0));
  const url = useSoftProof(frame.placement?.photoId, 'proxy', usePhotoUrl(frame.placement?.photoId, 'proxy', version), version);
  const status = useProjectStore((s) => (frame.placement ? s.linkStatus[frame.placement.photoId] : undefined));

  const dragDisabled = !frame.placement || cropping || layoutEdit;
  const drag = useDraggable({ id: `frame:${frame.id}`, data: { type: 'frame', addr, photoId: frame.placement?.photoId }, disabled: dragDisabled });
  const drop = useDroppable({ id: `drop-frame:${frame.id}`, data: { type: 'frame', addr } });

  const w = Number(style.width);
  const h = Number(style.height);
  const p = frame.placement;
  const dpi = frameDpi(format, sheet, region.side, frame, photo);
  const level = dpi ? dpiLevel(dpi) : null;

  // ----- crop: pan with pointer, zoom with wheel -----
  const panStart = useRef<{ x: number; y: number; cx: number; cy: number; dw: number; dh: number } | null>(null);
  const onCropPointerDown = (e: React.PointerEvent) => {
    if (!cropping || !p || !photo) return;
    e.stopPropagation();
    const l = layoutPlacement(w, h, photo.width, photo.height, p);
    panStart.current = { x: e.clientX, y: e.clientY, cx: l.cx, cy: l.cy, dw: l.display.w, dh: l.display.h };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    useProjectStore.getState().beginGesture();
  };
  const onCropPointerMove = (e: React.PointerEvent) => {
    const st = panStart.current;
    if (!st || !p || !photo) return;
    const cx = st.cx - (e.clientX - st.x) / st.dw;
    const cy = st.cy - (e.clientY - st.y) / st.dh;
    const l = layoutPlacement(w, h, photo.width, photo.height, { ...p, cx, cy });
    useProjectStore.getState().update((d) => {
      const f = findFrame(d, addr.sheetId, addr.regionId, addr.frameId);
      if (f?.placement) {
        f.placement.cx = l.cx;
        f.placement.cy = l.cy;
      }
    });
  };
  const onCropPointerUp = () => {
    if (panStart.current) useProjectStore.getState().endGesture();
    panStart.current = null;
  };
  const onWheel = (e: React.WheelEvent) => {
    if (!cropping || !p) return;
    e.stopPropagation();
    const z = Math.min(8, Math.max(p.fit === 'contain' ? 0.3 : 1, p.zoom * Math.exp(-e.deltaY * 0.0025)));
    const history = Date.now() - lastWheelAt > 600;
    lastWheelAt = Date.now();
    useProjectStore.getState().update(
      (d) => {
        const f = findFrame(d, addr.sheetId, addr.regionId, addr.frameId);
        if (f?.placement) f.placement.zoom = z;
      },
      { history },
    );
  };

  // ----- layout edit: move / resize the frame -----
  const regionBox = regionBoxMm(format, sheet, region.side);
  const startEdit = useRectDrag({
    rect: frame.rect,
    regionMm: regionBox,
    scale,
    regionKey: region.id,
    keepOut,
    targets: () =>
      snapTargetsFor(
        regionBox.w,
        regionBox.h,
        regionMarginMm(format, region),
        regionGapMm(format, region),
        region.frames.filter((f) => f.id !== frame.id).map((f) => rectToBox(f.rect, { x: 0, y: 0, w: regionBox.w, h: regionBox.h })),
      ),
    apply: (r) =>
      useProjectStore.getState().update((d) => {
        const f = findFrame(d, addr.sheetId, addr.regionId, addr.frameId);
        const reg = d.sheets.find((s) => s.id === addr.sheetId)?.regions.find((x) => x.id === addr.regionId);
        if (f && reg) {
          f.rect = r;
          reg.templateId = null;
        }
      }),
  });

  const setRefs = (el: HTMLDivElement | null) => {
    drag.setNodeRef(el);
    drop.setNodeRef(el);
  };

  const classes = ['frame', p ? '' : 'empty', selected ? 'selected' : '', cropping ? 'cropping' : '', drop.isOver && !drag.isDragging ? 'drop-target' : ''].join(' ');
  return (
    <div
      ref={setRefs}
      className={classes}
      style={{ ...style, opacity: drag.isDragging ? 0.4 : 1, cursor: layoutEdit ? 'move' : cropping ? 'move' : p ? 'grab' : 'pointer' }}
      {...(dragDisabled ? {} : drag.listeners)}
      {...(dragDisabled ? {} : drag.attributes)}
      tabIndex={0}
      role="button"
      aria-label={p ? `Frame with ${photo?.fileName ?? 'photo'}` : 'Empty frame'}
      data-frame={frame.id}
      onClick={(e) => {
        e.stopPropagation();
        if (!selected) select({ type: 'frame', regionId: region.id, frameId: frame.id });
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (p && !layoutEdit) setCrop(cropping ? null : frame.id);
        // An empty frame: text where it was double-clicked, as on a bare part of the page.
        else if (!p && !layoutEdit) {
          const rb = regionBoxMm(format, sheet, region.side);
          addTextAt(sheet, region, rb, pointOnPage(e, frameBoxMm(format, sheet, region.side, frame.rect), rb, scale));
        }
      }}
      onPointerDown={(e) => {
        if (layoutEdit) {
          select({ type: 'frame', regionId: region.id, frameId: frame.id });
          startEdit(e, 'move');
          return;
        }
        if (cropping) onCropPointerDown(e);
        else drag.listeners?.onPointerDown?.(e);
      }}
      onPointerMove={cropping ? onCropPointerMove : undefined}
      onPointerUp={cropping ? onCropPointerUp : undefined}
      onWheel={onWheel}
    >
      {p && photo ? (
        cropping ? (
          <>
            <PlacedImage placement={p} photo={photo} w={w} h={h} url={url} ghost />
            <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
              <PlacedImage placement={p} photo={photo} w={w} h={h} url={url} />
            </div>
          </>
        ) : (
          <PlacedImage placement={p} photo={photo} w={w} h={h} url={url} />
        )
      ) : p && !photo ? (
        <span className="small" style={{ color: '#a33' }}>
          Missing photo
        </span>
      ) : (
        w > 40 && h > 30 && <ImagePlus size={Math.min(28, w / 4)} strokeWidth={1.5} />
      )}
      {dpi !== null && !cropping && (w > 60 || level !== 'good') && (
        <div className={`dpi ${level}`} title="Effective print resolution of this photo at its current size and crop">
          <span className={`dot ${level === 'good' ? 'ok' : level === 'fair' ? 'warn' : 'danger'}`} />
          {Math.round(dpi)} dpi
          {status && status !== 'linked' && status !== 'unknown' && <span style={{ color: '#f3b' }}>· {status}</span>}
        </div>
      )}
      {layoutEdit && selected && HANDLES.map(({ h: hd, style: hs, cursor }) => <div key={hd} className="handle" style={{ ...hs, cursor }} onPointerDown={(e) => startEdit(e, hd)} />)}
    </div>
  );
});
