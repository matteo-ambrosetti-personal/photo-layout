import { useMemo, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, ArrowLeftRight, Bold, Copy, Crop, FlipHorizontal2, Italic, Maximize, Minimize, Printer, RotateCcw, RotateCw, Settings2, Trash2, Undo, X } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { applyTemplate, duplicateSheet, findFrame, forEachPlacement, layoutCtx, makePageSheet, reflowRegion, templatesForRegion } from '../../model/ops';
import { bindingSides, dpiLevel, frameDpi, frameBoxMm, regionBoxMm, regionGapMm, regionMarginMm, rotatedSize, type LayoutCtx } from '../../model/geometry';
import { templateCount, templateRects, type Template } from '../../model/templates';
import type { AlbumFormat, Dash, FrameBorder, Gradient, Placement, Region, Rotation, Shape, Sheet, TextBox, Tone } from '../../model/types';
import { GRADIENT_PRESETS, backgroundCss, defaultGradient } from '../../model/graphics';
import { Seg, SliderRow, usePhotoUrl } from '../components/common';
import { FONTS } from '../fonts';
import { fmtLength } from '../../model/formats';
import { KIND_LABEL } from '../../imaging/kinds';
import { printRef } from '../../files/linker';
import { activePages, activeRegion, bookPages, isUnprinted } from '../../model/bookPages';
import { isDiy } from '../../model/production';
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
      <AdvancedSwitch />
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
    </div>
  );
}

function AdvancedSwitch() {
  const advanced = useUI((s) => s.advanced);
  const setAdvanced = useUI((s) => s.setAdvanced);
  return (
    <button className="btn sm ghost advanced-switch" aria-pressed={advanced} onClick={() => setAdvanced(!advanced)}>
      <Settings2 size={13} /> {advanced ? 'Hide advanced tools' : 'More tools: margins, frames by hand, photo adjustments'}
    </button>
  );
}

// ------------------------------------------------------------------ page

const SWATCHES = ['#ffffff', '#f6f3ec', '#ece4d4', '#d9d6cf', '#8c8a86', '#3a3a3c', '#111111', '#000000'];

function PagePanel({ sheet, region, regions, sheetIndex }: { sheet: Sheet; region: Region; regions: Region[]; sheetIndex: number }) {
  const advanced = useUI((s) => s.advanced);
  const project = useProjectStore((s) => s.project)!;
  const customs = useProjectStore((s) => s.customLayouts);
  const { update, beginGesture, endGesture } = useProjectStore.getState();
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
  const margin = regionMarginMm(format, region);
  const ctx = layoutCtx(project, sheetIndex, region);
  const gap = regionGapMm(format, region);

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
        {advanced && (
          <>
            <SliderRow
              label="Margin"
              value={margin}
              min={0}
              max={40}
              step={0.5}
              format={(v) => `${v} mm`}
              onStart={beginGesture}
              onEnd={endGesture}
              onChange={(v) =>
                mutateRegion((r, s) => {
                  r.marginMm = v;
                  reflowRegion(format, s, r, customs);
                })
              }
            />
            <SliderRow
              label="Gap"
              value={gap}
              min={0}
              max={30}
              step={0.5}
              format={(v) => `${v} mm`}
              onStart={beginGesture}
              onEnd={endGesture}
              onChange={(v) =>
                mutateRegion((r, s) => {
                  r.gapMm = v;
                  reflowRegion(format, s, r, customs);
                })
              }
            />
            {(region.marginMm !== null || region.gapMm !== null) && (
              <button
                className="btn sm ghost"
                onClick={() =>
                  mutateRegion((r, s) => {
                    r.marginMm = null;
                    r.gapMm = null;
                    reflowRegion(format, s, r, customs);
                  })
                }
              >
                <Undo size={13} /> Use album margin and gap
              </button>
            )}
          </>
        )}
      </div>
      <BackgroundPanel sheet={sheet} region={region} sheetIndex={sheetIndex} mutateRegion={mutateRegion} />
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
          advanced && (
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
          )
        )}
      </div>
    </>
  );
}

