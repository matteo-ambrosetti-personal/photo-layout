import { useState } from 'react';
import { ChevronLeft, ChevronRight, Ruler } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { technique } from '../../model/techniques';
import { estimatePageShift, halvesApart, pageShifts, rightHalfPages, shiftFromRulers } from '../../model/foldShift';
import { SHIFT_TEST_INSET } from '../../export/printExports';

/** One page's shift: nudge buttons either side of the exact value. */
function ShiftRow({ page, value, onSet, label = `Page ${page}` }: { page: number; value: number; onSet(v: number): void; label?: string }) {
  const nudge = (d: number) => onSet(Math.round((value + d) * 100) / 100);
  return (
    <div className="shift-row">
      <span className="small">{label}</span>
      <button className="btn icon sm ghost" aria-label={`Move page ${page} left`} onClick={() => nudge(-0.1)}>
        <ChevronLeft size={13} />
      </button>
      <input
        className="input num"
        type="number"
        step={0.1}
        min={-10}
        max={10}
        value={value}
        aria-label={`Page ${page} shift in mm`}
        onChange={(e) => e.target.value !== '' && Number.isFinite(Number(e.target.value)) && onSet(Number(e.target.value))}
      />
      <button className="btn icon sm ghost" aria-label={`Move page ${page} right`} onClick={() => nudge(0.1)}>
        <ChevronRight size={13} />
      </button>
      <span className="faint small">mm</span>
    </div>
  );
}

/** Sets one page's shift, keeping the others. */
function setPageShift(page: number, v: number) {
  const prod = useProjectStore.getState().project!.production;
  saveShifts({ ...(prod.pageShiftMm ?? {}), [page]: Math.max(-10, Math.min(10, v)) });
}

/** Layout's inspector: the shift of the pages being edited, for one-sheet zines. */
export function PageShiftField({ pages }: { pages: number[] }) {
  const shifts = useProjectStore((s) => s.project!.production.pageShiftMm);
  return (
    <div className="page-shift-field" role="group" aria-label="Page shift">
      {pages.map((page) => (
        <ShiftRow key={page} page={page} label={pages.length > 1 ? `Page ${page}` : 'Shift'} value={shifts?.[page] ?? 0} onSet={(v) => setPageShift(page, v)} />
      ))}
      <span className="faint small">Moves the page sideways on the sheet, so its picture sits in the middle once folded. Positive is to the right.</span>
    </div>
  );
}

const fmt = (v: number) => (v === 0 ? '0' : `${v > 0 ? '+' : ''}${v.toFixed(2).replace(/0$/, '')}`);

/** Saves the shifts, leaving out pages at 0. */
function saveShifts(next: Record<number, number>) {
  const clean = Object.fromEntries(
    Object.entries(next)
      .filter(([, v]) => Math.abs(v) >= 0.005)
      .map(([k, v]) => [k, Math.round(v * 100) / 100]),
  );
  useProjectStore.getState().update((d) => void (d.production.pageShiftMm = Object.keys(clean).length ? clean : undefined));
}

/**
 * One-sheet zines: move each page sideways so its picture sits in the middle once folded.
 * Start from the estimate for the paper, or measure with the test sheet.
 */
