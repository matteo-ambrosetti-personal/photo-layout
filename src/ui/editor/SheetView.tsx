import { memo, useId, useMemo } from 'react';
import { useDroppable } from '@dnd-kit/core';
import type { AlbumFormat, PaperSpec, Photo, Region, Sheet } from '../../model/types';
import { bindingZone, frameBoxMm, regionBoxMm, sheetSizeMm, type LayoutCtx } from '../../model/geometry';
import { paperFilter, paperOverlays } from './paperLook';
import { FrameView, StaticFrame } from './FrameView';
import { TextView } from './TextView';
import { ShapeView } from './ShapeView';
import { backgroundCss } from '../../model/graphics';
import { addTextAt, pointOnPage } from './addText';
import { PT_TO_MM } from '../../model/geometry';
import { useUI } from '../../store/uiStore';

export interface SheetViewProps {
  sheet: Sheet;
  format: AlbumFormat;
  /** CSS pixels per millimetre. */
  scale: number;
  photos: Record<string, Photo>;
  interactive: boolean;
  showGuides?: boolean;
  quality?: 'proxy' | 'thumb';
  sheetIndex?: number;
  /** Simulated paper (screen only). */
  paper?: PaperSpec | null;
  /** Binding margin per region id, drawn as a hatched zone with the guides. */
  binding?: Record<string, LayoutCtx>;
  /** Spread halves that are not printed (inside covers): not drawn and not editable. */
  unprinted?: ('left' | 'right')[];
}

/** Renders a page or spread. The outer box includes the bleed. */
export const SheetView = memo(function SheetView({ sheet, format, scale, photos, interactive, showGuides, quality = 'proxy', paper, binding, unprinted }: SheetViewProps) {
  const { w, h } = sheetSizeMm(format, sheet);
  const b = format.bleedMm;
  const px = (mm: number) => mm * scale;
  return (
    <div className="sheet" style={{ width: px(w + 2 * b), height: px(h + 2 * b), background: sheet.regions[0]?.background ?? '#fff', filter: paper ? paperFilter(paper) : undefined }} data-sheet={sheet.id}>
      {sheet.regions.filter((r) => !unprinted?.includes(r.side as 'left' | 'right')).map((r) => (
        <RegionView key={r.id} sheet={sheet} region={r} format={format} scale={scale} photos={photos} interactive={interactive} quality={quality} ctx={binding?.[r.id]} />
      ))}
      {paper && paperOverlays(paper).map((st, i) => <div key={i} className="paper-layer" style={st} />)}
      {showGuides && binding &&
        sheet.regions.map((r) => {
          const ctx = binding[r.id];
          if (!ctx) return null;
          const rb = regionBoxMm(format, sheet, r.side);
          const z = bindingZone(rb, ctx);
          if (!z) return null;
          return <div key={`bz-${r.id}`} className="binding-zone" title={`Binding margin ${ctx.bindingMm} mm`} style={{ left: px(rb.x + z.x + b), top: px(b), width: px(z.w), height: px(h) }} />;
        })}
      {showGuides && <Guides sheet={sheet} format={format} scale={scale} />}
    </div>
  );
});

