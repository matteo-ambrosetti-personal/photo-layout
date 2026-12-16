import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Columns2, Crop, Droplets, Grid3x3, LayoutTemplate, Minus, Plus, RectangleHorizontal, Save, ScrollText, Settings2, Square, Type } from 'lucide-react';
import { isDark, newShape } from '../../model/graphics';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { SheetView } from './SheetView';
import { regionBoxMm, sheetSizeMm } from '../../model/geometry';
import { layoutCtx, setSpreadMode, sheetLabel, uid } from '../../model/ops';
import { bookPages, isUnprinted, printedHalf } from '../../model/bookPages';
import { bookRules } from '../../model/rules';
import { Seg } from '../components/common';
import { PrintSheetView } from './PrintSheetView';
import { FinishedBook } from './FinishedBook';
import type { LayoutView } from '../../store/uiStore';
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
  const view = useUI((s) => s.layoutView);
  const advanced = useUI((s) => s.advanced);
  const selection = useUI((s) => s.selection);
  const { setSheet, setLayoutEdit, setCrop, select, openDialog, setLayoutView, setAdvanced } = useUI.getState();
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
  const rules = useMemo(() => bookRules(project), [project]);
  if (!sheet) return <main className="canvas-area" />;
  const { w, h } = sheetSizeMm(project.format, sheet);
  const b = project.format.bleedMm;
  const isSpread = project.format.binding === 'spreads' && sheet.kind === 'page';
  // The first and last spreads of a bound book have one printed page: show only that page.
  const half = isSpread ? printedHalf(map, sheetIndex) : null;
  const shownW = half ? project.format.widthMm + b : w + 2 * b;
  const shownX = half === 'right' ? b + project.format.widthMm : 0;
  const scale = Math.max(0.2, Math.min((size.w - 48) / shownW, (size.h - 48) / (h + 2 * b)));
  const spreadMode = sheet.regions.length === 1 && sheet.regions[0].side === 'full';
  const update = useProjectStore.getState().update;
  const printed = sheet.regions.filter((r) => !isUnprinted(map, sheetIndex, r.side));

  const targetRegion = () => {
    const regionId = selection.type !== 'none' ? selection.regionId : (printed[0] ?? sheet.regions[0]).id;
    return sheet.regions.find((r) => r.id === regionId) ?? printed[0] ?? sheet.regions[0];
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
      color: isDark(region.fill?.from ?? region.background) ? '#f2f0ea' : '#222222',
      align: 'center',
      weight: 400,
      italic: false,
      rotation: region.side === 'spine' ? -90 : 0,
    };
    if (region.side === 'spine') t.rect = { x: 0.05, y: 0.15, w: 0.9, h: 0.7 };
    update((d) => d.sheets[sheetIndex].regions.find((r) => r.id === region.id)!.texts.push(t));
    select({ type: 'text', regionId: region.id, textId: id });
  };

  const addShape = (kind: 'line' | 'box') => {
    const region = targetRegion();
    const rb = regionBoxMm(project.format, sheet, region.side);
    const id = uid();
    update((d) => d.sheets[sheetIndex].regions.find((r) => r.id === region.id)!.shapes.push(newShape(kind, id, rb, isDark(region.fill?.from ?? region.background))));
    select({ type: 'shape', regionId: region.id, shapeId: id });
  };

  const addFrame = () => {
    const region = targetRegion();
    const id = uid();
    update((d) => {
      const r = d.sheets[sheetIndex].regions.find((x) => x.id === region.id)!;
      r.frames.push({
        id,
        rect: { x: 0.3, y: 0.3, w: 0.4, h: 0.4 },
        placement: null,
      });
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
        <Seg<LayoutView>
          value={view}
          onChange={setLayoutView}
          label="View"
          options={[
            {
              value: 'design',
              label: 'Design',
              title: 'Arrange photos on the pages',
            },
            {
              value: 'sheet',
              label: 'Print sheet',
              title: 'The printed sheet that carries these pages',
            },
            {
              value: 'book',
              label: 'Finished book',
              title: 'Leaf through the book as it will be read',
            },
          ]}
        />
        <div className="spacer" />
        {view === 'design' && designTools()}
      </div>
      <div
        ref={stage}
        className={`canvas-stage ${view === 'design' ? '' : 'preview'}`}
        onPointerDown={(e) => {
          if (view === 'design' && e.target === e.currentTarget) {
            select({ type: 'none' });
            setCrop(null);
          }
        }}
      >
        {view === 'design' ? designSheet() : view === 'sheet' ? <PrintSheetView width={size.w} height={size.h} /> : <FinishedBook width={size.w} height={size.h} />}
      </div>
    </main>
  );

  function designTools() {
    return (
      <>
        {cropFrameId && (
          <button className="btn sm primary" onClick={() => setCrop(null)}>
            <Crop size={14} /> Done cropping
          </button>
        )}
        {isSpread && !half && spreadMode && !rules.crossFold && (
          <button className="btn sm warn" title="This book has a fold or a binding between these pages: a photo across it would be cut or hidden" onClick={() => update((d) => setSpreadMode(d, sheet.id, 'pages'))}>
            <AlertTriangle size={14} /> Split into two pages
          </button>
        )}
        {isSpread && !half && rules.crossFold && (
          <button className={`btn sm ${spreadMode ? 'active' : ''}`} title="Use one layout across both pages (panorama)" onClick={() => update((d) => setSpreadMode(d, sheet.id, spreadMode ? 'pages' : 'spread'))}>
            {spreadMode ? <RectangleHorizontal size={14} /> : <Columns2 size={14} />} {spreadMode ? 'One layout across spread' : 'Separate pages'}
          </button>
        )}
        {advanced && (
          <>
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
          </>
        )}
        <div className="tool-group" role="group" aria-label="Add to the page">
          <button className="btn sm" onClick={addText} title="Add a text box">
            <Type size={14} /> Text
          </button>
          <button className="btn sm" onClick={() => addShape('line')} title="Add a line">
            <Minus size={14} /> Line
          </button>
          <button className="btn sm" onClick={() => addShape('box')} title="Add a box">
            <Square size={14} /> Box
          </button>
        </div>
        {project.production.colour.mode === 'cmyk' && (
          <button className={`btn sm ${softProof ? 'active' : ''}`} title="Show photos through the printer's CMYK profile (approximate)" disabled={!project.production.colour.profileId} onClick={() => useUI.getState().setSoftProof(!softProof)}>
            <Droplets size={14} /> CMYK proof
          </button>
        )}
        <button
          className={`btn sm ${project.production.preview ? 'active' : ''}`}
          title={`Simulate ${project.production.paper.name} on screen (approximate)`}
          onClick={() =>
            update((d) => void (d.production.preview = !d.production.preview), {
              history: false,
            })
          }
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
        <button className={`btn sm ${advanced ? 'active' : ''}`} aria-pressed={advanced} title="Frames by hand, margins and photo adjustments" onClick={() => setAdvanced(!advanced)}>
          <Settings2 size={14} /> Advanced
        </button>
      </>
    );
  }

  function designSheet() {
    return (
      <div className="sheet-window" style={{ width: shownW * scale, height: (h + 2 * b) * scale, clipPath: half === 'right' ? 'inset(-60px -60px -60px 0)' : half === 'left' ? 'inset(-60px 0 -60px -60px)' : undefined }}>
        <div style={{ position: 'absolute', left: -shownX * scale, top: 0 }}>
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
            unprinted={half ? [half === 'right' ? 'left' : 'right'] : undefined}
          />
          {snapLines.map((l, i) => {
            const region = sheet.regions.find((r) => r.id === l.regionKey);
            if (!region) return null;
            const rb = regionBoxMm(project.format, sheet, region.side);
            return l.axis === 'x' ? (
              <div
                key={i}
                className="snap-line"
                style={{
                  left: (rb.x + l.pos + b) * scale,
                  top: 0,
                  width: 1,
                  height: (h + 2 * b) * scale,
                }}
              />
            ) : (
              <div
                key={i}
                className="snap-line"
                style={{
                  top: (rb.y + l.pos + b) * scale,
                  left: (rb.x + b) * scale,
                  height: 1,
                  width: rb.w * scale,
                }}
              />
            );
          })}
        </div>
      </div>
    );
  }
}