export function PageShiftPanel() {
  const prod = useProjectStore((s) => s.project!.production);
  const openExport = useUI((s) => s.openExport);
  const t = technique(prod.techniqueId);
  const pages = t.fixedPages ?? 8;
  const shifts = pageShifts(prod, pages);
  const estimate = estimatePageShift(prod.techniqueId, prod.paper.caliperMm);
  const right = rightHalfPages(prod.techniqueId);
  const left = Array.from({ length: pages }, (_, i) => i + 1).filter((p) => !right.includes(p));
  const [apart, setApart] = useState(0.5);
  const [ruler, setRuler] = useState<Record<number, { l: number; r: number }>>({});
  const set = setPageShift;
  const measured = Object.entries(ruler).filter(([, m]) => m.l !== m.r);

  return (
    <div className="page-shift">
      <p className="small muted">
        Folded, a page can show more white on one side than the other: the folds take a little paper, and folding by hand is never exact. Move a page sideways to put its picture back in the middle. A positive number moves it right as the page is
        read.
      </p>
      <div className="shift-grid" role="group" aria-label="Page shift">
        {shifts.map((v, i) => (
          <ShiftRow key={i} page={i + 1} value={v} onSet={(x) => set(i + 1, x)} />
        ))}
      </div>
      <div className="row wrap">
        {estimate ? (
          <button className="btn sm" onClick={() => saveShifts(estimate)} title={`From how the zine folds and the paper's thickness (${prod.paper.caliperMm} mm)`}>
            Estimate from the paper ({prod.paper.caliperMm} mm thick)
          </button>
        ) : (
          <span className="faint small">No estimate for this zine yet: measure with the test sheet.</span>
        )}
        <button className="btn sm ghost" disabled={shifts.every((v) => v === 0)} onClick={() => saveShifts({})}>
          Reset
        </button>
      </div>
      {right.length > 0 && (
        <div className="row wrap shift-apart">
          <span className="small">
            Move pages {right.join(', ')} right and {left.join(', ')} left on the printed sheet by
          </span>
          <input className="input num" type="number" step={0.1} min={-5} max={5} value={apart} onChange={(e) => setApart(Number(e.target.value))} aria-label="Halves apart in mm" />
          <span className="faint small">mm</span>
          <button className="btn sm" onClick={() => saveShifts(halvesApart(prod.techniqueId, apart))}>
            Apply
          </button>
        </div>
      )}
      <details className="shift-measure">
        <summary>
          <Ruler size={13} /> Measure with a test sheet
        </summary>
        <ol className="small">
          <li>Print the page shift test sheet at actual size (100 %) on the paper you will use.</li>
          <li>Fold (and cut) it exactly like the zine.</li>
          <li>
            On each page, read how many millimetres of ruler are left between the frame and the edge, on the left and on the right ({SHIFT_TEST_INSET} is the whole ruler). Shifts already set are printed in the test, so a second test measures what is
            left.
          </li>
        </ol>
        <button className="btn sm" onClick={() => openExport('shift-test')}>
          Export the test sheet
        </button>
        <div className="shift-measure-grid" role="group" aria-label="Ruler left on each page">
          <span className="faint small">Page</span>
          <span className="faint small">Left</span>
          <span className="faint small">Right</span>
          <span className="faint small">Moves</span>
          {shifts.map((_, i) => {
            const page = i + 1;
            const m = ruler[page] ?? { l: SHIFT_TEST_INSET, r: SHIFT_TEST_INSET };
            const put = (patch: Partial<{ l: number; r: number }>) => setRuler((x) => ({ ...x, [page]: { ...m, ...patch } }));
            return [
              <span key={`p${page}`} className="small">
                {page}
              </span>,
              <input key={`l${page}`} className="input num" type="number" step={0.5} min={0} max={20} value={m.l} onChange={(e) => put({ l: Number(e.target.value) })} aria-label={`Page ${page}, ruler left on the left`} />,
              <input key={`r${page}`} className="input num" type="number" step={0.5} min={0} max={20} value={m.r} onChange={(e) => put({ r: Number(e.target.value) })} aria-label={`Page ${page}, ruler left on the right`} />,
              <span key={`m${page}`} className="small muted">
                {fmt(shiftFromRulers(m.l, m.r))} mm
              </span>,
            ];
          })}
        </div>
        <button
          className="btn sm primary"
          disabled={!measured.length}
          onClick={() => {
            const next = Object.fromEntries(shifts.map((x, i) => [i + 1, x]));
            for (const [k, m] of measured) next[Number(k)] = (next[Number(k)] ?? 0) + shiftFromRulers(m.l, m.r);
            saveShifts(next);
            setRuler({});
          }}
        >
          Add the measured shifts
        </button>
      </details>
    </div>
  );
}