function BackgroundPanel({ sheet, region, sheetIndex, mutateRegion }: { sheet: Sheet; region: Region; sheetIndex: number; mutateRegion(fn: (r: Region, s: Sheet) => void, history?: boolean): void }) {
  const { update, beginGesture, endGesture } = useProjectStore.getState();
  const g = region.fill ?? null;
  const pageCount = useProjectStore((s) => s.project!.sheets.filter((x) => x.kind === sheet.kind).length);
  const copyTo = (where: 'sheet' | 'book') =>
    update((d) => {
      const sheets = where === 'sheet' ? [d.sheets[sheetIndex]] : d.sheets.filter((x) => x.kind === sheet.kind);
      for (const s of sheets)
        for (const r of s.regions) {
          r.background = region.background;
          r.fill = g ? { ...g } : null;
        }
    });
  const setG = (fn: (x: Gradient) => void, history = true) => mutateRegion((r) => void (r.fill && fn(r.fill)), history);
  return (
    <div className="panel background-panel">
      <div className="row">
        <strong className="grow">Background</strong>
        <Seg
          value={g ? 'gradient' : 'colour'}
          onChange={(v) => mutateRegion((r) => void (r.fill = v === 'gradient' ? defaultGradient(r.background) : null))}
          label="Background kind"
          options={[
            { value: 'colour', label: 'Colour' },
            { value: 'gradient', label: 'Gradient' },
          ]}
        />
      </div>
      {!g ? (
        <div className="swatches">
          {SWATCHES.map((c) => (
            <button key={c} className={`swatch ${region.background.toLowerCase() === c ? 'active' : ''}`} style={{ background: c }} aria-label={`Background ${c}`} onClick={() => mutateRegion((r) => void (r.background = c))} />
          ))}
          <input type="color" value={region.background} aria-label="Custom background colour" onChange={(e) => mutateRegion((r) => void (r.background = e.target.value), false)} />
        </div>
      ) : (
        <>
          <div className="swatches gradient-presets">
            {GRADIENT_PRESETS.map((p) => (
              <button key={p.name} className="swatch wide" title={p.name} aria-label={`Gradient ${p.name}`} style={{ background: backgroundCss({ background: p.g.from, fill: p.g }) }} onClick={() => mutateRegion((r) => void (r.fill = { ...p.g }))} />
            ))}
          </div>
          <div className="row wrap" style={{ gap: 8 }}>
            <label className="row small" style={{ gap: 4 }}>
              From <input type="color" value={g.from} aria-label="Gradient start colour" onChange={(e) => setG((x) => (x.from = e.target.value), false)} />
            </label>
            <label className="row small" style={{ gap: 4 }}>
              To <input type="color" value={g.to} aria-label="Gradient end colour" onChange={(e) => setG((x) => (x.to = e.target.value), false)} />
            </label>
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
      <div className="row wrap" style={{ gap: 6 }}>
        {sheet.regions.length > 1 && (
          <button className="btn sm ghost" onClick={() => copyTo('sheet')}>
            Use on both pages
          </button>
        )}
        {pageCount > 1 && (
          <button className="btn sm ghost" onClick={() => copyTo('book')}>
            Use on every {sheet.kind === 'cover' ? 'cover' : 'page'}
          </button>
        )}
      </div>
    </div>
  );
}

const DASHES: { value: Dash; label: string }[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'dotted', label: 'Dotted' },
];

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
  return (
    <div className="panel shape-panel">
      <div className="row">
        <strong className="grow">{box ? 'Box' : 'Line'}</strong>
        <button className="btn icon sm ghost" aria-label="Deselect" onClick={() => select({ type: 'region', regionId: region.id })}>
          <X size={13} />
        </button>
      </div>
      <div className="row wrap" style={{ gap: 8 }}>
        <label className="row small" style={{ gap: 4 }}>
          {box ? 'Outline' : 'Colour'} <input type="color" value={shape.stroke} aria-label={box ? 'Outline colour' : 'Line colour'} onChange={(e) => mut((x) => (x.stroke = e.target.value), false)} />
        </label>
        {box && (
          <>
            <label className="row small" style={{ gap: 4 }}>
              <input type="checkbox" checked={shape.fill !== null} aria-label="Fill the box" onChange={(e) => mut((x) => (x.fill = e.target.checked ? (x.fill ?? '#ffffff') : null))} /> Fill
            </label>
            {shape.fill !== null && <input type="color" value={shape.fill} aria-label="Fill colour" onChange={(e) => mut((x) => (x.fill = e.target.value), false)} />}
          </>
        )}
      </div>
      <SliderRow label="Thickness" value={shape.strokePt} min={box ? 0 : 0.25} max={20} step={0.25} format={(v) => `${v} pt`} onStart={beginGesture} onEnd={endGesture} onChange={(v) => mut((x) => (x.strokePt = v), false)} />
      <Seg value={shape.dash} onChange={(dash) => mut((x) => (x.dash = dash))} label="Line style" options={DASHES} />
      {!box && <span className="faint small">Drag the ends to move them; hold Shift to keep the line straight or at 45°.</span>}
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
  const advanced = useUI((s) => s.advanced);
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
        {advanced && (
          <Seg
            value={p.fit}
            onChange={(fit) => mut((pl) => ((pl.fit = fit), (pl.zoom = 1)))}
            label="Fit"
            options={[
              { value: 'cover', label: <Maximize size={13} />, title: 'Fill the frame' },
              { value: 'contain', label: <Minimize size={13} />, title: 'Show the whole photo' },
            ]}
          />
        )}
        <div className="spacer" />
        <button className="btn icon sm" title="Rotate left" aria-label="Rotate left" onClick={() => mut((pl) => (pl.rotation = ((pl.rotation + 270) % 360) as Rotation))}>
          <RotateCcw size={13} />
        </button>
        <button className="btn icon sm" title="Rotate right" aria-label="Rotate right" onClick={() => mut((pl) => (pl.rotation = ((pl.rotation + 90) % 360) as Rotation))}>
          <RotateCw size={13} />
        </button>
        {advanced && (
          <button className={`btn icon sm ${p.flipH ? 'active' : ''}`} title="Mirror" aria-label="Mirror" onClick={() => mut((pl) => (pl.flipH = !pl.flipH))}>
            <FlipHorizontal2 size={13} />
          </button>
        )}
      </div>
      <SliderRow label="Zoom" value={p.zoom} min={p.fit === 'contain' ? 0.3 : 1} max={5} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onStart={beginGesture} onEnd={endGesture} onChange={(v) => mut((pl) => (pl.zoom = v), false)} />
      <button className="btn sm ghost" onClick={() => mut((pl) => ((pl.zoom = 1), (pl.cx = 0.5), (pl.cy = 0.5)))}>
        <Undo size={13} /> Reset crop
      </button>

      <span className="small muted">Tone</span>
      <Seg value={p.tone} onChange={(tone) => mut((pl) => (pl.tone = tone))} label="Tone" options={TONES} />
      {advanced && (
        <>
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
        </>
      )}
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
      <div className="row">
        <span className="small muted grow">Border</span>
        <input type="color" value={border.color} aria-label="Border colour" onChange={(e) => mut((b) => (b.color = e.target.value), false)} />
      </div>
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
      <select className="select" value={text.fontFamily} aria-label="Font" onChange={(e) => mut((t) => (t.fontFamily = e.target.value))}>
        {FONTS.map((f) => (
          <option key={f.family} value={f.family}>
            {f.label}
          </option>
        ))}
      </select>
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
          value={text.align}
          onChange={(align) => mut((t) => (t.align = align))}
          label="Alignment"
          options={[
            { value: 'left', label: <AlignLeft size={13} /> },
            { value: 'center', label: <AlignCenter size={13} /> },
            { value: 'right', label: <AlignRight size={13} /> },
          ]}
        />
        <button className={`btn icon sm ${text.weight === 700 ? 'active' : ''}`} aria-label="Bold" onClick={() => mut((t) => (t.weight = t.weight === 700 ? 400 : 700))}>
          <Bold size={13} />
        </button>
        <button className={`btn icon sm ${text.italic ? 'active' : ''}`} aria-label="Italic" onClick={() => mut((t) => (t.italic = !t.italic))}>
          <Italic size={13} />
        </button>
        <input type="color" value={text.color} aria-label="Text colour" onChange={(e) => mut((t) => (t.color = e.target.value), false)} />
      </div>
      <label className="row small">
        Direction
        <select className="select grow" value={text.rotation} onChange={(e) => mut((t) => (t.rotation = Number(e.target.value) as TextBox['rotation']))}>
          <option value={0}>Horizontal</option>
          <option value={-90}>Vertical, bottom to top</option>
          <option value={90}>Vertical, top to bottom</option>
        </select>
      </label>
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