function RegionView({ sheet, region, format, scale, photos, interactive, quality, ctx }: { sheet: Sheet; region: Region; format: AlbumFormat; scale: number; photos: Record<string, Photo>; interactive: boolean; quality: 'proxy' | 'thumb'; ctx?: LayoutCtx }) {
  const box = regionBoxMm(format, sheet, region.side);
  const keepOut = useMemo(() => (ctx ? bindingZone(box, ctx) : null), [box.w, box.h, ctx?.bindingMm, ctx?.inner]); // eslint-disable-line react-hooks/exhaustive-deps
  const b = format.bleedMm;
  const { w: SW, h: SH } = sheetSizeMm(format, sheet);
  // Region background extends into the bleed on outer edges.
  const bx0 = box.x <= 0.01 ? -b : box.x;
  const by0 = -b;
  const bx1 = box.x + box.w >= SW - 0.01 ? SW + b : box.x + box.w;
  const by1 = SH + b;
  const select = useUI((s) => s.select);
  const selected = useUI((s) => s.selection.type === 'region' && s.selection.regionId === region.id);
  // Previews draw the same regions again: only the editable copy may register as a drop target.
  const own = useId();
  const drop = useDroppable({ id: interactive ? `drop-region:${region.id}` : `preview:${own}`, data: { type: 'region', sheetId: sheet.id, regionId: region.id }, disabled: !interactive });
  return (
    <>
      <div
        ref={interactive ? drop.setNodeRef : undefined}
        className="region"
        onPointerDown={interactive ? (e) => e.target === e.currentTarget && select({ type: 'region', regionId: region.id }) : undefined}
        onDoubleClick={
          interactive
            ? (e) => {
                // Text where the page was double-clicked.
                if (e.target === e.currentTarget) addTextAt(sheet, region, box, pointOnPage(e, { x: bx0, y: by0 }, box, scale));
              }
            : undefined
        }
        style={{
          left: (bx0 + b) * scale,
          top: (by0 + b) * scale,
          width: (bx1 - bx0) * scale,
          height: (by1 - by0) * scale,
          background: backgroundCss(region),
          outline: interactive && (selected || drop.isOver) ? `2px solid ${drop.isOver ? 'var(--accent)' : 'var(--focus)'}` : undefined,
          outlineOffset: -2,
        }}
      />
      {region.frames.map((f) => {
        const fb = frameBoxMm(format, sheet, region.side, f.rect);
        const style = { left: (fb.x + b) * scale, top: (fb.y + b) * scale, width: fb.w * scale, height: fb.h * scale };
        const photo = f.placement ? photos[f.placement.photoId] : undefined;
        return interactive ? (
          <FrameView key={f.id} sheet={sheet} region={region} frame={f} photo={photo} style={style} keepOut={keepOut} scale={scale} format={format} />
        ) : (
          <StaticFrame key={f.id} frame={f} photo={photo} style={style} quality={quality} />
        );
      })}
      {region.frames.map((f) => {
        if (!f.border || f.border.widthPt <= 0 || !f.placement) return null;
        const fb = frameBoxMm(format, sheet, region.side, f.rect);
        const bw = Math.min(f.border.widthPt * PT_TO_MM, fb.w / 2, fb.h / 2) * scale;
        return <div key={`border-${f.id}`} className="frame-border" style={{ left: (fb.x + b) * scale, top: (fb.y + b) * scale, width: fb.w * scale, height: fb.h * scale, borderWidth: bw, borderColor: f.border.color }} />;
      })}
      {(region.shapes ?? []).map((sh) => (
        <ShapeView key={sh.id} shape={sh} region={region} sheet={sheet} format={format} scale={scale} interactive={interactive} />
      ))}
      {region.texts.map((t) => (
        <TextView key={t.id} text={t} region={region} sheet={sheet} format={format} scale={scale} interactive={interactive} />
      ))}
    </>
  );
}

function Guides({ sheet, format, scale }: { sheet: Sheet; format: AlbumFormat; scale: number }) {
  const { w, h } = sheetSizeMm(format, sheet);
  const b = format.bleedMm;
  const s = format.safeMm;
  const folds = useMemo(() => {
    if (sheet.kind === 'cover') return [format.widthMm, format.widthMm + format.spineMm];
    return format.binding === 'spreads' ? [format.widthMm] : [];
  }, [sheet.kind, format]);
  const pages = useMemo(() => {
    if (sheet.kind === 'cover')
      return [
        { x: 0, w: format.widthMm },
        { x: format.widthMm + format.spineMm, w: format.widthMm },
      ];
    if (format.binding === 'spreads')
      return [
        { x: 0, w: format.widthMm },
        { x: format.widthMm, w: format.widthMm },
      ];
    return [{ x: 0, w }];
  }, [sheet.kind, format, w]);
  const P = (mm: number) => mm * scale;
  return (
    <div className="guides" aria-hidden>
      {/* bleed shading */}
      <div className="bleed-shade" style={{ left: 0, top: 0, width: P(w + 2 * b), height: P(b) }} />
      <div className="bleed-shade" style={{ left: 0, top: P(h + b), width: P(w + 2 * b), height: P(b) }} />
      <div className="bleed-shade" style={{ left: 0, top: P(b), width: P(b), height: P(h) }} />
      <div className="bleed-shade" style={{ left: P(w + b), top: P(b), width: P(b), height: P(h) }} />
      {/* trim */}
      <div className="guide-line" style={{ left: P(b), top: P(b), width: P(w), height: P(h), border: '1px solid rgba(229,96,90,0.85)' }} />
      {/* safe zone per page */}
      {pages.map((pg, i) => (
        <div key={i} className="guide-line" style={{ left: P(b + pg.x + s), top: P(b + s), width: P(pg.w - 2 * s), height: P(h - 2 * s), border: '1px dashed rgba(90,150,255,0.7)' }} />
      ))}
      {folds.map((f, i) => (
        <div key={i} className="guide-line" style={{ left: P(b + f), top: 0, width: 0, height: P(h + 2 * b), borderLeft: '1px dashed rgba(0,0,0,0.55)' }} />
      ))}
    </div>
  );
}
