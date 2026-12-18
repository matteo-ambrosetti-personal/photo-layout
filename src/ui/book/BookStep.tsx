import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Minus, Plus, SlidersHorizontal } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { technique } from '../../model/techniques';
import { bindingMarginMm, isDiy, paperById } from '../../model/production';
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
  matchShape,
  pageOrientation,
  paperFor,
  paperPreset,
  paperProblem,
  scaledPage,
  shapeById,
  sheetName,
  sheetOf,
  sheetUsage,
  sizeLabel,
  sizeSteps,
  sizesForSheet,
  type BookChoice,
  type PageOrientation,
  type ShapeId,
  type SheetChoice,
} from '../../model/rules';
import { planFor } from '../../export/printExports';
import { innerLines, sideSvg } from '../../guide/sheetSvg';
import type { PaperSpec, Project, TechniqueId } from '../../model/types';
import { Seg } from '../components/common';
import { navigate } from '../App';
import { stepPath } from '../project/steps';
import { finishedSvg, pageAnatomySvg, paperSvg, paperViewSvg, scaleSvg, type AnatomyPart } from './bookArt';
import { PaperDetails, PrintSettings, type Part } from './PrintSettings';
import { SizeSettings } from './SizeSettings';
import { Splitter, usePanelSize } from '../components/Splitter';

const A4 = sheetOf(PRINTER_PAPERS[0]);

const cm = (mm: number) => {
  const v = Math.round(mm) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};
const dimsCm = (w: number, h: number) => `${cm(w)} × ${cm(h)} cm`;

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** The proportions the size slider keeps: a shape, or the page's own when it has none. */
interface Proportions {
  shape: ShapeId | null;
  /** Long side over short side. */
  ratio: number;
  landscape: boolean;
}

function proportionsOf(w: number, h: number): Proportions {
  const shape = matchShape(w, h);
  return { shape, ratio: shape ? shapeById(shape).ratio : Math.max(w, h) / Math.min(w, h), landscape: w > h && !(shape === '1:1') };
}

/** A page with these proportions, to scale from. */
const propPage = (p: Proportions) => (p.landscape ? { w: 1000 * p.ratio, h: 1000 } : { w: 1000, h: 1000 * p.ratio });

/** The size whose long side is nearest to `long`. */
function nearest(sizes: { w: number; h: number }[], long: number): number {
  let best = -1;
  for (let i = 0; i < sizes.length; i++) if (best < 0 || Math.abs(Math.max(sizes[i].w, sizes[i].h) - long) < Math.abs(Math.max(sizes[best].w, sizes[best].h) - long)) best = i;
  return best;
}

