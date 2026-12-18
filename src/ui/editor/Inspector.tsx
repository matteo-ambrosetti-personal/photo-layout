import { useMemo, useState, type ReactNode } from 'react';
import { AlignCenter, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignLeft, AlignRight, AlignStartHorizontal, AlignStartVertical, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, ArrowLeftRight, Bold, ChevronsDown, ChevronsUp, Copy, CopyPlus, Crop, Focus, FlipHorizontal2, Italic, Maximize, Minimize, Printer, RotateCcw, RotateCw, Palette as PaletteIcon, Plus, RectangleHorizontal, Shrink, SlidersHorizontal, AlertTriangle, Columns2, LayoutTemplate, Trash2, Undo, X } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { readPref, useUI, writePref } from '../../store/uiStore';
import { applyTemplate, duplicateItem, duplicateSheet, findFrame, forEachPlacement, layoutCtx, makePageSheet, setBackground, setSpacing, setSpreadMode, templatesForRegion, type SpacingScope } from '../../model/ops';
import { bindingSides, dpiLevel, frameDpi, frameBoxMm, regionBoxMm, regionGapMm, regionMarginMm, rotatedSize, type LayoutCtx } from '../../model/geometry';
import { templateCount, templateRects, type Template } from '../../model/templates';
import type { AlbumFormat, Dash, FrameBorder, Gradient, Placement, Rect, Region, Rotation, Shape, Sheet, TextBox, Tone } from '../../model/types';
import { GRADIENT_PRESETS, alignRect, backgroundCss, defaultGradient, type AlignTo } from '../../model/graphics';
import { fitTextRect } from '../../model/text';
import { measureContext } from './TextView';
import { NumberField, Seg, SliderRow, usePhotoUrl } from '../components/common';
import { ColourField, useNativeChange } from '../components/ColourField';
import { albumPalette } from '../../model/palette';
import { FontPicker } from './FontPicker';
import { fmtLength } from '../../model/formats';
import { KIND_LABEL } from '../../imaging/kinds';
import { printRef } from '../../files/linker';
import { activePages, activeRegion, bookPages, isUnprinted, printedHalf } from '../../model/bookPages';
import { bookRules } from '../../model/rules';
import { isDiy } from '../../model/production';
import { technique } from '../../model/techniques';
import { PageShiftField } from '../book/PageShift';
import { locatePage, planFor } from '../../export/printExports';
import { innerLines, sideSvg } from '../../guide/sheetSvg';
import { navigate } from '../App';
import { stepPath } from '../project/steps';

const TONES: { value: Tone; label: string; title: string }[] = [
  { value: 'colour', label: 'Colour', title: 'Original colour' },
  { value: 'bw-neutral', label: 'B&W', title: 'Neutral black and white' },
  { value: 'bw-contrast', label: 'B&W+', title: 'Black and white, more contrast' },
  { value: 'sepia', label: 'Sepia', title: 'Warm toned' },
];

export function Inspector() {
  const project = useProjectStore((s) => s.project)!;
  const sheetIndex = useUI((s) => Math.min(s.sheetIndex, project.sheets.length - 1));
  const selection = useUI((s) => s.selection);
  const sheet = project.sheets[sheetIndex];
  if (!sheet) return <aside className="inspector" />;
  let content: React.ReactNode;
  if (selection.type === 'frame') {
    const region = sheet.regions.find((r) => r.id === selection.regionId);
    const frame = region?.frames.find((f) => f.id === selection.frameId);
    content = region && frame ? <FramePanel sheet={sheet} region={region} frameId={frame.id} /> : null;
  } else if (selection.type === 'text') {
    const region = sheet.regions.find((r) => r.id === selection.regionId);
    const text = region?.texts.find((t) => t.id === selection.textId);
    content = region && text ? <TextPanel sheet={sheet} region={region} text={text} /> : null;
  } else if (selection.type === 'shape') {
    const region = sheet.regions.find((r) => r.id === selection.regionId);
    const shape = region?.shapes.find((x) => x.id === selection.shapeId);
    content = region && shape ? <ShapePanel sheet={sheet} region={region} shape={shape} /> : null;
  }
  const regionId = selection.type !== 'none' ? selection.regionId : null;
  const map = bookPages(project);
  const printed = sheet.regions.filter((r) => !isUnprinted(map, sheetIndex, r.side));
  const region = activeRegion(project, map, sheetIndex, regionId)!;
  return (
    <aside className="inspector" aria-label="Inspector">
      {isDiy(project.production) && sheet.kind === 'page' && <WherePrinted sheetIndex={sheetIndex} regionId={regionId} />}
      {content}
      <PagePanel sheet={sheet} region={region} regions={printed.length ? printed : sheet.regions} sheetIndex={sheetIndex} />
    </aside>
  );
}

