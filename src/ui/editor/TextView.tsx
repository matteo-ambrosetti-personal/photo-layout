import { memo, useEffect, useMemo } from 'react';
import type { AlbumFormat, Region, Sheet, TextBox } from '../../model/types';
import { PT_TO_MM, regionBoxMm, regionMarginMm, rectToBox } from '../../model/geometry';
import { fontStack, LINE_HEIGHT, textLines } from '../../model/text';
import { loadFamily, useFontEpoch } from '../fonts';
import { loadLocalFamily, restoreLocalFonts } from '../localFonts';
import { useUI } from '../../store/uiStore';
import { useProjectStore } from '../../store/projectStore';
import { HANDLES, pageSnapTargets, useRectDrag } from './boxEdit';

let measureCtx: CanvasRenderingContext2D | null = null;
/** A canvas context for measuring text, shared by the page and the text panel. */
export function measureContext() {
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  return measureCtx;
}

export const TextView = memo(function TextView({ text, region, sheet, format, scale, interactive }: { text: TextBox; region: Region; sheet: Sheet; format: AlbumFormat; scale: number; interactive: boolean }) {
  const rb = regionBoxMm(format, sheet, region.side);
  const box = rectToBox(text.rect, rb);
  const b = format.bleedMm;
  const selected = useUI((s) => s.selection.type === 'text' && s.selection.textId === text.id);
  const select = useUI((s) => s.select);
  const rotated = text.rotation !== 0;
  const innerW = rotated ? box.h : box.w;
  const innerH = rotated ? box.w : box.h;
  // Fonts download when first used: measure the lines again once one arrives.
  const fontEpoch = useFontEpoch((s) => s.epoch);
  useEffect(() => {
    // A font on this computer can be read again without asking once the user allowed it.
    void (text.fontSource === 'local' ? restoreLocalFonts().then(() => loadLocalFamily(text.fontFamily)) : loadFamily(text.fontFamily));
  }, [text.fontFamily, text.fontSource]);
  const lines = useMemo(() => textLines(text, innerW, measureContext()), [text, innerW, fontEpoch]);
  const fontPx = text.fontSizePt * PT_TO_MM * scale;

  const drag = useRectDrag({
    rect: text.rect,
    regionMm: rb,
    scale,
    regionKey: region.id,
    targets: () => pageSnapTargets(region, rb, regionMarginMm(format, region), text.id),
    apply: (r) =>
      useProjectStore.getState().update((d) => {
        const t = d.sheets.find((s) => s.id === sheet.id)?.regions.find((x) => x.id === region.id)?.texts.find((x) => x.id === text.id);
        if (t) t.rect = r;
      }),
  });

  const empty = !text.text.trim();
  return (
    <div
      className={`textbox ${selected ? 'selected' : ''} ${empty ? 'placeholder' : ''} ${interactive ? 'interactive' : ''}`}
      data-text={text.id}
      style={{ left: (box.x + b) * scale, top: (box.y + b) * scale, width: box.w * scale, height: box.h * scale, pointerEvents: interactive ? 'auto' : 'none', zIndex: 4 }}
      onPointerDown={
        interactive
          ? (e) => {
              select({ type: 'text', regionId: region.id, textId: text.id });
              drag(e, 'move');
            }
          : undefined
      }
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={
        interactive
          ? () =>
              // Straight to typing: the panel's text field, with the words selected.
              requestAnimationFrame(() => {
                const field = document.querySelector<HTMLTextAreaElement>('.inspector textarea[aria-label="Text"]');
                field?.focus();
                field?.select();
              })
          : undefined
      }
    >
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: innerW * scale,
          height: innerH * scale,
          transform: `translate(-50%, -50%) rotate(${text.rotation}deg)`,
          color: text.color,
          fontFamily: fontStack(text.fontFamily),
          fontWeight: text.weight,
          fontStyle: text.italic ? 'italic' : 'normal',
          fontSize: fontPx,
          lineHeight: LINE_HEIGHT,
          textAlign: text.align,
          overflow: 'visible',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: text.valign === 'middle' ? 'center' : text.valign === 'bottom' ? 'flex-end' : 'flex-start',
        }}
      >
        {empty && interactive ? (
          <div style={{ opacity: 0.4 }}>Text</div>
        ) : (
          lines.map((l, i) => (
            <div key={i} style={{ height: fontPx * LINE_HEIGHT, flex: 'none' }}>
              {l || ' '}
            </div>
          ))
        )}
      </div>
      {interactive && selected && HANDLES.map(({ h, style, cursor }) => <div key={h} className="handle" style={{ ...style, cursor }} onPointerDown={(e) => drag(e, h)} />)}
    </div>
  );
});
