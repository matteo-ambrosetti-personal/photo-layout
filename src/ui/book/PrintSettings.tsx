import type { ReactNode } from 'react';
import { NumberField, Seg } from '../components/common';
import { useProjectStore } from '../../store/projectStore';
import { technique } from '../../model/techniques';
import { PAPERS, bindingMarginMm, creepPerSheetMm, isDiy, recommendedSheetsPerFold, spineWidthMm } from '../../model/production';
import { bookPages } from '../../model/bookPages';
import { impose } from '../../export/imposition';
import type { PaperSpec, Production, Project } from '../../model/types';
import { CmykPanel } from '../dialogs/CmykPanel';
import { PageShiftPanel } from './PageShift';

/** The part of the drawing a setting changes, lit up while the setting is pointed at or edited. */
export type Part = 'margin' | 'gap' | 'bleed' | 'safe' | 'binding' | 'printer' | 'marks' | 'scale' | 'shift' | null;

/** Keeps the cover spine in step with the pages and paper when "set automatically" is on. */
function syncSpine(d: Project) {
  if (!d.production.autoSpine || !isDiy(d.production)) return;
  const pages = bookPages(d).pages.length;
  const plan = impose({ pageCount: pages, trimW: d.format.widthMm, trimH: d.format.heightMm, bleed: d.format.bleedMm, prod: d.production });
  d.format.spineMm = spineWidthMm(d.production, plan.pages, plan.sections.length || 1);
}

/** Applies a print setting at once (one step to undo). */
export function setProduction(patch: Partial<Production>) {
  useProjectStore.getState().update((d) => {
    Object.assign(d.production, patch);
    syncSpine(d);
  });
}

/** A field that lights up its part of the drawing while pointed at or edited. */
export function Lit({ part, on, children, className = '' }: { part: Part; on(p: Part): void; children: ReactNode; className?: string }) {
  return (
    <div className={`lit ${className}`} onMouseEnter={() => on(part)} onMouseLeave={() => on(null)} onFocus={() => on(part)} onBlur={() => on(null)}>
      {children}
    </div>
  );
}

function Group({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <fieldset className="ps-group">
      <legend>{title}</legend>
      {note && <p className="faint small ps-note">{note}</p>}
      {children}
    </fieldset>
  );
}

/**
 * Step 2, section "Printing": every print setting, applied as it is changed. What does not
 * apply to the design says so in a line, so the page keeps its shape.
 */