/** Where the page being edited lands on the printed sheets, as a small diagram. */
function WherePrinted({ sheetIndex, regionId }: { sheetIndex: number; regionId: string | null }) {
  const project = useProjectStore((s) => s.project)!;
  const setLayoutView = useUI((s) => s.setLayoutView);
  const map = useMemo(() => bookPages(project), [project]);
  const plan = useMemo(() => planFor(project), [project]);
  const pages = activePages(project, map, sheetIndex, regionId).map((p) => p.number);
  // Pages of one opening often print on different sheets (booklets, accordions): group them by where they land.
  const spots: { sheet: number; back: boolean; pages: number[] }[] = [];
  for (const n of pages) {
    const at = locatePage(plan, n);
    if (!at) continue;
    const same = spots.find((s) => s.sheet === at.sheet && s.back === at.back);
    if (same) same.pages.push(n);
    else spots.push({ ...at, pages: [n] });
  }
  if (!spots.length) return null;
  const total = plan.sheets.length;
  const where = (s: (typeof spots)[number]) => `sheet ${s.sheet + 1} of ${total}, ${s.back ? 'back' : 'front'}`;
  const art = (s: (typeof spots)[number], width: number) => {
    const sh = plan.sheets[s.sheet];
    const side = s.back ? sh.back : sh.front;
    return side ? sideSvg(plan, side, { width, showFoldLines: true, lines: innerLines(plan, s.sheet, s.back), highlight: s.pages }) : '';
  };
  const open = () => setLayoutView('sheet');
  const shift = technique(project.production.techniqueId).structure === 'zine-grid' && pages.length > 0 ? <PageShiftField pages={pages} /> : null;
  if (spots.length === 1) {
    const s = spots[0];
    return (
      <div className="panel where-printed">
        <div className="row">
          <Printer size={14} />
          <strong className="grow small">
            {s.pages.length > 1 ? `Pages ${s.pages[0]}-${s.pages[s.pages.length - 1]} print` : `Page ${s.pages[0]} prints`} on {where(s)}
          </strong>
        </div>
        <button className="where-art" title="See the printed sheet with your photos" onClick={open} dangerouslySetInnerHTML={{ __html: art(s, 236) }} />
        {shift}
      </div>
    );
  }
  return (
    <div className="panel where-printed">
      <div className="row">
        <Printer size={14} />
        <strong className="grow small">These pages print on different sheets</strong>
      </div>
      <div className="where-split">
        {spots.map((s) => (
          <figure key={`${s.sheet}-${s.back}`}>
            <button className="where-art" title="See the printed sheet with your photos" onClick={open} dangerouslySetInnerHTML={{ __html: art(s, 118) }} />
            <figcaption className="small">
              {s.pages.length > 1 ? 'Pages' : 'Page'} {s.pages.join(', ')}: {where(s)}
            </figcaption>
          </figure>
        ))}
      </div>
      {shift}
    </div>
  );
}

// ------------------------------------------------------------------ page

const SWATCHES = ['#ffffff', '#f6f3ec', '#ece4d4', '#d9d6cf', '#8c8a86', '#3a3a3c', '#111111', '#000000'];

function PagePanel({ sheet, region, regions, sheetIndex }: { sheet: Sheet; region: Region; regions: Region[]; sheetIndex: number }) {
  const layoutEdit = useUI((s) => s.layoutEdit);
  const project = useProjectStore((s) => s.project)!;
  const customs = useProjectStore((s) => s.customLayouts);
  const { update } = useProjectStore.getState();
  const { select, setSheet } = useUI.getState();
  const format = project.format;
  const [countFilter, setCountFilter] = useState<string>('all');
  const templates = useMemo(() => templatesForRegion(format, region.side, customs), [format, region.side, customs]);
  const placed = region.frames.filter((f) => f.placement).length;
  const filtered = templates.filter((t) => {
    const c = templateCount(t);
    switch (countFilter) {
      case 'all':
        return true;
      case '1':
        return c <= 1;
      case '5':
        return c === 5 || c === 6;
      case '7':
        return c >= 7;
      default:
        return c === Number(countFilter);
    }
  });
  const regionLabel = (r: Region) => ({ full: sheet.kind === 'cover' ? 'Wrap' : format.binding === 'spreads' ? 'Spread' : 'Page', left: 'Left page', right: 'Right page', back: 'Back', spine: 'Spine', front: 'Front' })[r.side];
  const mutateRegion = (fn: (r: Region, s: Sheet) => void, history = true) =>
    update(
      (d) => {
        const s = d.sheets[sheetIndex];
        const r = s.regions.find((x) => x.id === region.id);
        if (r) fn(r, s);
      },
      { history },
    );
  const ctx = layoutCtx(project, sheetIndex, region);

  return (
    <>
      <div className="panel">
        <div className="row">
          <strong className="grow">{sheet.kind === 'cover' ? 'Cover' : 'Page'} layout</strong>
          {regions.length > 1 && (
            <select className="select" value={region.id} aria-label="Region" onChange={(e) => select({ type: 'region', regionId: e.target.value })}>
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {regionLabel(r)}
                </option>
              ))}
            </select>
          )}
        </div>
        <Seg
          value={countFilter}
          onChange={setCountFilter}
          label="Photos per layout"
          options={[
            { value: 'all', label: 'All' },
            { value: '1', label: '1' },
            { value: '2', label: '2' },
            { value: '3', label: '3' },
            { value: '4', label: '4' },
            { value: '5', label: '5-6' },
            { value: '7', label: '7+' },
          ]}
        />
        <div className="layout-grid">
          {filtered.map((t) => (
            <LayoutThumb
              ctx={ctx}
              key={t.id}
              t={t}
              format={format}
              sheet={sheet}
              region={region}
              active={region.templateId === t.id}
              suggested={templateCount(t) === placed && placed > 1}
              onClick={() =>
                mutateRegion((r, s) => {
                  const overflow = applyTemplate(format, s, r, t);
                  if (overflow.length) useUI.getState().notify(`${overflow.length} photo(s) did not fit and went back to the tray.`, 'info');
                })
              }
            />
          ))}
        </div>
        {region.templateId === null && <span className="faint small">Custom frames (edited by hand). Pick a layout to reset.</span>}
        <SpreadChoice sheet={sheet} sheetIndex={sheetIndex} />
        <div className="frames-by-hand">
          <button className={`btn sm ${layoutEdit ? 'active' : ''}`} aria-pressed={layoutEdit} onClick={() => useUI.getState().setLayoutEdit(!layoutEdit)}>
            <LayoutTemplate size={13} /> Change frames by hand
          </button>
          <span className="faint small">Move, resize or add frames yourself when no layout fits; save the result as a layout of your own.</span>
        </div>
        <SpacingControls sheet={sheet} region={region} sheetIndex={sheetIndex} />
      </div>
      <div className="panel background-panel">
        <BackgroundEditor sheet={sheet} region={region} sheetIndex={sheetIndex} />
      </div>
      <AlbumColours />
      <div className="panel">
        <strong>Page tools</strong>
        <div className="row wrap" style={{ gap: 6 }}>
          <button className="btn sm" onClick={() => setTone(sheetIndex, 'bw-neutral')}>
            Page to B&W
          </button>
          <button className="btn sm" onClick={() => setTone(sheetIndex, 'colour')}>
            Page to colour
          </button>
        </div>
        <div className="row wrap" style={{ gap: 6 }}>
          <button className="btn sm" onClick={() => setTone(null, 'bw-neutral')}>
            Whole album to B&W
          </button>
          <button className="btn sm" onClick={() => setTone(null, 'colour')}>
            Whole album to colour
          </button>
        </div>
        {isDiy(project.production) ? (
          <span className="faint small">
            Pages are added or removed in the{' '}
            <button className="link" onClick={() => navigate(stepPath(project.id, 'book'))}>
              Book step
            </button>
            , in the steps this book needs.
          </span>
        ) : (
          <div className="row wrap" style={{ gap: 6 }}>
              <button
                className="btn sm"
                onClick={() => {
                  update((d) => d.sheets.splice(sheetIndex + 1, 0, duplicateSheet(d.sheets[sheetIndex] as Sheet)));
                  setSheet(sheetIndex + 1);
                }}
              >
                <Copy size={13} /> Duplicate
              </button>
              <button
                className="btn sm"
                onClick={() => {
                  update((d) => d.sheets.splice(sheetIndex + 1, 0, makePageSheet(d.format)));
                  setSheet(sheetIndex + 1);
                }}
              >
                Insert after
              </button>
              <button
                className="btn sm danger"
                disabled={project.sheets.length <= 1}
                onClick={() => {
                  if (!confirm('Delete this page? (Undo is available.)')) return;
                  update((d) => void d.sheets.splice(sheetIndex, 1));
                  setSheet(Math.max(0, sheetIndex - 1));
                }}
              >
                <Trash2 size={13} /> Delete
              </button>
          </div>
        )}
      </div>
    </>
  );
}

