import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { activePages, bookPages, regionOfPage, type BookPage, type PageMap } from '../../model/bookPages';
import { isDiy } from '../../model/production';
import { sheetSizeMm } from '../../model/geometry';
import { technique } from '../../model/techniques';
import { locatePage, planFor } from '../../export/printExports';
import type { ImpositionPlan, Side } from '../../export/imposition';
import { innerLines, legendSvg, marksSvg } from '../../guide/sheetSvg';
import type { Photo, Project } from '../../model/types';
import { PageShiftPanel } from '../book/PageShift';
import { FaceView } from './PageView';
import { SheetView } from './SheetView';

/** Layout step, "Print sheet": the printed sheet that carries the pages being edited, with the photos on it. */
export function PrintSheetView({ width, height }: { width: number; height: number }) {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const sheetIndex = useUI((s) => Math.min(s.sheetIndex, project.sheets.length - 1));
  if (!isDiy(project.production)) return <LabSheet project={project} photos={photos} sheetIndex={sheetIndex} width={width} height={height} />;
  return <DiySheet project={project} photos={photos} sheetIndex={sheetIndex} width={width} height={height} />;
}

function DiySheet({ project, photos, sheetIndex, width, height }: { project: Project; photos: Record<string, Photo>; sheetIndex: number; width: number; height: number }) {
  const map = useMemo(() => bookPages(project), [project]);
  const plan = useMemo(() => planFor(project), [project]);
  const selection = useUI((s) => s.selection);
  const regionId = selection.type !== 'none' ? selection.regionId : null;
  const current = useMemo(() => activePages(project, map, sheetIndex, regionId).map((p) => p.number), [project, map, sheetIndex, regionId]);
  const home = current.length ? locatePage(plan, current[0]) : null;
  const [shown, setShown] = useState(home?.sheet ?? 0);
  useEffect(() => setShown(home?.sheet ?? 0), [home?.sheet]);
  const n = Math.min(shown, plan.sheets.length - 1);
  const sheet = plan.sheets[n];
  const t = technique(project.production.techniqueId);
  const sheetName = project.production.sheet.presetId ?? `${Math.round(plan.sheetW)} × ${Math.round(plan.sheetH)} mm`;
  if (!sheet) return <p className="muted center-note">Nothing to print yet.</p>;

  const sides: { side: Side; back: boolean }[] = [{ side: sheet.front, back: false }, ...(sheet.back ? [{ side: sheet.back, back: true }] : [])];
  const kinds = [...new Set(sides.flatMap(({ side, back }) => [...side.marks, ...innerLines(plan, n, back)].map((m) => m.kind)))];
  // Fit the sides next to each other (or stacked when that is larger), leaving room for the header, captions, legend and note.
  const avW = width - 48;
  const avH = height - 130 - kinds.length * 18;
  const k = sides.length;
  const across = Math.min((avW - (k - 1) * 24) / k / plan.sheetW, avH / plan.sheetH);
  const stacked = Math.min(avW / plan.sheetW, (avH - (k - 1) * 40) / k / plan.sheetH);
  const vertical = stacked > across * 1.15;
  const scale = Math.max(0.2, vertical ? stacked : across);

  return (
    <div className="print-sheet-view">
      <div className="row psv-head">
        <button className="btn icon sm" aria-label="Previous printed sheet" disabled={n === 0} onClick={() => setShown(n - 1)}>
          <ChevronLeft size={15} />
        </button>
        <strong>
          Printed sheet {n + 1} of {plan.sheets.length}
        </strong>
        <button className="btn icon sm" aria-label="Next printed sheet" disabled={n >= plan.sheets.length - 1} onClick={() => setShown(n + 1)}>
          <ChevronRight size={15} />
        </button>
        <span className="muted small">
          {plan.sheets.length} {sheetName} {plan.sheets.length > 1 ? 'sheets' : 'sheet'}, printed on {plan.doubleSided ? 'both sides' : 'one side'}, for {t.name.toLowerCase()}.
        </span>
      </div>
      <div className={`psv-sides ${vertical ? 'vertical' : ''}`}>
        {sides.map(({ side, back }) => (
          <figure key={back ? 'back' : 'front'}>
            <SideView project={project} photos={photos} map={map} plan={plan} side={side} sheetNo={n} back={back} scale={scale} current={current} />
            <figcaption>{back ? (plan.flip ? `Back (turn the sheet over on its ${plan.flip} edge)` : 'Back') : sheet.back ? 'Front' : 'Front (one side only)'}</figcaption>
          </figure>
        ))}
      </div>
      <div className="psv-legend" dangerouslySetInnerHTML={{ __html: legendSvg(kinds) }} />
      <p className="faint small psv-note">Big numbers are book pages; the page you are editing is outlined. Click a page to edit it.</p>
      {t.structure === 'zine-grid' && <ShiftDetails moved={Object.keys(project.production.pageShiftMm ?? {}).length} />}
    </div>
  );
}

