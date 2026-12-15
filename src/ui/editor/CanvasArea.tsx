import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Columns2, Crop, Droplets, Grid3x3, LayoutTemplate, Plus, RectangleHorizontal, Save, ScrollText, Type } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { SheetView } from './SheetView';
import { regionBoxMm, sheetSizeMm } from '../../model/geometry';
import { layoutCtx, setSpreadMode, sheetLabel, uid } from '../../model/ops';
import { bookPages } from '../../model/bookPages';
import type { LayoutCtx } from '../../model/geometry';
import { useSnapLines } from './boxEdit';
import { DEFAULT_FONT } from '../fonts';
import type { TextBox } from '../../model/types';

export function CanvasArea() {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const sheetIndex = useUI((s) => Math.min(s.sheetIndex, project.sheets.length - 1));
  const layoutEdit = useUI((s) => s.layoutEdit);
  const softProof = useUI((s) => s.softProof);
  const cropFrameId = useUI((s) => s.cropFrameId);
  const selection = useUI((s) => s.selection);
  const { setSheet, setLayoutEdit, setCrop, select, openDialog } = useUI.getState();
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const snapLines = useSnapLines((s) => s.lines);

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const sheet = project.sheets[sheetIndex];
  const map = useMemo(() => bookPages(project), [project]);
  const binding = useMemo(() => {
    const out: Record<string, LayoutCtx> = {};
    if (sheet) for (const r of sheet.regions) out[r.id] = layoutCtx(project, sheetIndex, r, map);
    return out;
  }, [project, sheet, sheetIndex, map]);
  const unprinted = useMemo(() => map.unprinted.filter((u) => u.sheetIndex === sheetIndex).map((u) => (u.half === 'L' ? 'left' : 'right') as 'left' | 'right'), [map, sheetIndex]);
  if (!sheet) return <main className="canvas-area" />;
  const { w, h } = sheetSizeMm(project.format, sheet);
  const b = project.format.bleedMm;
  const scale = Math.max(0.2, Math.min((size.w - 48) / (w + 2 * b), (size.h - 48) / (h + 2 * b)));
  const isSpread = project.format.binding === 'spreads' && sheet.kind === 'page';
  const spreadMode = sheet.regions.length === 1 && sheet.regions[0].side === 'full';
  const update = useProjectStore.getState().update;

  const targetRegion = () => {
    const regionId = selection.type !== 'none' ? selection.regionId : sheet.regions[0].id;
    return sheet.regions.find((r) => r.id === regionId) ?? sheet.regions[0];
  };

  const addText = () => {
    const region = targetRegion();
    const rb = regionBoxMm(project.format, sheet, region.side);
    const id = uid();
    const t: TextBox = {
      id,
      rect: { x: 0.15, y: 0.42, w: 0.7, h: Math.min(0.16, 30 / rb.h) },
      text: 'Your title',
      fontFamily: DEFAULT_FONT,
      fontSizePt: 24,
      color: region.background.toLowerCase() === '#111111' || region.background.toLowerCase() === '#000000' ? '#f2f0ea' : '#222222',
      align: 'center',
      weight: 400,
      italic: false,
      rotation: region.side === 'spine' ? -90 : 0,
    };
    if (region.side === 'spine') t.rect = { x: 0.05, y: 0.15, w: 0.9, h: 0.7 };
    update((d) => d.sheets[sheetIndex].regions.find((r) => r.id === region.id)!.texts.push(t));
    select({ type: 'text', regionId: region.id, textId: id });
  };

  const addFrame = () => {
    const region = targetRegion();
    const id = uid();
    update((d) => {
      const r = d.sheets[sheetIndex].regions.find((x) => x.id === region.id)!;
      r.frames.push({ id, rect: { x: 0.3, y: 0.3, w: 0.4, h: 0.4 }, placement: null });
      r.templateId = null;
    });
    select({ type: 'frame', regionId: region.id, frameId: id });
  };

  return (
    <main className="canvas-area" aria-label="Page editor">
      <div className="canvas-toolbar">
        <button className="btn icon sm ghost" aria-label="Previous page" disabled={sheetIndex === 0} onClick={() => setSheet(sheetIndex - 1)}>
          <ChevronLeft size={16} />
        </button>
        <strong style={{ minWidth: 86, textAlign: 'center' }}>{sheetLabel(project, sheetIndex)}</strong>
        <button className="btn icon sm ghost" aria-label="Next page" disabled={sheetIndex >= project.sheets.length - 1} onClick={() => setSheet(sheetIndex + 1)}>
          <ChevronRight size={16} />
        </button>
        <span className="faint small">
          {sheetIndex + 1} / {project.sheets.length}
        </span>
        <div className="spacer" />
        {cropFrameId && (
          <button className="btn sm primary" onClick={() => setCrop(null)}>
            <Crop size={14} /> Done cropping
          </button>
        )}
        {isSpread && (
          <button className={`btn sm ${spreadMode ? 'active' : ''}`} title="Use one layout across both pages (panorama)" onClick={() => update((d) => setSpreadMode(d, sheet.id, spreadMode ? 'pages' : 'spread'))}>
            {spreadMode ? <RectangleHorizontal size={14} /> : <Columns2 size={14} />} {spreadMode ? 'One layout across spread' : 'Separate pages'}
          </button>
        )}
        <button className={`btn sm ${layoutEdit ? 'active' : ''}`} title="Move and resize frames by hand" onClick={() => setLayoutEdit(!layoutEdit)}>
          <LayoutTemplate size={14} /> Edit frames
        </button>
        {layoutEdit && (
          <>
            <button className="btn sm" onClick={addFrame}>
              <Plus size={14} /> Frame
            </button>
            <button className="btn sm" title="Save this page layout to reuse it in any album" onClick={() => openDialog('saveLayout')}>
              <Save size={14} /> Save layout
            </button>
          </>
        )}
        <button className="btn sm" onClick={addText} title="Add a text box">
          <Type size={14} /> Text
        </button>
        {project.production.colour.mode === 'cmyk' && (
          <button className={`btn sm ${softProof ? 'active' : ''}`} title="Show photos through the printer's CMYK profile (approximate)" disabled={!project.production.colour.profileId} onClick={() => useUI.getState().setSoftProof(!softProof)}>
            <Droplets size={14} /> CMYK proof
          </button>
        )}
        <button
          className={`btn sm ${project.production.preview ? 'active' : ''}`}
          title={`Simulate ${project.production.paper.name} on screen (approximate)`}
          onClick={() => update((d) => void (d.production.preview = !d.production.preview), { history: false })}
        >
          <ScrollText size={14} /> Paper
        </button>
        <button
          className={`btn icon sm ${project.settings.showGuides ? 'active' : ''}`}
          title="Show bleed, safe area and fold guides"
          aria-label="Toggle guides"
          onClick={() => update((d) => void (d.settings.showGuides = !d.settings.showGuides), { history: false })}
        >
          <Grid3x3 size={14} />
        </button>
      </div>
      <div
        ref={stage}
        className="canvas-stage"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) {
            select({ type: 'none' });
            setCrop(null);
          }
        }}
      >
        <div style={{ position: 'relative' }}>
          <SheetView
            sheet={sheet}
            format={project.format}
            scale={scale}
            photos={photos}
            interactive
            showGuides={project.settings.showGuides}
            sheetIndex={sheetIndex}
            paper={project.production.preview ? project.production.paper : null}
            binding={binding}
            unprinted={unprinted}
          />
          {snapLines.map((l, i) => {
            const region = sheet.regions.find((r) => r.id === l.regionKey);
            if (!region) return null;
            const rb = regionBoxMm(project.format, sheet, region.side);
            return l.axis === 'x' ? (
              <div key={i} className="snap-line" style={{ left: (rb.x + l.pos + b) * scale, top: 0, width: 1, height: (h + 2 * b) * scale }} />
            ) : (
              <div key={i} className="snap-line" style={{ top: (rb.y + l.pos + b) * scale, left: (rb.x + b) * scale, height: 1, width: rb.w * scale }} />
            );
          })}
        </div>
      </div>
    </main>
  );
}