/** Margin and gap, for this page, both pages of the sheet or the whole book. */
function SpacingControls({ sheet, region, sheetIndex }: { sheet: Sheet; region: Region; sheetIndex: number }) {
  const project = useProjectStore((s) => s.project)!;
  const customs = useProjectStore((s) => s.customLayouts);
  const scope = useUI((s) => s.spacingScope);
  const setScope = useUI((s) => s.setSpacingScope);
  const { update, beginGesture, endGesture } = useProjectStore.getState();
  const format = project.format;
  const many = sheet.regions.length > 1;
  // A single page has nothing to share with: "both pages" means this page there.
  const where: SpacingScope = scope === 'sheet' && !many ? 'page' : scope;
  const set = (v: { margin?: number; gap?: number }) => update((d) => setSpacing(d, { sheetIndex, regionId: region.id }, where, v, customs));
  const own = [region.marginMm !== null ? `margin (${region.marginMm} mm; the book uses ${format.marginMm} mm)` : '', region.gapMm !== null ? `gap (${region.gapMm} mm; the book uses ${format.gapMm} mm)` : ''].filter(Boolean);
  return (
    <div className="spacing">
      <div className="row wrap spacing-scope">
        <span className="small muted">Margin and gap for</span>
        <Seg
          value={where}
          onChange={setScope}
          label="Apply margin and gap to"
          options={[
            { value: 'page', label: 'This page' },
            ...(many ? [{ value: 'sheet' as const, label: sheet.kind === 'cover' ? 'Whole cover' : 'Both pages' }] : []),
            { value: 'book', label: 'Whole book' },
          ]}
        />
      </div>
      <SliderRow label="Margin" value={regionMarginMm(format, region)} min={0} max={40} step={0.5} format={(v) => `${v} mm`} onStart={beginGesture} onEnd={endGesture} onChange={(v) => set({ margin: v })} />
      <SliderRow label="Gap" value={regionGapMm(format, region)} min={0} max={30} step={0.5} format={(v) => `${v} mm`} onStart={beginGesture} onEnd={endGesture} onChange={(v) => set({ gap: v })} />
      {own.length > 0 && (
        <div className="row wrap spacing-own">
          <span className="faint small grow">This page has its own {own.join(' and ')}.</span>
          <button
            className="btn sm ghost"
            onClick={() =>
              update((d) =>
                setSpacing(d, { sheetIndex, regionId: region.id }, 'page', { margin: null, gap: null }, customs),
              )
            }
          >
            <Undo size={13} /> Use the book&apos;s
          </button>
        </div>
      )}
    </div>
  );
}

/** One layout across the two pages of a spread, or one per page, where the book allows it. */
function SpreadChoice({ sheet, sheetIndex }: { sheet: Sheet; sheetIndex: number }) {
  const project = useProjectStore((s) => s.project)!;
  const map = useMemo(() => bookPages(project), [project]);
  const rules = useMemo(() => bookRules(project), [project]);
  const update = useProjectStore.getState().update;
  const isSpread = project.format.binding === 'spreads' && sheet.kind === 'page';
  if (!isSpread || printedHalf(map, sheetIndex)) return null;
  const spreadMode = sheet.regions.length === 1 && sheet.regions[0].side === 'full';
  if (spreadMode && !rules.crossFold)
    return (
      <button className="btn sm warn" title="This book has a fold or a binding between these pages: a photo across it would be cut or hidden" onClick={() => update((d) => setSpreadMode(d, sheet.id, 'pages'))}>
        <AlertTriangle size={13} /> Split into two pages
      </button>
    );
  if (!rules.crossFold) return null;
  return (
    <button className={`btn sm ${spreadMode ? 'active' : ''}`} title="Use one layout across both pages (panorama)" onClick={() => update((d) => setSpreadMode(d, sheet.id, spreadMode ? 'pages' : 'spread'))}>
      {spreadMode ? <RectangleHorizontal size={13} /> : <Columns2 size={13} />} {spreadMode ? 'One layout across spread' : 'Separate pages'}
    </button>
  );
}