/** One-sheet zines: the page shift, folded away under the sheet until wanted. */
function ShiftDetails({ moved }: { moved: number }) {
  return (
    <details className="psv-shift panel">
      <summary>
        Page shift <span className="faint small">{moved ? `${moved} ${moved > 1 ? 'pages' : 'page'} moved` : 'for pictures off-centre after folding'}</span>
      </summary>
      <PageShiftPanel />
    </details>
  );
}

function SideView({
  project,
  photos,
  map,
  plan,
  side,
  sheetNo,
  back,
  scale,
  current,
}: {
  project: Project;
  photos: Record<string, Photo>;
  map: PageMap;
  plan: ImpositionPlan;
  side: Side;
  sheetNo: number;
  back: boolean;
  scale: number;
  current: number[];
}) {
  const setSheet = useUI((s) => s.setSheet);
  const select = useUI((s) => s.select);
  const lines = useMemo(() => innerLines(plan, sheetNo, back), [plan, sheetNo, back]);
  const edit = (page: BookPage) => {
    setSheet(page.sheetIndex);
    const region = regionOfPage(project, page);
    if (region) select({ type: 'region', regionId: region.id });
  };
  const W = plan.sheetW * scale;
  return (
    <div className="psv-side" style={{ width: W, height: plan.sheetH * scale }} aria-label={back ? 'Back of the printed sheet' : 'Front of the printed sheet'}>
      {side.slots.map((s, i) => {
        const style = {
          left: s.x * scale,
          top: s.y * scale,
          width: s.w * scale,
          height: s.h * scale,
        };
        if (s.kind === 'glue-tab') return <div key={i} className="psv-slot glue" style={style} />;
        if (s.kind === 'spine') return <div key={i} className="psv-slot spine" style={style} />;
        if (s.page === null) return <div key={i} className="psv-slot empty" style={style} />;
        const page = map.pages.find((p) => p.number === s.page);
        const on = current.includes(s.page);
        return (
          <button
            key={i}
            className={`psv-slot page ${on ? 'current' : ''}`}
            style={{
              ...style,
              transform: s.rotation === 180 ? 'rotate(180deg)' : undefined,
            }}
            title={`Page ${s.page}${s.rotation === 180 ? ' (printed upside down: it turns the right way up when folded)' : ''}${s.nudgeMm ? `, moved ${Math.abs(s.nudgeMm)} mm` : ''}`}
            onClick={() => page && edit(page)}
          >
            <div className="psv-nudge" style={s.nudgeMm ? { transform: `translateX(${(s.rotation === 180 ? -1 : 1) * s.nudgeMm * scale}px)` } : undefined}>
              {page ? <FaceView project={project} photos={photos} map={map} face={{ kind: 'page', n: s.page }} widthPx={s.w * scale} /> : <div className="page-crop blank" style={{ width: s.w * scale, height: s.h * scale }} />}
            </div>
            <span
              className="psv-num"
              style={{
                fontSize: Math.max(11, Math.min(s.w, s.h) * scale * 0.16),
              }}
            >
              {s.page}
            </span>
          </button>
        );
      })}
      <div className="psv-marks" dangerouslySetInnerHTML={{ __html: marksSvg(plan, side, lines, W) }} />
    </div>
  );
}

/** A lab prints each page or spread as it is: show it with its bleed and trim line. */
function LabSheet({ project, photos, sheetIndex, width, height }: { project: Project; photos: Record<string, Photo>; sheetIndex: number; width: number; height: number }) {
  const sheet = project.sheets[sheetIndex];
  if (!sheet) return null;
  const f = project.format;
  const { w, h } = sheetSizeMm(f, sheet);
  const scale = Math.max(0.2, Math.min((width - 48) / (w + 2 * f.bleedMm), (height - 140) / (h + 2 * f.bleedMm)));
  return (
    <div className="print-sheet-view">
      <div className="row psv-head">
        <strong>What the lab receives</strong>
        <span className="muted small">
          {sheet.kind === 'cover' ? 'The cover as one wrap (back, spine, front)' : f.binding === 'spreads' ? 'Each spread as one page' : 'Each page'}, {Math.round((w + 2 * f.bleedMm) * 10) / 10} × {Math.round((h + 2 * f.bleedMm) * 10) / 10} mm with{' '}
          {f.bleedMm} mm bleed.
        </span>
      </div>
      <div className="psv-sides">
        <figure>
          <div className="psv-lab">
            <SheetView sheet={sheet} format={f} scale={scale} photos={photos} interactive={false} showGuides quality="proxy" />
          </div>
          <figcaption>The lab trims along the red line; keep faces and text inside the dashed blue line.</figcaption>
        </figure>
      </div>
    </div>
  );
}
