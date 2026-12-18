import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Droplets, Grid3x3, Maximize2, Minus, PaintBucket, Plus, Save, ScrollText, Square, Type } from 'lucide-react';
import { isDark, newShape } from '../../model/graphics';
import { addTextAt } from './addText';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { SheetView } from './SheetView';
import { regionBoxMm, sheetSizeMm } from '../../model/geometry';
import { layoutCtx, sheetLabel, uid } from '../../model/ops';
import { bookPages, isUnprinted, printedHalf } from '../../model/bookPages';
import { Seg } from '../components/common';
import { PrintSheetView } from './PrintSheetView';
import { FinishedBook } from './FinishedBook';
import type { LayoutView } from '../../store/uiStore';
import type { LayoutCtx } from '../../model/geometry';
import type { Region, Sheet } from '../../model/types';
import { useSnapLines } from './boxEdit';
import { BackgroundEditor } from './Inspector';

export function CanvasArea() {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const sheetIndex = useUI((s) => Math.min(s.sheetIndex, project.sheets.length - 1));
  const layoutEdit = useUI((s) => s.layoutEdit);
  const softProof = useUI((s) => s.softProof);
  const cropFrameId = useUI((s) => s.cropFrameId);
  const view = useUI((s) => s.layoutView);
  const selection = useUI((s) => s.selection);
  const { setSheet, setLayoutEdit, setCrop, select, openDialog, setLayoutView, setPreview } = useUI.getState();
  const [bgOpen, setBgOpen] = useState(false);
  const closeBg = useCallback(() => setBgOpen(false), []);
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
  if (!sheet) return <main className="canvas-area" />;
  const { w, h } = sheetSizeMm(project.format, sheet);
  const b = project.format.bleedMm;
  const isSpread = project.format.binding === 'spreads' && sheet.kind === 'page';
  // The first and last spreads of a bound book have one printed page: show only that page.
  const half = isSpread ? printedHalf(map, sheetIndex) : null;
  const shownW = half ? project.format.widthMm + b : w + 2 * b;
  const shownX = half === 'right' ? b + project.format.widthMm : 0;
  const scale = Math.max(0.2, Math.min((size.w - 48) / shownW, (size.h - 48) / (h + 2 * b)));
  const update = useProjectStore.getState().update;
  const printed = sheet.regions.filter((r) => !isUnprinted(map, sheetIndex, r.side));

  const targetRegion = () => {
    const regionId = selection.type !== 'none' ? selection.regionId : (printed[0] ?? sheet.regions[0]).id;
    return sheet.regions.find((r) => r.id === regionId) ?? printed[0] ?? sheet.regions[0];
  };

  const addText = () => {
    const region = targetRegion();
    addTextAt(sheet, region, regionBoxMm(project.format, sheet, region.side));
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
        <span className="faint small page-count">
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
              label: (
                <>
                  <span className="lbl-long">Print sheet</span>
                  <span className="lbl-short">Sheet</span>
                </>
              ),
              title: 'The printed sheet that carries these pages',
            },
            {
              value: 'book',
              label: (
                <>
                  <span className="lbl-long">Finished book</span>
                  <span className="lbl-short">Book</span>
                </>
              ),
              title: 'Leaf through the book as it will be read',
            },
          ]}
        />
        <div className="spacer" />
        {tools()}
      </div>
      {bgOpen && <BackgroundPopover sheet={sheet} region={targetRegion()} sheetIndex={sheetIndex} onClose={closeBg} />}
      {view === 'design' && (cropFrameId || layoutEdit) && (
        <div className="canvas-bar" role="status">
          {cropFrameId ? (
            <>
              <span className="small">Drag the photo to move it in its frame; scroll or use Zoom to enlarge it.</span>
              <button className="btn sm primary" onClick={() => setCrop(null)}>
                <Check size={14} /> Done cropping
              </button>
            </>
          ) : (
            <>
              <span className="small">Drag frames to move them, their corners to resize them.</span>
              <button className="btn sm" onClick={addFrame}>
                <Plus size={14} /> Add frame
              </button>
              <button className="btn sm" title="Save this page layout to reuse it in any album" onClick={() => openDialog('saveLayout')}>
                <Save size={14} /> Save as layout
              </button>
              <button className="btn sm primary" onClick={() => setLayoutEdit(false)}>
                <Check size={14} /> Done
              </button>
            </>
          )}
        </div>
      )}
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

  /** One row that never changes shape: tools that only work on the design view are greyed out elsewhere. */
  function tools() {
    const design = view === 'design';
    return (
      <>
        <div className="tool-group" role="group" aria-label="Add to the page">
          <button className="btn sm" aria-label="Add text" disabled={!design} onClick={addText} title="Add a text box (or double-click an empty frame or a bare part of the page)">
            <Type size={14} /> <span className="lbl">Text</span>
          </button>
          <button className="btn sm" aria-label="Add line" disabled={!design} onClick={() => addShape('line')} title="Add a line">
            <Minus size={14} /> <span className="lbl">Line</span>
          </button>
          <button className="btn sm" aria-label="Add box" disabled={!design} onClick={() => addShape('box')} title="Add a box">
            <Square size={14} /> <span className="lbl">Box</span>
          </button>
        </div>
        <div className="bg-anchor">
          <button className={`btn sm ${bgOpen ? 'active' : ''}`} aria-label="Background" aria-expanded={bgOpen} title="Colour or gradient behind the page, for this page, both pages or the whole book" onClick={() => setBgOpen(!bgOpen)}>
            <PaintBucket size={14} /> <span className="lbl">Background</span>
          </button>
        </div>
        {project.production.colour.mode === 'cmyk' && (
          <button className={`btn sm ${softProof ? 'active' : ''}`} aria-label="CMYK proof" title="Show photos through the printer's CMYK profile (approximate)" disabled={!project.production.colour.profileId} onClick={() => useUI.getState().setSoftProof(!softProof)}>
            <Droplets size={14} /> <span className="lbl minor">CMYK proof</span>
          </button>
        )}
        <button
          className={`btn sm ${project.production.preview ? 'active' : ''}`}
          aria-label="Paper"
          aria-pressed={!!project.production.preview}
          title={`Simulate ${project.production.paper.name} on screen (approximate)`}
          onClick={() =>
            update((d) => void (d.production.preview = !d.production.preview), {
              history: false,
            })
          }
        >
          <ScrollText size={14} /> <span className="lbl minor">Paper</span>
        </button>
        <button
          className={`btn icon sm ${project.settings.showGuides ? 'active' : ''}`}
          title="Show bleed, safe area and fold guides (G)"
          aria-label="Toggle guides"
          aria-pressed={project.settings.showGuides}
          disabled={!design}
          onClick={() => update((d) => void (d.settings.showGuides = !d.settings.showGuides), { history: false })}
        >
          <Grid3x3 size={14} />
        </button>
        <button className="btn sm" aria-label="Preview" title="See the finished book full screen, page by page (P)" onClick={() => setPreview(true)}>
          <Maximize2 size={14} /> <span className="lbl">Preview</span>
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

/** The page background, from the toolbar: for the page being edited and, at will, the rest. */
function BackgroundPopover({ sheet, region, sheetIndex, onClose }: { sheet: Sheet; region: Region; sheetIndex: number; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      if (!box.current?.contains(el) && !el.closest('.bg-anchor')) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [onClose]);
  return (
    <div ref={box} className="bg-popover" role="dialog" aria-label="Page background">
      <BackgroundEditor sheet={sheet} region={region} sheetIndex={sheetIndex} />
    </div>
  );
}
