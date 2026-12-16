import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Minus, Plus, Settings2 } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { technique } from '../../model/techniques';
import { isDiy, paperById } from '../../model/production';
import { bookPages } from '../../model/bookPages';
import { FORMAT_PRESETS } from '../../model/formats';
import {
  BOOK_KINDS,
  PRINTER_PAPERS,
  SIMPLE_PAPERS,
  applyBook,
  bookProblem,
  bookRules,
  describeFit,
  fitOnSheet,
  kindOf,
  pageOrientation,
  paperFor,
  paperPreset,
  paperProblem,
  sheetName,
  sheetOf,
  sizeLabel,
  sizesForSheet,
  type BookChoice,
  type PageOrientation,
  type SheetChoice,
} from '../../model/rules';
import { planFor } from '../../export/printExports';
import { innerLines, sideSvg } from '../../guide/sheetSvg';
import type { PaperSpec, Project, TechniqueId } from '../../model/types';
import { Seg } from '../components/common';
import { navigate } from '../App';
import { stepPath } from '../project/steps';
import { finishedSvg, onSheetSvg, paperSvg, scaleSvg } from './bookArt';

const A4 = sheetOf(PRINTER_PAPERS[0]);

const cm = (mm: number) => {
  const v = Math.round(mm) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};
const dimsCm = (w: number, h: number) => `${cm(w)} × ${cm(h)} cm`;

/** What one piece of a design is called, for "2 per sheet" texts. */
function pieceWord(id: TechniqueId, n: number): string {
  const t = technique(id);
  const one = t.structure === 'zine-grid' ? 'zine' : t.structure === 'folio-sections' || t.structure === 'fore-edge-fold' || t.structure === 'spread-sheets' ? 'folded sheet' : t.structure === 'accordion' || t.structure === 'flag' ? 'strip' : 'leaf';
  if (n === 1) return one;
  return one === 'leaf' ? 'leaves' : `${one}s`;
}

/**
 * Step 2, in the order a maker thinks: the design (how the book is made), the paper in the
 * printer, then the size of the design on that paper, its pages and how many copies share a
 * sheet. Every choice is applied at once and only sizes that print are offered.
 */