/** Colour or gradient behind a page, for this page, both pages of the sheet or the whole book. */
export function BackgroundEditor({ sheet, region, sheetIndex }: { sheet: Sheet; region: Region; sheetIndex: number }) {
  const { update, beginGesture, endGesture } = useProjectStore.getState();
  const scope = useUI((s) => s.backgroundScope);
  const setScope = useUI((s) => s.setBackgroundScope);
  const g = region.fill ?? null;
  const many = sheet.regions.length > 1;
  const where: SpacingScope = scope === 'sheet' && !many ? 'page' : scope;
  const mutate = (fn: (r: Region) => void, history = true) => update((d) => setBackground(d, { sheetIndex, regionId: region.id }, where, fn), { history });
  const setG = (fn: (x: Gradient) => void, history = true) => mutate((r) => void (r.fill && fn(r.fill)), history);
  const cover = sheet.kind === 'cover';
  return (
    <div className="background-editor">
      <div className="row">
        <strong className="grow">Background</strong>
        <Seg
          value={g ? 'gradient' : 'colour'}
          onChange={(v) => mutate((r) => void (r.fill = v === 'gradient' ? defaultGradient(r.background) : null))}
          label="Background kind"
          options={[
            { value: 'colour', label: 'Colour' },
            { value: 'gradient', label: 'Gradient' },
          ]}
        />
      </div>
      <div className="row wrap spacing-scope">
        <span className="small muted">For</span>
        <Seg
          value={where}
          onChange={setScope}
          label="Apply background to"
          options={[
            { value: 'page', label: cover ? 'This side' : 'This page' },
            ...(many ? [{ value: 'sheet' as const, label: cover ? 'Whole cover' : 'Both pages' }] : []),
            ...(cover ? [] : [{ value: 'book' as const, label: 'Whole book' }]),
          ]}
        />
      </div>
      {!g ? (
        <>
          <div className="swatches">
            {SWATCHES.map((c) => (
              <button key={c} className={`swatch ${region.background.toLowerCase() === c ? 'active' : ''}`} style={{ background: c }} aria-label={`Background ${c}`} onClick={() => mutate((r) => void (r.background = c))} />
            ))}
          </div>
          <ColourField value={region.background} label="Background colour" onChange={(c, history) => mutate((r) => void (r.background = c), history)} />
        </>
      ) : (
        <>
          <div className="swatches gradient-presets">
            {GRADIENT_PRESETS.map((p) => (
              <button key={p.name} className="swatch wide" title={p.name} aria-label={`Gradient ${p.name}`} style={{ background: backgroundCss({ background: p.g.from, fill: p.g }) }} onClick={() => mutate((r) => void (r.fill = { ...p.g }))} />
            ))}
          </div>
          <ColourField value={g.from} label="Gradient start colour" onChange={(c, history) => setG((x) => (x.from = c), history)}>
            <span className="small colour-name">From</span>
          </ColourField>
          <ColourField value={g.to} label="Gradient end colour" onChange={(c, history) => setG((x) => (x.to = c), history)}>
            <span className="small colour-name">To</span>
          </ColourField>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn icon sm ghost" title="Swap the colours" aria-label="Swap gradient colours" onClick={() => setG((x) => ([x.from, x.to] = [x.to, x.from]))}>
              <ArrowLeftRight size={13} />
            </button>
            <Seg
              value={g.type}
              onChange={(type) => setG((x) => (x.type = type))}
              label="Gradient shape"
              options={[
                { value: 'linear', label: 'Linear' },
                { value: 'radial', label: 'Radial' },
              ]}
            />
          </div>
          {g.type === 'linear' && <SliderRow label="Angle" value={g.angle} min={0} max={360} step={5} format={(v) => `${v}°`} onStart={beginGesture} onEnd={endGesture} onChange={(v) => setG((x) => (x.angle = v), false)} />}
        </>
      )}
    </div>
  );
}

const DASHES: { value: Dash; label: string }[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'dotted', label: 'Dotted' },
];

const ALIGNS: { to: AlignTo; label: string; icon: ReactNode }[] = [
  { to: 'left', label: 'Align left', icon: <AlignStartVertical size={14} /> },
  { to: 'center', label: 'Align centre', icon: <AlignCenterVertical size={14} /> },
  { to: 'right', label: 'Align right', icon: <AlignEndVertical size={14} /> },
  { to: 'top', label: 'Align top', icon: <AlignStartHorizontal size={14} /> },
  { to: 'middle', label: 'Align middle', icon: <AlignCenterHorizontal size={14} /> },
  { to: 'bottom', label: 'Align bottom', icon: <AlignEndHorizontal size={14} /> },
];

const tenth = (v: number) => Math.round(v * 10) / 10;