const SHAPE_NAMES: Record<ShapeId, string> = { A: 'A sizes', '1:1': 'Square', '5:4': '5:4', '4:3': '4:3', '3:2': '3:2', '2:1': 'Panorama' };
const SHAPE_ORDER: ShapeId[] = ['A', '1:1', '4:3', '3:2', '5:4', '2:1'];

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
  const box = useRef<HTMLDivElement>(null);
  const [previewW, setPreviewW] = usePanelSize('bookPreviewW', 280, 640);
  const project = useProjectStore((s) => s.project)!;
  const customs = useProjectStore((s) => s.customLayouts);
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
    setOrientation(pageOrientation(f.widthMm, f.heightMm));
  }, [f.widthMm, f.heightMm]);
  useEffect(() => {
    setPaperW(Math.round(Math.min(prod.sheet.widthMm, prod.sheet.heightMm)));
    setPaperH(Math.round(Math.max(prod.sheet.widthMm, prod.sheet.heightMm)));
  }, [prod.sheet.widthMm, prod.sheet.heightMm]);
  const fit = useMemo(() => fitOnSheet(size, prod.techniqueId, prod.sheet, prod.paper, prod, pages, copies), [f.widthMm, f.heightMm, prod, pages, copies]);
  const [prop, setProp] = useState(() => proportionsOf(f.widthMm, f.heightMm));
  useEffect(() => {
    // A size chosen elsewhere (a quick pick, a new design, the exact-size dialog) brings its own proportions.
    const p = scaledPage(propPage(prop), Math.max(f.widthMm, f.heightMm));
    if (Math.abs(p.w - f.widthMm) >= 0.5 || Math.abs(p.h - f.heightMm) >= 0.5) setProp(proportionsOf(f.widthMm, f.heightMm));
  }, [f.widthMm, f.heightMm]);
  const o: PageOrientation = diy ? (prop.ratio === 1 ? 'square' : prop.landscape ? 'landscape' : 'portrait') : orientation;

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
      const lab = FORMAT_PRESETS.filter((p) => pageOrientation(p.widthMm, p.heightMm) === o).sort((a, b) => a.widthMm * a.heightMm - b.widthMm * b.heightMm)[0];
      return apply({ techniqueId, paper, w: lab.widthMm, h: lab.heightMm }, `Pages are now ${dimsCm(lab.widthMm, lab.heightMm)}, the smallest ${o} lab book.`);
    }
    // Coming from a lab book, the page size was chosen for the lab: start from the size that fills the paper.
    const fromLab = !diy;
    if (!fromLab && fitOnSheet(size, techniqueId, sheet, paper, prod, pages, copies).ok) return apply({ techniqueId, sheet, paper });
    const want: PageOrientation = fromLab && o === 'square' ? 'portrait' : o;
    const cards = [...sizesForSheet(techniqueId, sheet, paper, want, prod, pages), ...(['portrait', 'landscape', 'square'] as PageOrientation[]).filter((x) => x !== want).flatMap((x) => sizesForSheet(techniqueId, sheet, paper, x, prod, pages))];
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

  const cards = useMemo(() => (diy ? sizesForSheet(prod.techniqueId, prod.sheet, prod.paper, o, prod, pages) : []), [diy, prod, o, pages]);
  const customFit = useMemo(() => (diy ? fitOnSheet({ w: customW || 0, h: customH || 0 }, prod.techniqueId, prod.sheet, prod.paper, prod, pages, copies) : null), [diy, customW, customH, prod, pages, copies]);
  const customPaper = sheetOf({ presetId: null, widthMm: Math.max(50, Math.min(2000, paperW || 0)), heightMm: Math.max(50, Math.min(2000, paperH || 0)) });
  const currentPaper = paperPreset(prod.sheet);
  const minCopies = useMemo(() => (diy ? fitOnSheet(size, prod.techniqueId, prod.sheet, prod.paper, prod, pages, 1).production.copies : 1), [diy, f.widthMm, f.heightMm, prod, pages]);
  const pieces = fit.plan?.forms.length ?? 0;
  // The most copies this size allows: exact printing may need the sheet full, which trimming would not.
  const most = useMemo(() => (diy ? fitOnSheet(size, prod.techniqueId, prod.sheet, prod.paper, prod, pages, 64) : null), [diy, f.widthMm, f.heightMm, prod, pages]);
  const maxCopies = most?.ok ? most.production.copies : 1;
  const fillCopies = most?.ok && pieces ? Math.min(maxCopies, Math.ceil(most.perSheet / pieces)) : 1;
  const imposed = useMemo(() => (diy ? planFor(project) : null), [project, diy]);
  const plan = problem ? null : imposed;
  const [sheetNo, setSheetNo] = useState(0);
  const sheet = plan?.sheets[Math.min(sheetNo, plan.sheets.length - 1)];
  const simplePaper = SIMPLE_PAPERS.some((p) => p.id === prod.paper.id);
  const paperIssue = diy ? paperProblem(prod.paper, tech) : null;
  // The paper type opens in place: when asked, or when the paper does not suit the design.
  const [paperOpen, setPaperOpen] = useState(false);
  useEffect(() => {
    if (paperIssue) setPaperOpen(true);
  }, [paperIssue]);
  // The setting being edited, lit up in the drawings on the right (which scroll to it).
  const [hl, setHl] = useState<Part>(null);
  const anatomyRef = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!hl) return;
    const el = hl === 'margin' || hl === 'gap' || hl === 'bleed' || hl === 'safe' || hl === 'binding' ? anatomyRef.current : sheetRef.current;
    el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [hl]);
  const anatomyHl: AnatomyPart = hl === 'margin' || hl === 'gap' || hl === 'bleed' || hl === 'safe' || hl === 'binding' ? hl : null;
  const bindingMm = diy && tech.structure !== 'zine-grid' ? bindingMarginMm(prod) : 0;

  // The size slider: every size of these proportions that prints, smallest first. Dragging
  // only redraws the paper; letting go applies the size (one step to undo).
  const steps = useMemo(() => (diy ? sizeSteps(propPage(prop), prod.techniqueId, prod.sheet, prod.paper, prod, pages) : []), [diy, prop, prod, pages]);
  const [draft, setDraft] = useState<{ w: number; h: number } | null>(null);
  const [keep, setKeep] = useState(false);
  const typed = customW !== Math.round(f.widthMm) || customH !== Math.round(f.heightMm);
  const preview = draft ?? (typed && customFit?.ok ? { w: customW, h: customH } : size);
  const stepIndex = nearest(steps, Math.max(preview.w, preview.h));
  const pv = useMemo(() => (diy ? fitOnSheet(preview, prod.techniqueId, prod.sheet, prod.paper, prod, pages, copies) : null), [diy, preview.w, preview.h, prod, pages, copies]);
  const pvMost = useMemo(() => (diy ? fitOnSheet(preview, prod.techniqueId, prod.sheet, prod.paper, prod, pages, 64) : null), [diy, preview.w, preview.h, prod, pages]);
  const room = pv?.ok && pvMost?.ok ? Math.max(0, pvMost.production.copies - Math.max(copies, pv.production.copies)) : 0;
  const usage = pv?.plan ? sheetUsage(pv.plan) : null;
  const commitSlider = useRef<(i: number) => void>(() => {});
  // The dragged size stays on the slider until the book has it, so a quick second key press
  // starts from the new position and not from the one before.
  commitSlider.current = (i: number) => {
    const p = steps[i];
    if (!p || (Math.abs(p.w - f.widthMm) < 0.5 && Math.abs(p.h - f.heightMm) < 0.5)) return setDraft(null);
    setDraft(p);
    if (!apply({ w: p.w, h: p.h })) setDraft(null);
  };
  useEffect(() => setDraft(null), [f.widthMm, f.heightMm]);
  // "change" fires when the slider is let go (or moved a step with the keys), unlike React's onChange.
  const sliderRef = useCallback((el: HTMLInputElement | null) => {
    if (!el) return;
    const on = () => commitSlider.current(Number(el.value));
    el.addEventListener('change', on);
    return () => el.removeEventListener('change', on);
  }, []);
  /** New proportions: the nearest size that prints with them, applied at once. */
  const reshape = (next: Proportions) => {
    const st = sizeSteps(propPage(next), prod.techniqueId, prod.sheet, prod.paper, prod, pages);
    if (!st.length) {
      notify(`No page of that shape fits on ${sheetName(prod.sheet)} paper with this design. Choose larger paper.`, 'error');
      return;
    }
    const p = st[nearest(st, Math.max(size.w, size.h))];
    setProp(next);
    setDraft(null);
    apply({ w: p.w, h: p.h });
  };
  const setTyped = (w: number, h: number) => {
    setDraft(null);
    setCustomW(w);
    setCustomH(h);
  };
  const labSizes = FORMAT_PRESETS.filter((p) => pageOrientation(p.widthMm, p.heightMm) === orientation);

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
    <div ref={box} className="book-step" style={previewW === null ? undefined : ({ '--preview-w': `${previewW}px` } as CSSProperties)}>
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
              // Every card shows its options all the time, so choosing one never moves the others.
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
                  {k.techniques.length > 1 && (
                    <div className="chip-row kind-options" role="radiogroup" aria-label={`${k.name} options`}>
                      {options.map((x) => {
                        const on = prod.techniqueId === x.id;
                        return (
                          <button key={x.id} role="radio" aria-checked={on} className={`chip ${on ? 'active' : ''}`} title={technique(x.id).summary} onClick={() => !on && chooseDesign(x.id)}>
                            {x.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="book-section" aria-labelledby="bs-paper">
          <h3 id="bs-paper">
            <span className="n">2</span> Paper
          </h3>
          {!diy ? (
            <p className="muted small">The lab prints on its own paper: you choose it when you order.</p>
          ) : (
            <>
            <p className="muted small">The paper you load in the printer, or ask the copy shop for.</p>
            <div className="paper-size-row" role="radiogroup" aria-label="Paper size">
              {PRINTER_PAPERS.map((p) => {
                const active = currentPaper?.presetId === p.presetId;
                return (
                  <button key={p.presetId} role="radio" aria-checked={active} aria-label={`${p.presetId}, ${dimsCm(p.widthMm, p.heightMm)}`} className={`paper-size-card ${active ? 'active' : ''}`} onClick={() => (!active || problem) && applyKeepingSize(prod.techniqueId, sheetOf(p), prod.paper)}>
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
            <div className="row wrap paper-type-line">
              <span className="small">
                Printed on <b>{prod.paper.name}</b> ({prod.sides === 'double' ? 'both sides' : 'one side'}){simplePaper ? ', chosen for this design' : ''}.
              </span>
              <button className="btn sm ghost" aria-expanded={paperOpen} aria-label={paperOpen ? 'Done with the paper type' : 'Change the paper type'} onClick={() => setPaperOpen(!paperOpen)}>
                {paperOpen ? 'Done' : 'Change'}
              </button>
            </div>
            {paperOpen && (
              <div className="paper-type">
                {paperIssue && <p className="warn-text small">{prod.paper.name} {paperIssue}: choose another paper type.</p>}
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
                    <button role="radio" aria-checked className="paper-card active">
                      <span className="swatch" style={{ background: prod.paper.tone }} />
                      <b>{prod.paper.name}</b>
                      <small>Your own paper, set below</small>
                    </button>
                  )}
                </div>
                <details className="paper-more">
                  <summary>
                    <SlidersHorizontal size={13} /> Weight, thickness, finish and cover paper
                  </summary>
                  <PaperDetails />
                </details>
              </div>
            )}
            </>
          )}
        </section>


        <section className="book-section" aria-labelledby="bs-size">
          <h3 id="bs-size">
            <span className="n">3</span> {diy ? 'Size of your book' : 'Book size'}
          </h3>
          {diy ? (
            <>
              <p className="muted small">
                Drag the slider to make the book larger or smaller. The drawing shows it to scale on your {sheetName(prod.sheet)} paper{paperPreset(prod.sheet)?.presetId === 'A4' ? '' : ', next to an A4 sheet for comparison'}.
              </p>
              <div className="size-layout">
                <figure className="paper-view">
                  {pv?.plan ? <div className="paper-view-art" dangerouslySetInnerHTML={{ __html: paperViewSvg(pv.plan, preview, { maxW: 400, maxH: 270, id: 'pv-main', paperLabel: `${sheetName(prod.sheet)} paper` }) }} /> : <div className="paper-view-art empty">{pv?.reason}</div>}
                  <figcaption className="paper-readout" aria-live="polite">
                    <span>
                      <b>Your book:</b> {sizeLabel(preview.w, preview.h)}
                    </span>
                    <span>
                      <b>Paper:</b> {sheetName(prod.sheet)}, {dimsCm(Math.min(prod.sheet.widthMm, prod.sheet.heightMm), Math.max(prod.sheet.widthMm, prod.sheet.heightMm))}
                    </span>
                    {usage && (
                      <span className="usage">
                        Uses <b>{pct(usage.w)}</b> of the width and <b>{pct(usage.h)}</b> of the height of the {sheetName(prod.sheet)} sheet
                        {pv && pv.production.copies > 1 ? ` · ${pv.production.copies} copies on each sheet` : ''}
                      </span>
                    )}
                    {room > 0 && (
                      <span className="room">
                        Room for {room} more {room > 1 ? 'copies' : 'copy'} on each sheet: see Pages and copies.
                      </span>
                    )}
                  </figcaption>
                </figure>
                <div className="size-controls">
                  <div className="size-control">
                    <span className="label">Shape</span>
                    <div className="chip-row" role="radiogroup" aria-label="Shape">
                      {SHAPE_ORDER.map((id) => {
                        const active = prop.shape === id;
                        const sh = shapeById(id);
                        return (
                          <button key={id} role="radio" aria-checked={active} className={`chip ${active ? 'active' : ''}`} title={sh.hint} onClick={() => !active && reshape({ shape: id, ratio: sh.ratio, landscape: id === '1:1' ? false : prop.landscape })}>
                            {SHAPE_NAMES[id]}
                          </button>
                        );
                      })}
                      {!prop.shape && (
                        <button role="radio" aria-checked className="chip active" title={`Your own proportions, 1:${prop.ratio.toFixed(2)}`}>
                          Your own
                        </button>
                      )}
                    </div>
                  </div>
                  {prop.ratio !== 1 && (
                    <div className="size-control">
                      <span className="label">Orientation</span>
                      <Seg
                        value={prop.landscape ? 'landscape' : 'portrait'}
                        onChange={(v) => (v === 'landscape') !== prop.landscape && reshape({ ...prop, landscape: v === 'landscape' })}
                        label="Page orientation"
                        options={[
                          { value: 'portrait', label: 'Portrait' },
                          { value: 'landscape', label: 'Landscape' },
                        ]}
                      />
                    </div>
                  )}
                  <div className="size-control">
                    <span className="label">Size</span>
                    {steps.length > 0 ? (
                      <div className="size-slider">
                        <input
                          ref={sliderRef}
                          type="range"
                          min={0}
                          max={steps.length - 1}
                          step={1}
                          value={Math.max(0, stepIndex)}
                          aria-label="Book size"
                          aria-valuetext={dimsCm(preview.w, preview.h)}
                          onChange={(e) => setDraft(steps[Number(e.target.value)])}
                          onBlur={() => draft && commitSlider.current(nearest(steps, Math.max(draft.w, draft.h)))}
                        />
                        <output className="size-value">{dimsCm(preview.w, preview.h)}</output>
                        <span className="faint small size-ends">
                          <span>{dimsCm(steps[0].w, steps[0].h)}</span>
                          <span>Largest that fits: {dimsCm(steps[steps.length - 1].w, steps[steps.length - 1].h)}</span>
                        </span>
                      </div>
                    ) : (
                      <p className="warn-text small">No page of this shape fits on {sheetName(prod.sheet)} paper. Choose another shape or larger paper.</p>
                    )}
                  </div>
                  <div className="size-control">
                    <span className="label">Exact size</span>
                    <div className="row wrap custom-size">
                      <input className="input num" type="number" min={30} max={1000} value={draft ? draft.w : customW} onChange={(e) => setTyped(Number(e.target.value), keep && customW > 0 ? Math.round((Number(e.target.value) * customH) / customW) : customH)} aria-label="Page width in mm" />
                      <span className="muted small">×</span>
                      <input className="input num" type="number" min={30} max={1000} value={draft ? draft.h : customH} onChange={(e) => setTyped(keep && customH > 0 ? Math.round((Number(e.target.value) * customW) / customH) : customW, Number(e.target.value))} aria-label="Page height in mm" />
                      <span className="muted small">mm</span>
                      <label className="row small keep-prop">
                        <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Keep proportions
                      </label>
                      <button className="btn sm" disabled={!typed || customW < 30 || customH < 30 || (customFit !== null && !customFit.ok)} onClick={() => apply({ w: customW, h: customH })}>
                        Use this size
                      </button>
                    </div>
                    {customFit && !customFit.ok && customW >= 30 && customH >= 30 && <span className="warn-text small custom-reason">{customFit.reason}</span>}
                  </div>
                  {cards.length > 0 && (
                    <div className="size-control">
                      <span className="label">Quick picks</span>
                      <div className="chip-row" role="radiogroup" aria-label="Page size">
                        {cards.map((c) => {
                          const active = Math.abs(c.w - f.widthMm) < 0.5 && Math.abs(c.h - f.heightMm) < 0.5;
                          return (
                            <button key={`${c.w}x${c.h}`} role="radio" aria-checked={active} aria-label={`${dimsCm(c.w, c.h)}, ${c.note}`} className={`chip size-chip ${active ? 'active' : ''}`} onClick={() => (!active || problem) && apply({ w: c.w, h: c.h })}>
                              <b>{dimsCm(c.w, c.h)}</b> <small>{c.note}</small>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              {orientationSeg}
              <div className="size-row" role="radiogroup" aria-label="Page size">
                {labSizes.map((p) => {
                  const active = Math.abs(p.widthMm - f.widthMm) < 0.5 && Math.abs(p.heightMm - f.heightMm) < 0.5;
                  return (
                    <button key={p.id} role="radio" aria-checked={active} aria-label={dimsCm(p.widthMm, p.heightMm)} className={`size-card ${active ? 'active' : ''}`} onClick={() => (!active || problem) && apply({ w: p.widthMm, h: p.heightMm })}>
                      <span className="size-art" dangerouslySetInnerHTML={{ __html: scaleSvg(p.widthMm, p.heightMm, 0.2) }} />
                      <b>{dimsCm(p.widthMm, p.heightMm)}</b>
                      <small>{p.name}</small>
                    </button>
                  );
                })}
              </div>
              <div className="row wrap custom-size">
                <span className="muted small">Other size</span>
                <input className="input num" type="number" min={30} max={1000} value={customW} onChange={(e) => setCustomW(Number(e.target.value))} aria-label="Page width in mm" />
                <span className="muted small">×</span>
                <input className="input num" type="number" min={30} max={1000} value={customH} onChange={(e) => setCustomH(Number(e.target.value))} aria-label="Page height in mm" />
                <span className="muted small">mm</span>
                <button className="btn sm" disabled={customW < 30 || customH < 30} onClick={() => apply({ w: customW, h: customH })}>
                  Use this size
                </button>
              </div>
            </>
          )}
        </section>

        <section className="book-section" aria-labelledby="bs-pages">
          <h3 id="bs-pages">
            <span className="n">4</span> {diy ? 'Pages and copies' : 'Pages'}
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

        <section className="book-section" aria-labelledby="bs-print">
          <h3 id="bs-print">
            <span className="n">5</span> Printing
          </h3>
          <p className="muted small">{diy ? 'How your printer or the copy shop prints it, marks, binding and colour. Every change shows on the right at once.' : 'Colour for the files you send to the lab.'}</p>
          <PrintSettings onHighlight={setHl} fits={imposed?.fits ?? true} fitScale={imposed?.fitScale ?? 1} />
        </section>

        <section className="book-section" aria-labelledby="bs-margins">
          <h3 id="bs-margins">
            <span className="n">6</span> Margins and bleed
          </h3>
          <p className="muted small">The space round and between the photos, and the edge cut off when trimming. Point at a setting to see it on the page on the right.</p>
          <SizeSettings onHighlight={setHl} />
        </section>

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
          {diy ? (
            pv?.plan && (
              <figure className="side-paper">
                <div dangerouslySetInnerHTML={{ __html: paperViewSvg(pv.plan, preview, { maxW: 330, maxH: 170, id: 'pv-side', numbers: false, reference: false }) }} />
                <figcaption className="faint small">
                  Real size on your {sheetName(prod.sheet)} paper{usage ? `: ${pct(usage.w)} of its width and ${pct(usage.h)} of its height` : ''}
                </figcaption>
              </figure>
            )
          ) : (
            <div className="row" style={{ alignItems: 'flex-end', gap: 12 }}>
              <span dangerouslySetInnerHTML={{ __html: scaleSvg(f.widthMm, f.heightMm, 0.32) }} />
              <span className="faint small">Real size compared with an A4 sheet</span>
            </div>
          )}
        </section>
        <section ref={sheetRef}>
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
                  <div dangerouslySetInnerHTML={{ __html: sideSvg(plan, sheet.front, { width: sheet.back ? 158 : 320, showFoldLines: true, lines: innerLines(plan, sheet.index, false), showPrintable: true, printerMarginMm: prod.printerMarginMm }) }} />
                  <figcaption>Front</figcaption>
                </figure>
                {sheet.back && (
                  <figure>
                    <div dangerouslySetInnerHTML={{ __html: sideSvg(plan, sheet.back, { width: 158, showFoldLines: true, lines: innerLines(plan, sheet.index, true), showPrintable: true, printerMarginMm: prod.printerMarginMm }) }} />
                    <figcaption>Back</figcaption>
                  </figure>
                )}
              </div>
              <p className="faint small">Numbers are book pages. Dashed lines are folds; the small triangle marks the top of each page; the grey dashed line is as close to the edge as your printer prints.</p>
            </>
          )}
          {!diy && <p className="faint small">{f.binding === 'spreads' ? `Spreads of ${sizeLabel(2 * f.widthMm, f.heightMm)}` : 'Single pages'} with {f.bleedMm} mm bleed, ready to upload.</p>}
        </section>
        <section ref={anatomyRef} className={anatomyHl ? 'lit-section' : ''}>
          <h4>A page up close</h4>
          <div
            className="finished anatomy"
            dangerouslySetInnerHTML={{
              __html: pageAnatomySvg({ w: f.widthMm, h: f.heightMm, margin: f.marginMm, gap: f.gapMm, bleed: f.bleedMm, safe: f.safeMm, binding: bindingMm, spine: diy ? 'left' : null, tone: diy ? prod.paper.tone : '#fbfaf7', hl: anatomyHl, maxW: 330, maxH: 300 }),
            }}
          />
          <p className="faint small">
            Red: the trim{f.bleedMm > 0 ? ', with the bleed beyond it' : ''}. Dashed blue: the safe area. Grey: the margin{bindingMm > 0 ? '; blue: the binding margin on the spine side' : ''}.
          </p>
        </section>
      </aside>
      <Splitter label="Preview width" axis="x" grow={-1} panel=".book-preview" container={box} size={previewW} min={280} max={640} onSize={setPreviewW} style={{ right: 'calc(var(--preview-w) - 4px)', top: 0, bottom: 0 }} />
    </div>
  );
}