export function BookStep() {
  const project = useProjectStore((s) => s.project)!;
  const customs = useProjectStore((s) => s.customLayouts);
  const openDialog = useUI((s) => s.openDialog);
  const notify = useUI((s) => s.notify);
  const f = project.format;
  const prod = project.production;
  const diy = isDiy(prod);
  const tech = technique(prod.techniqueId);
  const kind = kindOf(prod.techniqueId);
  const size = { w: f.widthMm, h: f.heightMm };
  const pages = bookPages(project).pages.length;
  const copies = prod.copies ?? 1;
  const rules = bookRules(project);
  const problem = useMemo(() => bookProblem(project), [project]);
  const [orientation, setOrientation] = useState<PageOrientation>(pageOrientation(f.widthMm, f.heightMm));
  const [customW, setCustomW] = useState(Math.round(f.widthMm));
  const [customH, setCustomH] = useState(Math.round(f.heightMm));
  const [paperW, setPaperW] = useState(Math.round(Math.min(prod.sheet.widthMm, prod.sheet.heightMm)));
  const [paperH, setPaperH] = useState(Math.round(Math.max(prod.sheet.widthMm, prod.sheet.heightMm)));
  // The "other size" and "other paper" fields start from the current size and follow it when a card is chosen.
  useEffect(() => {
    setCustomW(Math.round(f.widthMm));
    setCustomH(Math.round(f.heightMm));
  }, [f.widthMm, f.heightMm]);
  useEffect(() => {
    setPaperW(Math.round(Math.min(prod.sheet.widthMm, prod.sheet.heightMm)));
    setPaperH(Math.round(Math.max(prod.sheet.widthMm, prod.sheet.heightMm)));
  }, [prod.sheet.widthMm, prod.sheet.heightMm]);
  const fit = useMemo(() => fitOnSheet(size, prod.techniqueId, prod.sheet, prod.paper, prod, pages, copies), [f.widthMm, f.heightMm, prod, pages, copies]);

  const apply = (choice: Partial<BookChoice>, note?: string): boolean => {
    const c: BookChoice = { w: f.widthMm, h: f.heightMm, techniqueId: prod.techniqueId, paper: prod.paper, sheet: prod.sheet, copies, pages, ...choice };
    let kept = 0;
    let got = pages;
    try {
      useProjectStore.getState().update((d) => {
        const r = applyBook(d as Project, c, customs);
        kept = r.kept;
        got = r.pages;
      });
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), 'error');
      return false;
    }
    if (kept) notify(`${kept} page${kept > 1 ? 's' : ''} with photos stay${kept > 1 ? '' : 's'} beyond the ${got} pages this book has: move or remove ${kept > 1 ? 'them' : 'it'} in Layout.`);
    else if (note) notify(note);
    return true;
  };

  /**
   * Applies a design, paper or paper kind, keeping the page size when it still prints and
   * otherwise moving to the first size offered for the new combination (and saying so).
   */
  const applyKeepingSize = (techniqueId: TechniqueId, sheet: SheetChoice, paper: PaperSpec) => {
    if (techniqueId === 'lab') {
      // A home-made size is rarely a lab size: move small pages to the smallest lab book of the same shape.
      if (Math.min(size.w, size.h) >= 180) return apply({ techniqueId, paper });
      const lab = FORMAT_PRESETS.filter((p) => pageOrientation(p.widthMm, p.heightMm) === orientation).sort((a, b) => a.widthMm * a.heightMm - b.widthMm * b.heightMm)[0];
      return apply({ techniqueId, paper, w: lab.widthMm, h: lab.heightMm }, `Pages are now ${dimsCm(lab.widthMm, lab.heightMm)}, the smallest ${orientation} lab book.`);
    }
    // Coming from a lab book, the page size was chosen for the lab: start from the size that fills the paper.
    const fromLab = !diy;
    if (!fromLab && fitOnSheet(size, techniqueId, sheet, paper, prod, pages, copies).ok) return apply({ techniqueId, sheet, paper });
    const o: PageOrientation = fromLab && orientation === 'square' ? 'portrait' : orientation;
    const cards = [...sizesForSheet(techniqueId, sheet, paper, o, prod, pages), ...(['portrait', 'landscape', 'square'] as PageOrientation[]).filter((x) => x !== o).flatMap((x) => sizesForSheet(techniqueId, sheet, paper, x, prod, pages))];
    const card = cards.find((c) => c.fit.ok);
    if (!card) {
      notify(`${technique(techniqueId).name} does not fit on ${sheetName(sheet)} paper. Choose larger paper.`, 'error');
      return false;
    }
    if (card.w !== size.w || card.h !== size.h) setOrientation(pageOrientation(card.w, card.h));
    return apply({ techniqueId, sheet, paper, w: card.w, h: card.h }, `Pages are now ${dimsCm(card.w, card.h)} to fit on ${sheetName(sheet)} paper (${card.note.charAt(0).toLowerCase() + card.note.slice(1)}).`);
  };

  /** For each way to make a book: its options, with the paper that suits each. */
  const kinds = useMemo(
    () =>
      BOOK_KINDS.map((k) => ({
        kind: k,
        options: k.techniques.map((t) => ({ id: t.id, label: t.label, paper: paperFor(technique(t.id), prod.paper) })),
      })),
    [prod.paper],
  );
  const chooseDesign = (id: TechniqueId) => {
    const paper = paperFor(technique(id), prod.paper);
    // A first home-made book from a lab album starts on A4, the paper most printers hold.
    applyKeepingSize(id, diy ? prod.sheet : A4, paper);
  };

  const cards = useMemo(() => (diy ? sizesForSheet(prod.techniqueId, prod.sheet, prod.paper, orientation, prod, pages) : []), [diy, prod, orientation, pages]);
  const customFit = useMemo(() => (diy ? fitOnSheet({ w: customW || 0, h: customH || 0 }, prod.techniqueId, prod.sheet, prod.paper, prod, pages, copies) : null), [diy, customW, customH, prod, pages, copies]);
  const customPaper = sheetOf({ presetId: null, widthMm: Math.max(50, Math.min(2000, paperW || 0)), heightMm: Math.max(50, Math.min(2000, paperH || 0)) });
  const currentPaper = paperPreset(prod.sheet);
  const minCopies = useMemo(() => (diy ? fitOnSheet(size, prod.techniqueId, prod.sheet, prod.paper, prod, pages, 1).production.copies : 1), [diy, f.widthMm, f.heightMm, prod, pages]);
  const pieces = fit.plan?.forms.length ?? 0;
  // The most copies this size allows: exact printing may need the sheet full, which trimming would not.
  const most = useMemo(() => (diy ? fitOnSheet(size, prod.techniqueId, prod.sheet, prod.paper, prod, pages, 64) : null), [diy, f.widthMm, f.heightMm, prod, pages]);
  const maxCopies = most?.ok ? most.production.copies : 1;
  const fillCopies = most?.ok && pieces ? Math.min(maxCopies, Math.ceil(most.perSheet / pieces)) : 1;
  const plan = useMemo(() => (diy && !problem ? planFor(project) : null), [project, diy, problem]);
  const [sheetNo, setSheetNo] = useState(0);
  const sheet = plan?.sheets[Math.min(sheetNo, plan.sheets.length - 1)];
  const simplePaper = SIMPLE_PAPERS.some((p) => p.id === prod.paper.id);
  const labSizes = FORMAT_PRESETS.filter((p) => pageOrientation(p.widthMm, p.heightMm) === orientation);
  const n = (k: number) => k + (diy ? 0 : -1);

  const orientationSeg = (
    <Seg
      value={orientation}
      onChange={setOrientation}
      label="Page orientation"
      options={[
        { value: 'portrait', label: 'Portrait' },
        { value: 'landscape', label: 'Landscape' },
        { value: 'square', label: 'Square' },
      ]}
    />
  );

  return (
    <div className="book-step">
      <div className="book-choices">
        {problem && (
          <div className="banner warn" role="alert">
            <AlertTriangle size={16} />
            <span>{problem} Choose a design, paper or size below: only sizes that print are offered.</span>
          </div>
        )}

        <section className="book-section" aria-labelledby="bs-design">
          <h3 id="bs-design">
            <span className="n">1</span> Design
          </h3>
          <p className="muted small">What do you want to make?</p>
          <div className="kind-grid">
            {kinds.map(({ kind: k, options }) => {
              const active = k.id === kind.id;
              const showId = active ? prod.techniqueId : options[0].id;
              return (
                <div key={k.id} className={`kind-card ${active ? 'active' : ''}`}>
                  <button className="kind-main" aria-pressed={active} onClick={() => !active && chooseDesign(options[0].id)}>
                    <span className="kind-art" dangerouslySetInnerHTML={{ __html: finishedSvg(showId, f.widthMm, f.heightMm, 150) }} />
                    <span className="kind-text">
                      <b>
                        {k.name} {active && <Check size={14} className="ok-icon" />}
                      </b>
                      <small className="muted">{k.blurb}</small>
                    </span>
                  </button>
                  {active && k.techniques.length > 1 && (
                    <div className="seg kind-options" role="radiogroup" aria-label={`${k.name} options`}>
                      {options.map((x) => (
                        <button key={x.id} role="radio" aria-checked={prod.techniqueId === x.id} className={prod.techniqueId === x.id ? 'active' : ''} title={technique(x.id).summary} onClick={() => prod.techniqueId !== x.id && chooseDesign(x.id)}>
                          {x.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {active && tech.variants && tech.variants.length > 1 && (
                    <label className="field">
                      Variant
                      <select className="select" value={prod.variant ?? tech.variants[0].id} onChange={(e) => useProjectStore.getState().update((d) => void (d.production.variant = e.target.value))}>
                        {tech.variants.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {diy ? (
          <section className="book-section" aria-labelledby="bs-paper">
            <h3 id="bs-paper">
              <span className="n">2</span> Paper
            </h3>
            <p className="muted small">The paper you load in the printer, or ask the copy shop for.</p>
            <div className="paper-size-row" role="radiogroup" aria-label="Paper size">
              {PRINTER_PAPERS.map((p) => {
                const active = currentPaper?.presetId === p.presetId;
                return (
                  <button key={p.presetId} role="radio" aria-checked={active} aria-label={`${p.presetId}, ${dimsCm(p.widthMm, p.heightMm)}`} className={`paper-size-card ${active ? 'active' : ''}`} onClick={() => !active && applyKeepingSize(prod.techniqueId, sheetOf(p), prod.paper)}>
                    <span className="paper-size-art" dangerouslySetInnerHTML={{ __html: paperSvg(p.widthMm, p.heightMm, 0.16) }} />
                    <b>{p.presetId}</b>
                    <small>{dimsCm(p.widthMm, p.heightMm)}</small>
                  </button>
                );
              })}
              {!currentPaper && (
                <button role="radio" aria-checked className="paper-size-card active">
                  <span className="paper-size-art" dangerouslySetInnerHTML={{ __html: paperSvg(prod.sheet.widthMm, prod.sheet.heightMm, Math.min(0.16, 80 / Math.max(prod.sheet.widthMm, prod.sheet.heightMm))) }} />
                  <b>{prod.sheet.presetId ?? 'Custom'}</b>
                  <small>{dimsCm(Math.min(prod.sheet.widthMm, prod.sheet.heightMm), Math.max(prod.sheet.widthMm, prod.sheet.heightMm))}</small>
                </button>
              )}
            </div>
            <div className="row wrap custom-size">
              <span className="muted small">Other paper</span>
              <input className="input num" type="number" min={50} max={2000} value={paperW} onChange={(e) => setPaperW(Number(e.target.value))} aria-label="Paper width in mm" />
              <span className="muted small">×</span>
              <input className="input num" type="number" min={50} max={2000} value={paperH} onChange={(e) => setPaperH(Number(e.target.value))} aria-label="Paper height in mm" />
              <span className="muted small">mm</span>
              <button className="btn sm" onClick={() => applyKeepingSize(prod.techniqueId, customPaper, prod.paper)}>
                Use this paper
              </button>
            </div>
            <div className="paper-row" role="radiogroup" aria-label="Paper">
              {SIMPLE_PAPERS.map((p) => {
                const spec = paperById(p.id)!;
                const why = paperProblem(spec, tech);
                const active = prod.paper.id === p.id;
                return (
                  <button key={p.id} role="radio" aria-checked={active} disabled={!!why} className={`paper-card ${active ? 'active' : ''}`} title={why ? `This paper ${why}.` : spec.notes} onClick={() => !active && applyKeepingSize(prod.techniqueId, prod.sheet, { ...spec })}>
                    <span className="swatch" style={{ background: spec.tone }} />
                    <b>{p.label}</b>
                    <small>{why ? `Not for this design: ${why}` : p.hint}</small>
                  </button>
                );
              })}
              {!simplePaper && (
                <button role="radio" aria-checked className="paper-card active" onClick={() => openDialog('production')}>
                  <span className="swatch" style={{ background: prod.paper.tone }} />
                  <b>{prod.paper.name}</b>
                  <small>Chosen in the print settings</small>
                </button>
              )}
            </div>
          </section>
        ) : null}

        <section className="book-section" aria-labelledby="bs-size">
          <h3 id="bs-size">
            <span className="n">{n(3)}</span> {diy ? 'Size of the design' : 'Book size'}
          </h3>
          {diy && (
            <p className="muted small">
              How big the pages are on {sheetName(prod.sheet)} paper. Each size shows the printed sheet; where it fits more than once you can print copies.
            </p>
          )}
          {orientationSeg}
          {diy ? (
            <div className="size-row" role="radiogroup" aria-label="Page size">
              {cards.length === 0 && <p className="warn-text small">No {orientation} size of this design fits on {sheetName(prod.sheet)}. Choose larger paper or another orientation.</p>}
              {cards.map((c) => {
                const active = Math.abs(c.w - f.widthMm) < 0.5 && Math.abs(c.h - f.heightMm) < 0.5;
                const many = c.fit.perSheet;
                return (
                  <button key={`${c.w}x${c.h}`} role="radio" aria-checked={active} aria-label={`${dimsCm(c.w, c.h)}, ${c.note}`} className={`size-card ${active ? 'active' : ''}`} onClick={() => !active && apply({ w: c.w, h: c.h })}>
                    <span className="size-art" dangerouslySetInnerHTML={{ __html: c.fit.plan ? onSheetSvg(c.fit.plan, 96, 92) : '' }} />
                    <b>{dimsCm(c.w, c.h)}</b>
                    <small>{c.note}</small>
                    {many > 1 && <small className="per-sheet">Up to {many} per sheet</small>}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="size-row" role="radiogroup" aria-label="Page size">
              {labSizes.map((p) => {
                const active = Math.abs(p.widthMm - f.widthMm) < 0.5 && Math.abs(p.heightMm - f.heightMm) < 0.5;
                return (
                  <button key={p.id} role="radio" aria-checked={active} aria-label={dimsCm(p.widthMm, p.heightMm)} className={`size-card ${active ? 'active' : ''}`} onClick={() => !active && apply({ w: p.widthMm, h: p.heightMm })}>
                    <span className="size-art" dangerouslySetInnerHTML={{ __html: scaleSvg(p.widthMm, p.heightMm, 0.2) }} />
                    <b>{dimsCm(p.widthMm, p.heightMm)}</b>
                    <small>{p.name}</small>
                  </button>
                );
              })}
            </div>
          )}
          <div className="row wrap custom-size">
            <span className="muted small">Other size</span>
            <input className="input num" type="number" min={30} max={1000} value={customW} onChange={(e) => setCustomW(Number(e.target.value))} aria-label="Page width in mm" />
            <span className="muted small">×</span>
            <input className="input num" type="number" min={30} max={1000} value={customH} onChange={(e) => setCustomH(Number(e.target.value))} aria-label="Page height in mm" />
            <span className="muted small">mm</span>
            <button className="btn sm" disabled={customW < 30 || customH < 30 || (customFit !== null && !customFit.ok)} onClick={() => apply({ w: customW, h: customH })}>
              Use this size
            </button>
            {customFit && !customFit.ok && customW >= 30 && customH >= 30 && <span className="warn-text small">{customFit.reason}</span>}
          </div>
        </section>

        <section className="book-section" aria-labelledby="bs-pages">
          <h3 id="bs-pages">
            <span className="n">{n(4)}</span> {diy ? 'Pages and copies' : 'Pages'}
          </h3>
          <div className="row pages-row">
            {rules.fixed ? (
              <span>
                <strong>{rules.fixed} pages</strong> <span className="muted">(always, for this zine)</span>
              </span>
            ) : (
              <>
                <button className="btn icon" aria-label="Fewer pages" disabled={pages - rules.step < rules.min} onClick={() => apply({ pages: pages - rules.step })}>
                  <Minus size={15} />
                </button>
                <strong className="pages-count" aria-live="polite">
                  {pages} pages
                </strong>
                <button className="btn icon" aria-label="More pages" disabled={(rules.max !== null && pages + rules.step > rules.max) || (diy && !fitOnSheet(size, prod.techniqueId, prod.sheet, prod.paper, prod, pages + rules.step, copies).ok)} onClick={() => apply({ pages: pages + rules.step })}>
                  <Plus size={15} />
                </button>
                <span className="muted small">
                  {rules.step > 2 ? `In steps of ${rules.step}: each folded sheet carries ${rules.step} pages.` : 'In steps of 2: every leaf has a front and a back.'}
                  {rules.max ? ` At most ${rules.max} for one ${tech.id === 'saddle' ? 'booklet' : 'book'} on this paper.` : ''}
                </span>
              </>
            )}
          </div>
          {diy && maxCopies > 1 && (
            <div className="row pages-row copies-row">
              <button className="btn icon" aria-label="Fewer copies" disabled={copies <= minCopies} onClick={() => apply({ copies: copies - 1 })}>
                <Minus size={15} />
              </button>
              <strong className="copies-count" aria-live="polite">
                {copies} {copies > 1 ? 'copies' : 'copy'}
              </strong>
              <button className="btn icon" aria-label="More copies" disabled={copies >= maxCopies} onClick={() => apply({ copies: copies + 1 })}>
                <Plus size={15} />
              </button>
              <span className="muted small">
                {copies > 1 ? `Each ${pieceWord(prod.techniqueId, 1)} is printed ${copies} times, side by side, to make ${copies} ${tech.structure === 'zine-grid' ? 'zines' : 'books'}.` : `One ${tech.structure === 'zine-grid' ? 'zine' : 'book'}.`}
                {minCopies > 1 ? ` At this size the sheet must be filled, so at least ${minCopies}.` : ''}
              </span>
              {copies < fillCopies && (
                <button className="btn sm" onClick={() => apply({ copies: fillCopies })}>
                  Fill the sheet: {fillCopies} copies on each {sheetName(prod.sheet)}
                </button>
              )}
            </div>
          )}
        </section>

        <details className="book-advanced">
          <summary>
            <Settings2 size={14} /> Advanced
          </summary>
          <p className="muted small">Every print setting, for experienced makers. These can combine options that do not print well; if they do, a warning appears at the top of this page.</p>
          <div className="row wrap">
            <button className="btn" onClick={() => openDialog('production')}>
              All print settings
            </button>
            <button className="btn" onClick={() => openDialog('format')}>
              Exact size, margins and bleed
            </button>
          </div>
        </details>

        <div className="step-next">
          <button className="btn primary" onClick={() => navigate(stepPath(project.id, 'layout'))}>
            Next: lay out the pages <ChevronRight size={15} />
          </button>
        </div>
      </div>

      <aside className="book-preview" aria-label="Preview">
        <section>
          <h4>Your book</h4>
          <div className="finished" dangerouslySetInnerHTML={{ __html: finishedSvg(prod.techniqueId, f.widthMm, f.heightMm, 320) }} />
          <p className="book-summary">
            <strong>{sizeLabel(f.widthMm, f.heightMm)}</strong> · {pages} pages · {tech.name}
            {tech.variants && prod.variant ? ` (${tech.variants.find((v) => v.id === prod.variant)?.name ?? ''})` : ''}
            {diy ? ` · on ${sheetName(prod.sheet)} paper` : ''}
            {diy && copies > 1 ? ` · ${copies} copies` : ''}
          </p>
          <div className="row" style={{ alignItems: 'flex-end', gap: 12 }}>
            <span dangerouslySetInnerHTML={{ __html: scaleSvg(f.widthMm, f.heightMm, 0.32) }} />
            <span className="faint small">Real size compared with an A4 sheet</span>
          </div>
        </section>
        <section>
          <h4>How it prints</h4>
          <p className="small">{problem ? problem : describeFit(fit, tech)}</p>
          {plan && sheet && (
            <>
              <div className="row sheet-nav">
                <button className="btn icon sm" aria-label="Previous sheet" disabled={sheet.index === 0} onClick={() => setSheetNo(sheet.index - 1)}>
                  <ChevronLeft size={14} />
                </button>
                <span className="grow small muted" style={{ textAlign: 'center' }}>
                  Sheet {sheet.index + 1} of {plan.sheets.length}
                  {plan.doubleSided ? ', front and back' : ', one side'}
                </span>
                <button className="btn icon sm" aria-label="Next sheet" disabled={sheet.index >= plan.sheets.length - 1} onClick={() => setSheetNo(sheet.index + 1)}>
                  <ChevronRight size={14} />
                </button>
              </div>
              <div className="sheet-pair">
                <figure>
                  <div dangerouslySetInnerHTML={{ __html: sideSvg(plan, sheet.front, { width: sheet.back ? 158 : 320, showFoldLines: true, lines: innerLines(plan, sheet.index, false) }) }} />
                  <figcaption>Front</figcaption>
                </figure>
                {sheet.back && (
                  <figure>
                    <div dangerouslySetInnerHTML={{ __html: sideSvg(plan, sheet.back, { width: 158, showFoldLines: true, lines: innerLines(plan, sheet.index, true) }) }} />
                    <figcaption>Back</figcaption>
                  </figure>
                )}
              </div>
              <p className="faint small">Numbers are book pages. Dashed lines are folds; the small triangle marks the top of each page.</p>
            </>
          )}
          {!diy && <p className="faint small">{f.binding === 'spreads' ? `Spreads of ${sizeLabel(2 * f.widthMm, f.heightMm)}` : 'Single pages'} with 3 mm bleed, ready to upload.</p>}
        </section>
      </aside>
    </div>
  );
}