/** Where a text, line or box sits on its page, in mm, with buttons that line it up with the margins. */
function PositionPanel({ sheet, region, rect, line, onChange }: { sheet: Sheet; region: Region; rect: Rect; line?: boolean; onChange(r: Rect): void }) {
  const format = useProjectStore((s) => s.project!.format);
  const rb = regionBoxMm(format, sheet, region.side);
  const margin = regionMarginMm(format, region);
  const x0 = rect.x * rb.w;
  const y0 = rect.y * rb.h;
  const x1 = (rect.x + rect.w) * rb.w;
  const y1 = (rect.y + rect.h) * rb.h;
  const field = (label: string, value: number, set: (v: number) => Rect, min?: number) => <NumberField label={label} value={tenth(value)} step={0.5} min={min} suffix="mm" onChange={(v) => onChange(set(v))} />;
  return (
    <div className="position">
      <div className="position-grid">
        {line ? (
          <>
            {field('Start X', x0, (v) => ({ ...rect, x: v / rb.w, w: (x1 - v) / rb.w }))}
            {field('Start Y', y0, (v) => ({ ...rect, y: v / rb.h, h: (y1 - v) / rb.h }))}
            {field('End X', x1, (v) => ({ ...rect, w: (v - x0) / rb.w }))}
            {field('End Y', y1, (v) => ({ ...rect, h: (v - y0) / rb.h }))}
          </>
        ) : (
          <>
            {field('From left', x0, (v) => ({ ...rect, x: v / rb.w }))}
            {field('From top', y0, (v) => ({ ...rect, y: v / rb.h }))}
            {field('Width', rect.w * rb.w, (v) => ({ ...rect, w: v / rb.w }), 2)}
            {field('Height', rect.h * rb.h, (v) => ({ ...rect, h: v / rb.h }), 2)}
          </>
        )}
      </div>
      {line && <span className="faint small">Length {tenth(Math.hypot(x1 - x0, y1 - y0))} mm</span>}
      <div className="row wrap align-row" role="group" aria-label="Align on page">
        <span className="small muted grow">Align on page</span>
        {ALIGNS.map((a) => (
          <button key={a.to} className="btn icon sm" aria-label={a.label} title={`${a.label} (inside the margins)`} onClick={() => onChange(alignRect(rect, rb, margin, a.to))}>
            {a.icon}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Copies a text, line or box and selects the copy. */
function duplicate(sheetIndex: number, regionId: string, kind: 'text' | 'shape', id: string) {
  let copy: string | null = null;
  useProjectStore.getState().update((d) => void (copy = duplicateItem(d, sheetIndex, regionId, kind, id)));
  const c = copy as string | null;
  if (c) useUI.getState().select(kind === 'text' ? { type: 'text', regionId, textId: c } : { type: 'shape', regionId, shapeId: c });
}

function ShapePanel({ sheet, region, shape }: { sheet: Sheet; region: Region; shape: Shape }) {
  const { update, beginGesture, endGesture } = useProjectStore.getState();
  const select = useUI((s) => s.select);
  const mut = (fn: (x: Shape) => void, history = true) =>
    update(
      (d) => {
        const x = d.sheets
          .find((s) => s.id === sheet.id)
          ?.regions.find((r) => r.id === region.id)
          ?.shapes.find((y) => y.id === shape.id);
        if (x) fn(x);
      },
      { history },
    );
  const box = shape.kind === 'box';
  const sheetIndex = useUI((s) => s.sheetIndex);
  const order = region.shapes.findIndex((x) => x.id === shape.id);
  const reorder = (step: number) =>
    update((d) => {
      const list = d.sheets.find((s) => s.id === sheet.id)?.regions.find((r) => r.id === region.id)?.shapes;
      const i = list?.findIndex((x) => x.id === shape.id) ?? -1;
      if (!list || i < 0 || i + step < 0 || i + step >= list.length) return;
      const [x] = list.splice(i, 1);
      list.splice(i + step, 0, x);
    });
  return (
    <div className="panel shape-panel">
      <div className="row">
        <strong className="grow">{box ? 'Box' : 'Line'}</strong>
        <button className="btn icon sm ghost" aria-label="Deselect" onClick={() => select({ type: 'region', regionId: region.id })}>
          <X size={13} />
        </button>
      </div>
      <ColourField value={shape.stroke} label={box ? 'Outline colour' : 'Line colour'} onChange={(c, history) => mut((x) => (x.stroke = c), history)}>
        <span className="small colour-name">{box ? 'Outline' : 'Colour'}</span>
      </ColourField>
      {box && (
        <label className="row small" style={{ gap: 4 }}>
          <input type="checkbox" checked={shape.fill !== null} aria-label="Fill the box" onChange={(e) => mut((x) => (x.fill = e.target.checked ? (x.fill ?? '#ffffff') : null))} /> Fill
        </label>
      )}
      {box && shape.fill !== null && (
        <ColourField value={shape.fill} label="Fill colour" onChange={(c, history) => mut((x) => (x.fill = c), history)}>
          <span className="small colour-name">Fill</span>
        </ColourField>
      )}
      <SliderRow label="Thickness" value={shape.strokePt} min={box ? 0 : 0.25} max={20} step={0.25} format={(v) => `${v} pt`} onStart={beginGesture} onEnd={endGesture} onChange={(v) => mut((x) => (x.strokePt = v), false)} />
      <Seg value={shape.dash} onChange={(dash) => mut((x) => (x.dash = dash))} label="Line style" options={DASHES} />
      {!box && <span className="faint small">Drag the ends to move them; hold Shift to keep the line straight or at 45°.</span>}
      <PositionPanel sheet={sheet} region={region} rect={shape.rect} line={!box} onChange={(r) => mut((x) => (x.rect = r))} />
      <div className="row wrap" style={{ gap: 6 }}>
        <button className="btn sm" disabled={order >= region.shapes.length - 1} onClick={() => reorder(1)} title="Draw it above the next line or box (texts always stay on top)">
          <ChevronsUp size={13} /> Bring forward
        </button>
        <button className="btn sm" disabled={order <= 0} onClick={() => reorder(-1)} title="Draw it below the previous line or box">
          <ChevronsDown size={13} /> Send backward
        </button>
        <button className="btn sm" title="Cmd+D" onClick={() => duplicate(sheetIndex, region.id, 'shape', shape.id)}>
          <CopyPlus size={13} /> Duplicate
        </button>
      </div>
      <button
        className="btn sm danger"
        onClick={() => {
          update((d) => {
            const r = d.sheets.find((s) => s.id === sheet.id)?.regions.find((x) => x.id === region.id);
            if (r) r.shapes = r.shapes.filter((x) => x.id !== shape.id);
          });
          select({ type: 'region', regionId: region.id });
        }}
      >
        <Trash2 size={13} /> Delete {box ? 'box' : 'line'}
      </button>
    </div>
  );
}

/** The album's colours, offered in every colour field. */
function AlbumColours() {
  const palette = useProjectStore((s) => albumPalette(s.project!));
  const set = (colours: string[]) => useProjectStore.getState().update((d) => void (d.palette = { name: palette.name, colours }));
  const addRef = useNativeChange((c) => !palette.colours.includes(c.toLowerCase()) && set([...palette.colours, c.toLowerCase()]));
  return (
    <div className="panel">
      <div className="row">
        <strong className="grow">Album colours</strong>
        <button className="btn sm" onClick={() => useUI.getState().openDialog('palette')}>
          <PaletteIcon size={13} /> Change colours
        </button>
      </div>
      <div className="album-colours" role="list" aria-label={`Album colours: ${palette.name}`}>
        {palette.colours.map((c) => (
          <span key={c} role="listitem" className="album-colour" style={{ background: c }} title={c} aria-label={c}>
            <button aria-label={`Remove ${c} from the album colours`} onClick={() => set(palette.colours.filter((x) => x !== c))}>
              <X size={10} />
            </button>
          </span>
        ))}
        <label className="album-colour add" title="Add a colour">
          <Plus size={12} />
          <input type="color" ref={addRef} defaultValue="#808080" aria-label="Add a colour to the album" />
        </label>
      </div>
      <span className="faint small">{palette.name}: one click away in every colour field.</span>
    </div>
  );
}

function setTone(sheetIndex: number | null, tone: Tone) {
  useProjectStore.getState().update((d) =>
    forEachPlacement(d, (p, { sheetIndex: i }) => {
      if (sheetIndex === null || i === sheetIndex) p.tone = tone;
    }),
  );
}

function LayoutThumb({ t, format, sheet, region, active, suggested, onClick, ctx }: { t: Template; format: AlbumFormat; sheet: Sheet; region: Region; active: boolean; suggested: boolean; onClick(): void; ctx: LayoutCtx }) {
  const rb = regionBoxMm(format, sheet, region.side);
  const rects = templateRects(t, rb.w, rb.h, regionMarginMm(format, region), regionGapMm(format, region), bindingSides(ctx));
  const W = 70;
  const H = (W * rb.h) / rb.w;
  const h = Math.min(H, 56);
  const w = (h * rb.w) / rb.h;
  return (
    <button className={`layout-thumb ${active ? 'active' : ''} ${suggested && !active ? 'suggested' : ''}`} title={t.name} aria-label={t.name} onClick={onClick}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        <rect x={0} y={0} width={w} height={h} fill="#e9e6df" />
        {rects.map((r, i) => (
          <rect key={i} x={r.x * w} y={r.y * h} width={r.w * w} height={r.h * h} fill="#8f8a80" />
        ))}
        {templateCount(t) === 0 && (
          <text x={w / 2} y={h / 2 + 3} textAnchor="middle" fontSize="8" fill="#8f8a80">
            Aa
          </text>
        )}
      </svg>
    </button>
  );
}

// ------------------------------------------------------------------ frame

function FramePanel({ sheet, region, frameId }: { sheet: Sheet; region: Region; frameId: string }) {
  const project = useProjectStore((s) => s.project)!;
  const [adjustOpen, setAdjustOpen] = useState(() => readPref<string>('adjustPhoto', 'closed', (v) => v === 'open' || v === 'closed') === 'open');
  const photos = useProjectStore((s) => s.photos);
  const linkStatus = useProjectStore((s) => s.linkStatus);
  const cropping = useUI((s) => s.cropFrameId === frameId);
  const layoutEdit = useUI((s) => s.layoutEdit);
  const { setCrop, select } = useUI.getState();
  const { update, beginGesture, endGesture } = useProjectStore.getState();
  const frame = region.frames.find((f) => f.id === frameId)!;
  const p = frame.placement;
  const photo = p ? photos[p.photoId] : undefined;
  const url = usePhotoUrl(p?.photoId, 'thumb');
  const box = frameBoxMm(project.format, sheet, region.side, frame.rect);
  const units = project.settings.units;

  const mut = (fn: (pl: Placement) => void, history = true) =>
    update(
      (d) => {
        const f = findFrame(d, sheet.id, region.id, frameId);
        if (f?.placement) fn(f.placement);
      },
      { history },
    );

  const deleteFrame = () => {
    update((d) => {
      const r = d.sheets.find((s) => s.id === sheet.id)?.regions.find((x) => x.id === region.id);
      if (!r) return;
      r.frames = r.frames.filter((f) => f.id !== frameId);
      r.templateId = null;
    });
    select({ type: 'region', regionId: region.id });
  };

  const header = (
    <div className="row">
      <strong className="grow">Frame</strong>
      <span className="faint small">
        {fmtLength(box.w, units)} × {fmtLength(box.h, units)}
      </span>
      <button className="btn icon sm ghost" aria-label="Deselect" onClick={() => select({ type: 'region', regionId: region.id })}>
        <X size={13} />
      </button>
    </div>
  );

  if (!p || !photo)
    return (
      <div className="panel">
        {header}
        <p className="muted small" style={{ margin: 0 }}>
          Drag a photo from the tray onto this frame, or double-click a photo in the tray to place it here.
        </p>
        {layoutEdit && (
          <button className="btn sm danger" onClick={deleteFrame}>
            <Trash2 size={13} /> Delete frame
          </button>
        )}
      </div>
    );

  const dpi = frameDpi(project.format, sheet, region.side, frame, photo) ?? 0;
  const level = dpiLevel(dpi);
  const ref = printRef(photo);
  const status = linkStatus[photo.id] ?? 'unknown';
  const rs = rotatedSize(photo.width, photo.height, p.rotation);
  const sourceLabel = {
    original: `Original ${ref ? KIND_LABEL[ref.kind] : ''}`,
    developed: `Developed ${ref ? KIND_LABEL[ref.kind] : ''}`,
    'embedded-preview': 'RAW embedded preview',
    'proxy-only': 'Low-res copy only',
  }[photo.printSource];

  return (
    <div className="panel">
      {header}
      <div className="row" style={{ alignItems: 'flex-start' }}>
        {url && <img src={url} alt="" style={{ width: 64, height: 64, objectFit: 'contain', background: 'var(--panel-3)', borderRadius: 4 }} />}
        <div className="col grow" style={{ gap: 2, minWidth: 0 }}>
          <span className="ellipsis" title={ref?.relativePath ?? photo.fileName}>
            {photo.fileName}
          </span>
          <span className="faint small ellipsis">{[photo.camera, photo.captureDate ? new Date(photo.captureDate).toLocaleDateString() : null].filter(Boolean).join(' · ')}</span>
          <span className="small">
            {sourceLabel} · {rs.w} × {rs.h}
          </span>
          <span className="row small" style={{ gap: 6 }}>
            <span className={`badge ${level === 'good' ? 'ok' : level === 'fair' ? 'warn' : 'danger'}`}>{Math.round(dpi)} dpi</span>
            <span className={`badge ${status === 'linked' ? 'ok' : status === 'unknown' ? '' : 'warn'}`}>{status === 'unknown' ? 'link not checked' : status}</span>
          </span>
        </div>
      </div>
      {photo.printSource === 'embedded-preview' && (
        <span className="small" style={{ color: 'var(--warn)' }}>
          For best print quality link a developed TIFF/JPEG in Links.
        </span>
      )}

      <div className="row" style={{ gap: 6 }}>
        <button className={`btn sm ${cropping ? 'active' : ''}`} onClick={() => setCrop(cropping ? null : frameId)} title="Drag the photo to reposition, scroll to zoom (or double-click the frame)">
          <Crop size={13} /> {cropping ? 'Done' : 'Crop'}
        </button>
        <Seg
            value={p.fit}
            onChange={(fit) => mut((pl) => ((pl.fit = fit), (pl.zoom = 1)))}
            label="Fit"
            options={[
              { value: 'cover', label: <Maximize size={13} />, title: 'Fill the frame' },
              { value: 'contain', label: <Minimize size={13} />, title: 'Show the whole photo' },
            ]}
          />
        <div className="spacer" />
        <button className="btn icon sm" title="Rotate left" aria-label="Rotate left" onClick={() => mut((pl) => (pl.rotation = ((pl.rotation + 270) % 360) as Rotation))}>
          <RotateCcw size={13} />
        </button>
        <button className="btn icon sm" title="Rotate right" aria-label="Rotate right" onClick={() => mut((pl) => (pl.rotation = ((pl.rotation + 90) % 360) as Rotation))}>
          <RotateCw size={13} />
        </button>
        <button className={`btn icon sm ${p.flipH ? 'active' : ''}`} title="Mirror" aria-label="Mirror" onClick={() => mut((pl) => (pl.flipH = !pl.flipH))}>
          <FlipHorizontal2 size={13} />
        </button>
      </div>
      <SliderRow label="Zoom" value={p.zoom} min={p.fit === 'contain' ? 0.3 : 1} max={5} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onStart={beginGesture} onEnd={endGesture} onChange={(v) => mut((pl) => (pl.zoom = v), false)} />
      <button className="btn sm ghost" onClick={() => mut((pl) => ((pl.zoom = 1), (pl.cx = 0.5), (pl.cy = 0.5)))}>
        <Undo size={13} /> Reset crop
      </button>

      <span className="small muted">Tone</span>
      <Seg value={p.tone} onChange={(tone) => mut((pl) => (pl.tone = tone))} label="Tone" options={TONES} />
      <details
        className="adjust-photo"
        open={adjustOpen}
        onToggle={(e) => {
          const open = (e.currentTarget as HTMLDetailsElement).open;
          setAdjustOpen(open);
          writePref('adjustPhoto', open ? 'open' : 'closed');
        }}
      >
        <summary>
          <SlidersHorizontal size={13} /> Adjust photo{p.brightness !== 1 || p.contrast !== 1 || p.saturation !== 1 ? ' (changed)' : ''}
        </summary>
        <SliderRow label="Brightness" value={p.brightness} min={0.5} max={1.5} step={0.01} format={(v) => `${Math.round((v - 1) * 100)}`} onStart={beginGesture} onEnd={endGesture} onChange={(v) => mut((pl) => (pl.brightness = v), false)} />
          <SliderRow label="Contrast" value={p.contrast} min={0.5} max={1.5} step={0.01} format={(v) => `${Math.round((v - 1) * 100)}`} onStart={beginGesture} onEnd={endGesture} onChange={(v) => mut((pl) => (pl.contrast = v), false)} />
          {p.tone === 'colour' && (
            <SliderRow label="Saturation" value={p.saturation} min={0} max={2} step={0.01} format={(v) => `${Math.round((v - 1) * 100)}`} onStart={beginGesture} onEnd={endGesture} onChange={(v) => mut((pl) => (pl.saturation = v), false)} />
          )}
          {(p.brightness !== 1 || p.contrast !== 1 || p.saturation !== 1) && (
            <button className="btn sm ghost" onClick={() => mut((pl) => ((pl.brightness = 1), (pl.contrast = 1), (pl.saturation = 1)))}>
              <Undo size={13} /> Reset adjustments
            </button>
          )}
      </details>
      <PhotoBorder sheet={sheet} region={region} frameId={frameId} />
      <div className="row wrap" style={{ gap: 6 }}>
        <button
          className="btn sm"
          onClick={() =>
            update((d) => {
              const f = findFrame(d, sheet.id, region.id, frameId);
              if (f) f.placement = null;
            })
          }
        >
          <X size={13} /> Remove photo
        </button>
        {layoutEdit && (
          <button className="btn sm danger" onClick={deleteFrame}>
            <Trash2 size={13} /> Delete frame
          </button>
        )}
      </div>
    </div>
  );
}

/** A border inside the edge of the photo, for this photo or all of them. */
function PhotoBorder({ sheet, region, frameId }: { sheet: Sheet; region: Region; frameId: string }) {
  const { update, beginGesture, endGesture } = useProjectStore.getState();
  const frame = region.frames.find((f) => f.id === frameId)!;
  const border = frame.border ?? { widthPt: 0, color: '#ffffff' };
  const mut = (fn: (b: FrameBorder) => void, history = true) =>
    update(
      (d) => {
        const f = findFrame(d, sheet.id, region.id, frameId);
        if (!f) return;
        f.border = { ...(f.border ?? { widthPt: 0, color: '#ffffff' }) };
        fn(f.border);
      },
      { history },
    );
  return (
    <div className="col photo-border" style={{ gap: 4 }}>
      <ColourField value={border.color} label="Border colour" onChange={(c, history) => mut((b) => (b.color = c), history)}>
        <span className="small muted colour-name">Border</span>
      </ColourField>
      <SliderRow label="Border width" value={border.widthPt} min={0} max={10} step={0.25} format={(v) => (v ? `${v} pt` : 'none')} onStart={beginGesture} onEnd={endGesture} onChange={(v) => mut((b) => (b.widthPt = v), false)} />
      <button
        className="btn sm ghost"
        onClick={() =>
          update((d) => {
            for (const s of d.sheets) for (const r of s.regions) for (const f of r.frames) f.border = border.widthPt > 0 ? { ...border } : null;
          })
        }
      >
        {border.widthPt > 0 ? 'Same border on every photo' : 'Remove borders from every photo'}
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ text

function TextPanel({ sheet, region, text }: { sheet: Sheet; region: Region; text: TextBox }) {
  const { update } = useProjectStore.getState();
  const select = useUI((s) => s.select);
  const sheetIndex = useUI((s) => s.sheetIndex);
  const format = useProjectStore((s) => s.project!.format);
  const rb = regionBoxMm(format, sheet, region.side);
  const mut = (fn: (t: TextBox) => void, history = true) =>
    update(
      (d) => {
        const t = d.sheets
          .find((s) => s.id === sheet.id)
          ?.regions.find((r) => r.id === region.id)
          ?.texts.find((x) => x.id === text.id);
        if (t) fn(t);
      },
      { history },
    );
  return (
    <div className="panel">
      <div className="row">
        <strong className="grow">Text</strong>
        <button className="btn icon sm ghost" aria-label="Deselect" onClick={() => select({ type: 'region', regionId: region.id })}>
          <X size={13} />
        </button>
      </div>
      <textarea
        className="input"
        rows={3}
        value={text.text}
        aria-label="Text"
        onChange={(e) => mut((t) => (t.text = e.target.value), false)}
        onFocus={() => useProjectStore.getState().beginGesture()}
        onBlur={() => useProjectStore.getState().endGesture()}
      />
      <FontPicker
        family={text.fontFamily}
        source={text.fontSource}
        onChange={(family, source) =>
          mut((t) => {
            t.fontFamily = family;
            t.fontSource = source;
          })
        }
      />
      <SliderRow
        label="Size"
        value={text.fontSizePt}
        min={6}
        max={120}
        step={1}
        format={(v) => `${v} pt`}
        onStart={() => useProjectStore.getState().beginGesture()}
        onEnd={() => useProjectStore.getState().endGesture()}
        onChange={(v) => mut((t) => (t.fontSizePt = v), false)}
      />
      <div className="row wrap" style={{ gap: 6 }}>
        <Seg
          value={text.valign ?? 'top'}
          onChange={(valign) => mut((t) => (t.valign = valign))}
          label="Vertical alignment"
          options={[
            { value: 'top', label: <AlignVerticalJustifyStart size={13} />, title: 'Lines at the top of the box' },
            { value: 'middle', label: <AlignVerticalJustifyCenter size={13} />, title: 'Lines in the middle of the box' },
            { value: 'bottom', label: <AlignVerticalJustifyEnd size={13} />, title: 'Lines at the bottom of the box' },
          ]}
        />
        <Seg
          value={text.align}
          onChange={(align) => mut((t) => (t.align = align))}
          label="Alignment"
          options={[
            { value: 'left', label: <AlignLeft size={13} /> },
            { value: 'center', label: <AlignCenter size={13} /> },
            { value: 'right', label: <AlignRight size={13} /> },
          ]}
        />
      </div>
      <div className="row" style={{ gap: 6 }}>
        <button className={`btn icon sm ${text.weight === 700 ? 'active' : ''}`} aria-label="Bold" aria-pressed={text.weight === 700} onClick={() => mut((t) => (t.weight = t.weight === 700 ? 400 : 700))}>
          <Bold size={13} />
        </button>
        <button className={`btn icon sm ${text.italic ? 'active' : ''}`} aria-label="Italic" aria-pressed={text.italic} onClick={() => mut((t) => (t.italic = !t.italic))}>
          <Italic size={13} />
        </button>
        <select className="select grow" aria-label="Direction" value={text.rotation} onChange={(e) => mut((t) => (t.rotation = Number(e.target.value) as TextBox['rotation']))}>
          <option value={0}>Horizontal</option>
          <option value={-90}>Vertical, bottom to top</option>
          <option value={90}>Vertical, top to bottom</option>
        </select>
      </div>
      <ColourField value={text.color} label="Text colour" onChange={(c, history) => mut((t) => (t.color = c), history)}>
        <span className="small colour-name">Colour</span>
      </ColourField>
      <PositionPanel sheet={sheet} region={region} rect={text.rect} onChange={(r) => mut((t) => (t.rect = r))} />
      <div className="row wrap" style={{ gap: 6 }}>
        <button className="btn sm" title="Middle of the page, across and down" onClick={() => mut((t) => (t.rect = alignRect(alignRect(t.rect, rb, 0, 'center'), rb, 0, 'middle')))}>
          <Focus size={13} /> Centre on page
        </button>
        <button className="btn sm" title="Make the box just tall enough for its lines" disabled={!text.text.trim()} onClick={() => mut((t) => (t.rect = fitTextRect(t, rb, measureContext())))}>
          <Shrink size={13} /> Fit box to text
        </button>
        <button className="btn sm" title="Cmd+D" onClick={() => duplicate(sheetIndex, region.id, 'text', text.id)}>
          <CopyPlus size={13} /> Duplicate
        </button>
      </div>
      <button
        className="btn sm danger"
        onClick={() => {
          update((d) => {
            const r = d.sheets.find((s) => s.id === sheet.id)?.regions.find((x) => x.id === region.id);
            if (r) r.texts = r.texts.filter((t) => t.id !== text.id);
          });
          select({ type: 'region', regionId: region.id });
        }}
      >
        <Trash2 size={13} /> Delete text
      </button>
    </div>
  );
}
