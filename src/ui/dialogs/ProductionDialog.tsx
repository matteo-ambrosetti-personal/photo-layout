import { useMemo, useState } from 'react';
import { BookOpenCheck, ChevronLeft, ChevronRight, ExternalLink, Layers, Printer, Ruler, ScrollText, Sparkles } from 'lucide-react';
import { Dialog, NumberField, Seg } from '../components/common';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { FAMILY_LABEL, TECHNIQUES, technique, type Family } from '../../model/techniques';
import { PAPERS, SHEET_SIZES, bindingMarginMm, creepPerSheetMm, isDiy, needsScoring, recommendedSheetsPerFold, spineWidthMm, withTechnique } from '../../model/production';
import { bookPages, spreadsForPages } from '../../model/bookPages';
import { impose } from '../../export/imposition';
import { innerLines, sideSvg } from '../../guide/sheetSvg';
import { paperFilter, paperOverlays } from '../editor/paperLook';
import { makePageSheet } from '../../model/ops';
import type { PaperSpec, Production, Project } from '../../model/types';
import { navigate } from '../App';
import { CmykPanel } from './CmykPanel';

type Tab = 'technique' | 'paper' | 'printing' | 'arrangement' | 'colour';

export function ProductionDialog({ onClose }: { onClose(): void }) {
  const project = useProjectStore((s) => s.project)!;
  const notify = useUI((s) => s.notify);
  const [draft, setDraft] = useState<Production>(project.production);
  const [tab, setTab] = useState<Tab>(isDiy(project.production) ? 'arrangement' : 'technique');
  const [sheetNo, setSheetNo] = useState(0);
  const set = (patch: Partial<Production>) => setDraft((d) => ({ ...d, ...patch }));
  const t = technique(draft.techniqueId);

  const preview: Project = useMemo(() => ({ ...project, production: draft }), [project, draft]);
  const map = useMemo(() => bookPages(preview), [preview]);
  const pageCount = map.pages.length;
  const plan = useMemo(
    () => (isDiy(draft) ? impose({ pageCount, trimW: project.format.widthMm, trimH: project.format.heightMm, bleed: project.format.bleedMm, prod: draft }) : null),
    [draft, pageCount, project.format],
  );
  const spine = spineWidthMm(draft, plan?.pages ?? pageCount, plan?.sections.length || 1);

  const apply = (andClose = true) => {
    useProjectStore.getState().update((d) => {
      d.production = draft;
      if (draft.autoSpine && isDiy(draft)) d.format.spineMm = spine;
    });
    notify(isDiy(draft) ? `${t.name}: margins and layouts updated.` : 'Lab workflow selected.', 'success');
    if (andClose) onClose();
  };

  const fixedPages = t.fixedPages;
  const matchPages = () => {
    if (!fixedPages) return;
    useProjectStore.getState().update((d) => {
      d.production = draft;
      const want = d.format.binding === 'spreads' ? spreadsForPages(fixedPages, draft.numbering) : fixedPages;
      const pageSheets = d.sheets.filter((s) => s.kind === 'page');
      while (pageSheets.length < want) {
        const s = makePageSheet(d.format);
        d.sheets.push(s);
        pageSheets.push(s);
      }
      // remove trailing empty sheets only
      for (let i = d.sheets.length - 1; i >= 0 && d.sheets.filter((s) => s.kind === 'page').length > want; i--) {
        const s = d.sheets[i];
        if (s.kind === 'page' && s.regions.every((r) => r.frames.every((f) => !f.placement) && !r.texts.length)) d.sheets.splice(i, 1);
      }
    });
    notify(`Album set to ${fixedPages} pages (empty pages only were removed).`, 'success');
  };

  const families = Object.keys(FAMILY_LABEL) as Family[];
  const sheet = plan?.sheets[Math.min(sheetNo, (plan?.sheets.length ?? 1) - 1)];

  return (
    <Dialog
      title="Print & bind"
      icon={<BookOpenCheck size={18} />}
      onClose={onClose}
      wide
      footer={
        <>
          {isDiy(draft) && (
            <button className="btn" onClick={() => navigate(`/p/${project.id}/guide/${draft.techniqueId}`)}>
              <Sparkles size={14} /> Step-by-step guide
            </button>
          )}
          <div className="spacer" />
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => apply()}>
            Apply
          </button>
        </>
      }
    >
      <div className="tabs" role="tablist">
        {(
          [
            ['technique', 'Technique'],
            ['paper', 'Paper'],
            ['printing', 'Printing'],
            ['arrangement', 'Arrangement'],
            ['colour', 'Colour'],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'technique' && (
        <div className="col" style={{ gap: 14 }}>
          {families.map((fam) => (
            <div key={fam} className="col" style={{ gap: 6 }}>
              <span className="section-title">{FAMILY_LABEL[fam]}</span>
              <div className="technique-grid">
                {TECHNIQUES.filter((x) => x.family === fam).map((x) => (
                  <button key={x.id} className={`technique-card ${draft.techniqueId === x.id ? 'active' : ''}`} onClick={() => setDraft((d) => withTechnique(d, x.id))} aria-pressed={draft.techniqueId === x.id}>
                    <strong>{x.name}</strong>
                    <span className="small muted">{x.summary}</span>
                    <span className="tags">
                      {x.sides === 'one' && <span className="badge ok">one-sided paper OK</span>}
                      {x.sides === 'both' && <span className="badge">double-sided</span>}
                      {x.liesFlat && <span className="badge">lies flat</span>}
                      <span className="badge">{'●'.repeat(x.difficulty)}{'○'.repeat(3 - x.difficulty)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="card col">
            <strong>{t.name}</strong>
            <span className="small">{t.description}</span>
            {t.variants && (
              <label className="row small">
                Variant
                <select className="select" value={draft.variant ?? ''} onChange={(e) => set({ variant: e.target.value })}>
                  {t.variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
                <span className="faint">{t.variants.find((v) => v.id === draft.variant)?.note}</span>
              </label>
            )}
            {t.tools.length > 0 && <span className="small muted">Tools: {t.tools.join(', ')}</span>}
            {t.materials.length > 0 && <span className="small muted">Materials: {t.materials.join(', ')}</span>}
            <span className="small muted">Paper: {t.paperAdvice}</span>
            {t.sources.length > 0 && (
              <span className="row wrap small">
                {t.sources.map((s) => (
                  <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="muted">
                    {s.label} <ExternalLink size={11} />
                  </a>
                ))}
              </span>
            )}
          </div>
        </div>
      )}

      {tab === 'paper' && <PaperTab draft={draft} set={set} />}

      {tab === 'printing' && (
        <div className="col" style={{ gap: 14 }}>
          <div className="row wrap">
            <span className="small muted">Who prints?</span>
            <button className="btn sm" onClick={() => set({ printerMarginMm: 3, duplex: 'printer', marks: { crop: true, fold: true, labels: true } })}>
              <Printer size={13} /> Copy shop
            </button>
            <button className="btn sm" onClick={() => set({ printerMarginMm: 5, duplex: 'manual', marks: { crop: true, fold: true, labels: true } })}>
              <Printer size={13} /> My printer
            </button>
            <span className="faint small">Online printers usually want the "Pages PDF" export instead of printed sheets.</span>
          </div>
          <div className="grid2">
            <div className="field" role="group" aria-label="Sides">
              Printed sides
              <Seg
                value={draft.sides}
                onChange={(sides) => set({ sides })}
                options={[
                  { value: 'single', label: 'One side' },
                  { value: 'double', label: 'Both sides', title: draft.paper.sides === 'one' ? 'This paper is printable on one side only' : undefined },
                ]}
              />
              {draft.paper.sides === 'one' && <span className="small" style={{ color: 'var(--warn)' }}>{draft.paper.name} prints on one side only.</span>}
            </div>
            {t.sides === 'both' && (draft.sides === 'single' || draft.paper.sides === 'one') && (
              <div className="field" role="group" aria-label="One-sided strategy">
                With one-sided paper
                <Seg
                  value={draft.singleSided}
                  onChange={(singleSided) => set({ singleSided })}
                  options={[
                    { value: 'mount', label: 'Glue leaves back to back' },
                    { value: 'blank-backs', label: 'Leave backs blank' },
                  ]}
                />
              </div>
            )}
            <label className="field">
              Sheet size
              <select
                className="select"
                value={draft.sheet.presetId ?? 'custom'}
                onChange={(e) => {
                  const p = SHEET_SIZES.find((x) => x.presetId === e.target.value);
                  if (p) set({ sheet: { presetId: p.presetId, widthMm: p.widthMm, heightMm: p.heightMm } });
                  else set({ sheet: { ...draft.sheet, presetId: null } });
                }}
              >
                {SHEET_SIZES.map((s) => (
                  <option key={s.presetId} value={s.presetId}>
                    {s.name}
                  </option>
                ))}
                <option value="custom">Custom</option>
              </select>
            </label>
            {draft.sheet.presetId === null && (
              <div className="row">
                <NumberField label="Width" value={draft.sheet.widthMm} min={50} max={2000} suffix="mm" onChange={(v) => set({ sheet: { ...draft.sheet, widthMm: v } })} />
                <NumberField label="Height" value={draft.sheet.heightMm} min={50} max={2000} suffix="mm" onChange={(v) => set({ sheet: { ...draft.sheet, heightMm: v } })} />
              </div>
            )}
            <NumberField label="Unprintable edge of the printer" value={draft.printerMarginMm} min={0} max={25} step={0.5} suffix="mm" onChange={(v) => set({ printerMarginMm: v })} />
            <div className="field" role="group" aria-label="Double-sided printing">
              Double-sided printing
              <Seg
                value={draft.duplex}
                onChange={(duplex) => set({ duplex })}
                options={[
                  { value: 'printer', label: 'Printer does it' },
                  { value: 'manual', label: 'By hand (fronts, then backs)' },
                ]}
              />
            </div>
            {draft.duplex === 'manual' && (
              <div className="col" style={{ gap: 6 }}>
                <div className="row">
                  <NumberField label="Back offset X" value={draft.backOffsetMm.x} step={0.1} min={-20} max={20} suffix="mm" onChange={(x) => set({ backOffsetMm: { ...draft.backOffsetMm, x } })} />
                  <NumberField label="Back offset Y" value={draft.backOffsetMm.y} step={0.1} min={-20} max={20} suffix="mm" onChange={(y) => set({ backOffsetMm: { ...draft.backOffsetMm, y } })} />
                </div>
                <label className="row small">
                  <input type="checkbox" checked={draft.reverseBacks} onChange={(e) => set({ reverseBacks: e.target.checked })} /> Backs in reverse order
                </label>
                <span className="faint small">Print the duplex alignment test (Export) to measure the offset of your printer.</span>
              </div>
            )}
            <div className="col" style={{ gap: 4 }}>
              <NumberField label="Print scale" value={Math.round(draft.scale * 100)} min={10} max={200} step={1} suffix="%" onChange={(v) => set({ scale: v / 100 })} />
              {plan && !plan.fits && (
                <button className="btn sm" onClick={() => set({ scale: Math.floor(plan.fitScale * 100) / 100 })}>
                  Scale to fit ({Math.floor(plan.fitScale * 100)} %)
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'arrangement' && (
        <div className="grid2">
          <div className="field" role="group" aria-label="Page numbering">
            Page numbering
            <Seg
              value={draft.numbering}
              onChange={(numbering) => set({ numbering })}
              options={[
                { value: 'book', label: 'Book: page 1 on the right', title: 'Page 1 is a right-hand page; the left half of the first spread is the inside cover' },
                { value: 'spread-first', label: 'Spread 1 = pages 1-2' },
              ]}
            />
          </div>
          <div className="col" style={{ gap: 4 }}>
            <NumberField label={`Binding margin (default ${t.bindingMarginMm} mm)`} value={bindingMarginMm(draft)} min={0} max={40} step={0.5} suffix="mm" onChange={(v) => set({ bindingMarginMm: v })} />
            {draft.bindingMarginMm !== null && (
              <button className="btn sm ghost" onClick={() => set({ bindingMarginMm: null })}>
                Use technique default
              </button>
            )}
          </div>
          {t.id === 'signatures' && <NumberField label={`Sheets per section (about ${recommendedSheetsPerFold(draft.paper)} for this paper)`} value={draft.sheetsPerSignature} min={1} max={16} onChange={(v) => set({ sheetsPerSignature: v })} />}
          {t.structure === 'folio-sections' && (
            <div className="col" style={{ gap: 6 }}>
              <div className="field" role="group" aria-label="Creep">
                Creep compensation
                <Seg
                  value={draft.creep.mode}
                  onChange={(mode) => set({ creep: { ...draft.creep, mode } })}
                  options={[
                    { value: 'auto', label: 'From paper' },
                    { value: 'manual', label: 'Manual' },
                    { value: 'off', label: 'Off' },
                  ]}
                />
              </div>
              {draft.creep.mode === 'auto' && <NumberField label="Factor × caliper" value={draft.creep.factor} min={0.5} max={2} step={0.05} onChange={(factor) => set({ creep: { ...draft.creep, factor } })} />}
              {draft.creep.mode === 'manual' && <NumberField label="Shift per sheet" value={draft.creep.manualMm} min={0} max={2} step={0.01} suffix="mm" onChange={(manualMm) => set({ creep: { ...draft.creep, manualMm } })} />}
              <span className="faint small">{creepPerSheetMm(draft).toFixed(2)} mm per sheet towards the fold, innermost sheet the most.</span>
            </div>
          )}
          <div className="row">
            <NumberField label="Columns (0 = auto)" value={draft.nUpCols} min={0} max={8} onChange={(v) => set({ nUpCols: v })} />
            <NumberField label="Rows (0 = auto)" value={draft.nUpRows} min={0} max={8} onChange={(v) => set({ nUpRows: v })} />
          </div>
          <div className="col" style={{ gap: 6 }}>
            <label className="row small">
              <input type="checkbox" checked={draft.cutAndStack} onChange={(e) => set({ cutAndStack: e.target.checked })} /> Cut and stack (piles stay in order after cutting)
            </label>
            <label className="row small">
              <input type="checkbox" checked={draft.marks.crop} onChange={(e) => set({ marks: { ...draft.marks, crop: e.target.checked } })} /> Crop marks
            </label>
            <label className="row small">
              <input type="checkbox" checked={draft.marks.fold} onChange={(e) => set({ marks: { ...draft.marks, fold: e.target.checked } })} /> Fold marks
            </label>
            <label className="row small">
              <input type="checkbox" checked={draft.marks.labels} onChange={(e) => set({ marks: { ...draft.marks, labels: e.target.checked } })} /> Sheet labels
            </label>
          </div>
          {(t.holes === 'fold-stations' || t.holes === 'edge') && <NumberField label="Sewing stations / holes" value={draft.sewingStations} min={2} max={12} onChange={(v) => set({ sewingStations: v })} />}
          {t.id === 'accordion' && <NumberField label="Glue tab" value={draft.accordionTabMm} min={5} max={30} suffix="mm" onChange={(v) => set({ accordionTabMm: v })} />}
          <label className="row small">
            <input type="checkbox" checked={draft.autoSpine} onChange={(e) => set({ autoSpine: e.target.checked })} /> Set the cover spine to {spine} mm automatically
          </label>
          {plan?.maxPage && (
            <div className="card col" style={{ gap: 6 }}>
              <span className="small">
                <Ruler size={13} /> Largest page for {draft.sheet.presetId ?? 'this sheet'}: <strong>{plan.maxPage.w} × {plan.maxPage.h} mm</strong> (current {Math.round(project.format.widthMm)} × {Math.round(project.format.heightMm)} mm)
              </span>
              <button
                className="btn sm"
                onClick={() => {
                  if (!confirm(`Change the page size to ${plan.maxPage!.w} × ${plan.maxPage!.h} mm? Layouts reflow; crops keep their centre.`)) return;
                  useProjectStore.getState().update((d) => {
                    d.production = draft;
                    d.format.widthMm = plan.maxPage!.w;
                    d.format.heightMm = plan.maxPage!.h;
                    d.format.presetId = null;
                  });
                }}
              >
                Use this page size
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'colour' && <CmykPanel draft={draft} set={set} />}

      {/* ---- summary and preview ---- */}
      {plan ? (
        <div className="col" style={{ gap: 8 }}>
          <div className="row wrap small" style={{ gap: 6 }}>
            <span className="badge">
              <Layers size={11} /> {plan.pages} pages{plan.blanksAdded ? ` (${plan.blanksAdded} blank added)` : ''}
            </span>
            <span className="badge">
              <ScrollText size={11} /> {plan.sheets.length} × {draft.sheet.presetId ?? `${draft.sheet.widthMm}×${draft.sheet.heightMm}`} {plan.doubleSided ? 'both sides' : 'one side'}
            </span>
            {plan.cols * plan.rows > 1 && <span className="badge">{plan.cols * plan.rows} per sheet</span>}
            {plan.flip && draft.duplex === 'printer' && <span className="badge">flip on {plan.flip} edge</span>}
            {plan.sections.length > 1 && <span className="badge">{plan.sections.length} sections</span>}
            <span className="badge">spine ≈ {spine} mm</span>
            {needsScoring(draft.paper) && t.structure !== 'leaves' && t.structure !== 'mounted-leaves' && <span className="badge warn">score before folding</span>}
          </div>
          {fixedPages && pageCount !== fixedPages && (
            <div className="row card small">
              <span className="grow">This technique makes exactly {fixedPages} pages; the album has {pageCount}.</span>
              <button className="btn sm" onClick={matchPages}>
                Make it {fixedPages} pages
              </button>
            </div>
          )}
          {plan.warnings.length > 0 && (
            <ul className="warn-list">
              {plan.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          {sheet && (
            <div className="col" style={{ gap: 6 }}>
              <div className="row small">
                <button className="btn icon sm ghost" aria-label="Previous sheet" disabled={sheetNo === 0} onClick={() => setSheetNo(sheetNo - 1)}>
                  <ChevronLeft size={14} />
                </button>
                <span>{sheet.label}</span>
                <button className="btn icon sm ghost" aria-label="Next sheet" disabled={sheetNo >= plan.sheets.length - 1} onClick={() => setSheetNo(sheetNo + 1)}>
                  <ChevronRight size={14} />
                </button>
                <span className="faint">Blue bar = spine side. Arrow = top of page.</span>
              </div>
              <div className="imposition-preview">
                <figure>
                  <div dangerouslySetInnerHTML={{ __html: sideSvg(plan, sheet.front, { width: previewWidth(plan), showPrintable: true, printerMarginMm: draft.printerMarginMm, showFoldLines: true, lines: innerLines(plan, sheet.index, false) }) }} />
                  <figcaption>Front</figcaption>
                </figure>
                {sheet.back && (
                  <figure>
                    <div dangerouslySetInnerHTML={{ __html: sideSvg(plan, sheet.back, { width: previewWidth(plan), showPrintable: true, printerMarginMm: draft.printerMarginMm, showFoldLines: true, lines: innerLines(plan, sheet.index, true) }) }} />
                    <figcaption>Back (after turning the sheet left to right)</figcaption>
                  </figure>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="muted small" style={{ margin: 0 }}>
          Lab workflow: export pages or spreads with bleed and let the lab print and bind. Choose a technique to design for printing and binding yourself.
        </p>
      )}
    </Dialog>
  );
}

/** Keep previews about 240 px tall whatever the sheet orientation. */
function previewWidth(plan: { sheetW: number; sheetH: number }): number {
  return Math.round(Math.min(380, (240 * plan.sheetW) / plan.sheetH));
}

function PaperTab({ draft, set }: { draft: Production; set(p: Partial<Production>): void }) {
  const p = draft.paper;
  const setPaper = (patch: Partial<PaperSpec>) => set({ paper: { ...p, ...patch, id: patch.id ?? (Object.keys(patch).some((k) => k !== 'id') ? 'custom' : p.id) } });
  return (
    <div className="grid2">
      <div className="col" style={{ gap: 10 }}>
        <label className="field">
          Paper
          <select
            aria-label="Paper stock"
            className="select"
            value={PAPERS.some((x) => x.id === p.id) ? p.id : 'custom'}
            onChange={(e) => {
              const found = PAPERS.find((x) => x.id === e.target.value);
              if (found) set({ paper: { ...found }, sides: found.sides === 'one' ? 'single' : draft.sides });
            }}
          >
            {PAPERS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} {x.sides === 'one' ? '(one side)' : ''}
              </option>
            ))}
            <option value="custom">Custom: {p.name}</option>
          </select>
        </label>
        <span className="small muted">{p.notes}</span>
        <div className="row wrap">
          <NumberField label="Weight" value={p.gsm} min={20} max={600} suffix="gsm" onChange={(gsm) => setPaper({ gsm, name: `Custom ${gsm} gsm` })} />
          <NumberField label="Thickness (caliper)" value={p.caliperMm} min={0.03} max={1.5} step={0.01} suffix="mm" onChange={(caliperMm) => setPaper({ caliperMm })} />
        </div>
        <div className="row wrap">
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
        <span className="faint small">Thickness drives creep, spine width and how many sheets fold together. Measure with calipers (10 sheets ÷ 10) for best results.</span>
        <label className="field">
          Cover paper
          <select className="select" value={draft.coverPaper.id} onChange={(e) => set({ coverPaper: { ...PAPERS.find((x) => x.id === e.target.value)! } })}>
            {PAPERS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="col" style={{ gap: 6 }}>
        <span className="small muted">Preview (approximate)</span>
        <div style={{ position: 'relative', height: 200, borderRadius: 6, overflow: 'hidden', filter: paperFilter(p), background: '#fff' }}>
          <div style={{ position: 'absolute', inset: 16, background: 'linear-gradient(135deg, #1d3557 0%, #457b9d 35%, #e9c46a 60%, #e76f51 80%, #111 100%)' }} />
          <div style={{ position: 'absolute', left: 16, bottom: 4, fontFamily: 'Cormorant Garamond', color: '#222' }}>Sample photo and text</div>
          {paperOverlays(p).map((st, i) => (
            <div key={i} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...st }} />
          ))}
        </div>
        <span className="faint small">Turn on "Paper" in the editor toolbar to preview every page on this paper.</span>
      </div>
    </div>
  );
}