export function PrintSettings({ onHighlight, fits, fitScale }: { onHighlight(p: Part): void; fits: boolean; fitScale: number }) {
  const prod = useProjectStore((s) => s.project!.production);
  const set = setProduction;
  const t = technique(prod.techniqueId);
  const diy = isDiy(prod);
  const zine = t.structure === 'zine-grid';
  const doubleSided = prod.sides === 'double' && prod.paper.sides === 'both';

  if (!diy)
    return (
      <div className="ps-grid">
        <Group title="Printer">
          <p className="small muted">The lab prints and binds the book on its own paper: export the Spreads PDF or JPEGs in Print &amp; make and upload them.</p>
        </Group>
        <Group title="Colour">
          <CmykPanel draft={prod} set={set} />
        </Group>
      </div>
    );

  return (
    <div className="ps-grid">
      <Group title="Printer">
        <div className="field" role="group" aria-label="Printed sides">
          Printed sides
          <Seg
            value={prod.sides}
            onChange={(sides) => set({ sides })}
            options={[
              { value: 'single', label: 'One side' },
              { value: 'double', label: 'Both sides', title: prod.paper.sides === 'one' ? 'This paper is printable on one side only' : undefined },
            ]}
          />
          {prod.paper.sides === 'one' && <span className="small warn-text">{prod.paper.name} prints on one side only.</span>}
        </div>
        {t.sides === 'both' && (prod.sides === 'single' || prod.paper.sides === 'one') && (
          <div className="field" role="group" aria-label="One-sided strategy">
            With one-sided paper
            <Seg
              value={prod.singleSided}
              onChange={(singleSided) => set({ singleSided })}
              options={[
                { value: 'mount', label: 'Glue leaves back to back' },
                { value: 'blank-backs', label: 'Leave backs blank' },
              ]}
            />
          </div>
        )}
        <Lit part="printer" on={onHighlight}>
          <NumberField label="Unprintable edge of the printer" value={prod.printerMarginMm} min={0} max={25} step={0.5} suffix="mm" onChange={(v) => set({ printerMarginMm: v })} />
        </Lit>
        {doubleSided ? (
          <div className="field" role="group" aria-label="Double-sided printing">
            Double-sided printing
            <Seg
              value={prod.duplex}
              onChange={(duplex) => set({ duplex })}
              options={[
                { value: 'printer', label: 'Printer does it' },
                { value: 'manual', label: 'By hand (fronts, then backs)' },
              ]}
            />
            {prod.duplex === 'manual' && (
              <>
                <div className="row">
                  <NumberField label="Back offset X" value={prod.backOffsetMm.x} step={0.1} min={-20} max={20} suffix="mm" onChange={(x) => set({ backOffsetMm: { ...prod.backOffsetMm, x } })} />
                  <NumberField label="Back offset Y" value={prod.backOffsetMm.y} step={0.1} min={-20} max={20} suffix="mm" onChange={(y) => set({ backOffsetMm: { ...prod.backOffsetMm, y } })} />
                </div>
                <label className="row small">
                  <input type="checkbox" checked={prod.reverseBacks} onChange={(e) => set({ reverseBacks: e.target.checked })} /> Backs in reverse order
                </label>
                <span className="faint small">Measure the offset with the duplex test sheet (Print &amp; make).</span>
              </>
            )}
          </div>
        ) : (
          <p className="faint small">Printed on one side: nothing to line up front and back.</p>
        )}
        <Lit part="scale" on={onHighlight}>
          <NumberField label="Print scale" value={Math.round(prod.scale * 100)} min={10} max={200} step={1} suffix="%" onChange={(v) => set({ scale: v / 100 })} />
          <span className="faint small">Keep 100 % and print at actual size: a sheet shrunk to fit the paper folds off-centre.</span>
          {!fits && (
            <button className="btn sm" onClick={() => set({ scale: Math.floor(fitScale * 100) / 100 })}>
              Scale to fit ({Math.floor(fitScale * 100)} %)
            </button>
          )}
        </Lit>
      </Group>

      <Group title="Marks">
        <Lit part="marks" on={onHighlight} className="col ps-checks">
          <label className="row small">
            <input type="checkbox" checked={prod.marks.crop} onChange={(e) => set({ marks: { ...prod.marks, crop: e.target.checked } })} /> Crop marks
          </label>
          <label className="row small">
            <input type="checkbox" checked={prod.marks.fold} onChange={(e) => set({ marks: { ...prod.marks, fold: e.target.checked } })} /> Fold marks
          </label>
          <label className="row small">
            <input type="checkbox" checked={prod.marks.labels} onChange={(e) => set({ marks: { ...prod.marks, labels: e.target.checked } })} /> Sheet labels
          </label>
        </Lit>
      </Group>

      <Group title="Binding">
        {t.variants && t.variants.length > 1 && (
          <label className="field">
            Style
            <select className="select" aria-label="Binding style" value={prod.variant ?? t.variants[0].id} onChange={(e) => set({ variant: e.target.value })}>
              {t.variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
            <span className="faint small">{t.variants.find((v) => v.id === (prod.variant ?? t.variants![0].id))?.note}</span>
          </label>
        )}
        {zine ? (
          <p className="faint small">A zine has no binding margin: the folds are the binding.</p>
        ) : (
          <Lit part="binding" on={onHighlight}>
            <NumberField label={`Binding margin (${t.name.toLowerCase()} uses ${t.bindingMarginMm} mm)`} value={bindingMarginMm(prod)} min={0} max={40} step={0.5} suffix="mm" onChange={(v) => set({ bindingMarginMm: v })} />
            {prod.bindingMarginMm !== null && (
              <button className="btn sm ghost" onClick={() => set({ bindingMarginMm: null })}>
                Use the usual margin
              </button>
            )}
          </Lit>
        )}
        {!zine && (
          <div className="field" role="group" aria-label="Page numbering">
            Page numbering
            <Seg
              value={prod.numbering}
              onChange={(numbering) => set({ numbering })}
              options={[
                { value: 'book', label: 'Page 1 on the right', title: 'Page 1 is a right-hand page; the left half of the first spread is the inside cover' },
                { value: 'spread-first', label: 'Spread 1 = pages 1-2' },
              ]}
            />
          </div>
        )}
        {t.id === 'signatures' && <NumberField label={`Sheets per section (about ${recommendedSheetsPerFold(prod.paper)} for this paper)`} value={prod.sheetsPerSignature} min={1} max={16} onChange={(v) => set({ sheetsPerSignature: v })} />}
        {t.structure === 'folio-sections' && (
          <div className="field" role="group" aria-label="Creep">
            Creep compensation
            <Seg
              value={prod.creep.mode}
              onChange={(mode) => set({ creep: { ...prod.creep, mode } })}
              options={[
                { value: 'auto', label: 'From paper' },
                { value: 'manual', label: 'Manual' },
                { value: 'off', label: 'Off' },
              ]}
            />
            {prod.creep.mode === 'auto' && <NumberField label="Factor × thickness" value={prod.creep.factor} min={0.5} max={2} step={0.05} onChange={(factor) => set({ creep: { ...prod.creep, factor } })} />}
            {prod.creep.mode === 'manual' && <NumberField label="Shift per sheet" value={prod.creep.manualMm} min={0} max={2} step={0.01} suffix="mm" onChange={(manualMm) => set({ creep: { ...prod.creep, manualMm } })} />}
            <span className="faint small">{creepPerSheetMm(prod).toFixed(2)} mm per sheet towards the fold, the innermost sheet the most.</span>
          </div>
        )}
        {(t.holes === 'fold-stations' || t.holes === 'edge') && <NumberField label="Sewing stations or holes" value={prod.sewingStations} min={2} max={12} onChange={(v) => set({ sewingStations: v })} />}
        {t.id === 'accordion' && <NumberField label="Glue tab" value={prod.accordionTabMm} min={5} max={30} suffix="mm" onChange={(v) => set({ accordionTabMm: v })} />}
        {!zine && (
          <label className="row small">
            <input type="checkbox" checked={prod.autoSpine} onChange={(e) => set({ autoSpine: e.target.checked })} /> Set the cover spine from the pages and paper
          </label>
        )}
      </Group>

      <Group title="On the sheet">
        <div className="row">
          <NumberField label="Columns (0 = auto)" value={prod.nUpCols} min={0} max={8} onChange={(v) => set({ nUpCols: v })} />
          <NumberField label="Rows (0 = auto)" value={prod.nUpRows} min={0} max={8} onChange={(v) => set({ nUpRows: v })} />
        </div>
        <label className="row small">
          <input type="checkbox" checked={prod.cutAndStack} onChange={(e) => set({ cutAndStack: e.target.checked })} /> Cut and stack (piles stay in order after cutting)
        </label>
      </Group>

      {zine && (
        <Group title="Page shift">
          <Lit part="shift" on={onHighlight}>
            <PageShiftPanel />
          </Lit>
        </Group>
      )}

      <Group title="Colour">
        <CmykPanel draft={prod} set={set} />
      </Group>
    </div>
  );
}

/** Paper weight, thickness, finish and the cover paper: for papers the simple choices do not cover. */
export function PaperDetails() {
  const prod = useProjectStore((s) => s.project!.production);
  const p = prod.paper;
  const setPaper = (patch: Partial<PaperSpec>) => setProduction({ paper: { ...p, ...patch, id: patch.id ?? (Object.keys(patch).some((k) => k !== 'id') ? 'custom' : p.id) } });
  return (
    <div className="paper-details">
      <label className="field">
        Paper
        <select
          aria-label="Paper stock"
          className="select"
          value={PAPERS.some((x) => x.id === p.id) ? p.id : 'custom'}
          onChange={(e) => {
            const found = PAPERS.find((x) => x.id === e.target.value);
            if (found) setProduction({ paper: { ...found }, sides: found.sides === 'one' ? 'single' : prod.sides });
          }}
        >
          {PAPERS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} {x.sides === 'one' ? '(one side)' : ''}
            </option>
          ))}
          <option value="custom">Your own: {p.name}</option>
        </select>
        <span className="faint small">{p.notes}</span>
      </label>
      <div className="row wrap">
        <NumberField label="Weight" value={p.gsm} min={20} max={600} suffix="gsm" onChange={(gsm) => setPaper({ gsm, name: `Paper ${gsm} gsm` })} />
        <NumberField label="Thickness" value={p.caliperMm} min={0.03} max={1.5} step={0.01} suffix="mm" onChange={(caliperMm) => setPaper({ caliperMm })} />
        <label className="field">
          Finish
          <select className="select" value={p.finish} onChange={(e) => setPaper({ finish: e.target.value as PaperSpec['finish'] })}>
            {['uncoated', 'matte', 'satin', 'lustre', 'gloss', 'textured'].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Texture
          <select className="select" value={p.texture} onChange={(e) => setPaper({ texture: e.target.value as PaperSpec['texture'] })}>
            {['none', 'smooth', 'felt', 'watercolour', 'laid', 'fibre', 'washi'].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Paper white
          <input type="color" value={p.tone} onChange={(e) => setPaper({ tone: e.target.value })} />
        </label>
        <div className="field" role="group" aria-label="Printable sides">
          Printable sides
          <Seg
            value={p.sides}
            onChange={(sides) => setPaper({ sides })}
            options={[
              { value: 'one', label: 'One' },
              { value: 'both', label: 'Both' },
            ]}
          />
        </div>
      </div>
      <span className="faint small">Thickness sets the creep, the spine and the zine page shift. Measure 10 sheets together and divide by 10.</span>
      <label className="field">
        Cover paper
        <select className="select" value={prod.coverPaper.id} onChange={(e) => setProduction({ coverPaper: { ...PAPERS.find((x) => x.id === e.target.value)! } })}>
          {PAPERS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
