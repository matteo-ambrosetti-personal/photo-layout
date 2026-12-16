import { useMemo, useState } from 'react';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Minus, Plus, Settings2 } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { technique } from '../../model/techniques';
import { isDiy, paperById } from '../../model/production';
import { bookPages } from '../../model/bookPages';
import { BOOK_KINDS, SHAPES, SIMPLE_PAPERS, applyBook, bookProblem, bookRules, describeFit, fitTechnique, kindOf, pageSize, paperFor, paperProblem, shapeOf, sizeCandidates, sizeLabel, sizesThatFit, type BookChoice, type Orientation, type ShapeId, type TechniqueFit } from '../../model/rules';
import { planFor } from '../../export/printExports';
import { innerLines, sideSvg } from '../../guide/sheetSvg';
import type { Project, TechniqueId } from '../../model/types';
import { Seg } from '../components/common';
import { navigate } from '../App';
import { stepPath } from '../project/steps';
import { finishedSvg, scaleSvg } from './bookArt';

/**
 * Step 2: page shape, then size, then how the book is made. Every choice is applied at once
 * and only combinations that print are offered; the rest say why and how to make them work.
 */
export function BookStep() {
  const project = useProjectStore((s) => s.project)!;
  const customs = useProjectStore((s) => s.customLayouts);
  const openDialog = useUI((s) => s.openDialog);
  const notify = useUI((s) => s.notify);
  const f = project.format;
  const prod = project.production;
  const tech = technique(prod.techniqueId);
  const kind = kindOf(prod.techniqueId);
  const now = shapeOf(f.widthMm, f.heightMm);
  const [shape, setShape] = useState<ShapeId>(now.shape ?? '1:1');
  const [orientation, setOrientation] = useState<Orientation>(now.orientation);
  const [custom, setCustom] = useState(Math.round(Math.min(f.widthMm, f.heightMm)));
  const pages = bookPages(project).pages.length;
  const rules = bookRules(project);
  const problem = useMemo(() => bookProblem(project), [project]);
  const size = { w: f.widthMm, h: f.heightMm };
  const fit = useMemo(() => fitTechnique({ w: f.widthMm, h: f.heightMm }, prod.techniqueId, prod.paper, prod, pages), [f.widthMm, f.heightMm, prod, pages]);

  const apply = (choice: Partial<BookChoice>) => {
    const c: BookChoice = { w: f.widthMm, h: f.heightMm, techniqueId: prod.techniqueId, paper: prod.paper, pages, ...choice };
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
      return;
    }
    if (kept) notify(`${kept} page${kept > 1 ? 's' : ''} with photos stay${kept > 1 ? '' : 's'} beyond the ${got} pages this book has: move or remove ${kept > 1 ? 'them' : 'it'} in Layout.`);
  };

  const sizes = useMemo(
    () => sizeCandidates(shape, orientation).map((s) => ({ ...s, fit: fitTechnique(s, prod.techniqueId, prod.paper, prod, pages) })),
    [shape, orientation, prod, pages],
  );
  const customSize = pageSize(shape, orientation, Math.max(30, Math.min(600, custom || 0)));
  const customFit = fitTechnique(customSize, prod.techniqueId, prod.paper, prod, pages);

  /** For each way to make it: the first technique that works here, or why none does. */
  const kinds = useMemo(
    () =>
      BOOK_KINDS.map((k) => {
        const fits = k.techniques.map((t) => {
          const paper = paperFor(technique(t.id), prod.paper);
          return { id: t.id, label: t.label, paper, fit: fitTechnique({ w: f.widthMm, h: f.heightMm }, t.id, paper, prod) };
        });
        const first = fits.find((x) => x.fit.ok);
        const fix = first ? null : fixFor(fits[0].id, fits[0].paper, fits[0].fit);
        return { kind: k, fits, first, fix };
      }),
    [f.widthMm, f.heightMm, prod],
  );

  /** A size of the current shape (or the largest that fits) that makes a technique work. */
  function fixFor(id: TechniqueId, paper: typeof prod.paper, failed: TechniqueFit): { w: number; h: number } | null {
    if (now.shape) {
      const s = sizesThatFit(now.shape, now.orientation, id, paper)[0];
      if (s) return { w: s.w, h: s.h };
    }
    return failed.maxPage ?? null;
  }

  const plan = useMemo(() => (isDiy(prod) && !problem ? planFor(project) : null), [project, prod, problem]);
  const [sheetNo, setSheetNo] = useState(0);
  const sheet = plan?.sheets[Math.min(sheetNo, plan.sheets.length - 1)];
  const simplePaper = SIMPLE_PAPERS.some((p) => p.id === prod.paper.id);

  return (
    <div className="book-step">
      <div className="book-choices">
        {problem && (
          <div className="banner warn" role="alert">
            <AlertTriangle size={16} />
            <span>
              {problem} Choose a size or a way to make it below: only combinations that print are offered.
            </span>
          </div>
        )}

        <section className="book-section" aria-labelledby="bs-shape">
          <h3 id="bs-shape">
            <span className="n">1</span> Page shape
          </h3>
          <div className="shape-row" role="radiogroup" aria-label="Page shape">
            {SHAPES.map((s) => {
              const sw = orientation === 'landscape' || s.id === '1:1' ? 44 : 44 / s.ratio;
              const sh = orientation === 'landscape' && s.id !== '1:1' ? 44 / s.ratio : 44;
              return (
                <button key={s.id} role="radio" aria-checked={shape === s.id} className={`shape-card ${shape === s.id ? 'active' : ''}`} onClick={() => setShape(s.id)}>
                  <span className="shape-box">
                    <span style={{ width: sw, height: sh }} />
                  </span>
                  <b>{s.label}</b>
                  <small>{s.hint}</small>
                </button>
              );
            })}
          </div>
          {shape !== '1:1' && (
            <Seg
              value={orientation}
              onChange={setOrientation}
              label="Orientation"
              options={[
                { value: 'portrait', label: 'Portrait' },
                { value: 'landscape', label: 'Landscape' },
              ]}
            />
          )}
        </section>

        <section className="book-section" aria-labelledby="bs-size">
          <h3 id="bs-size">
            <span className="n">2</span> Size
          </h3>
          <div className="size-row" role="radiogroup" aria-label="Page size">
            {sizes.map((s) => {
              const active = Math.abs(s.w - f.widthMm) < 0.5 && Math.abs(s.h - f.heightMm) < 0.5;
              return (
                <button key={s.label} role="radio" aria-checked={active} disabled={!s.fit.ok} className={`size-card ${active ? 'active' : ''}`} title={s.fit.ok ? undefined : s.fit.reason} onClick={() => apply({ w: s.w, h: s.h })}>
                  <span className="size-art" dangerouslySetInnerHTML={{ __html: scaleSvg(s.w, s.h, 0.2) }} />
                  <b>{s.label.split(' · ').pop()}</b>
                  <small>{s.fit.ok ? s.ref : `Too big for ${kind.name.toLowerCase()}`}</small>
                </button>
              );
            })}
          </div>
          <div className="row wrap custom-size">
            <span className="muted small">Other size: short side</span>
            <input className="input num" type="number" min={30} max={600} value={custom} onChange={(e) => setCustom(Number(e.target.value))} aria-label="Short side in mm" />
            <span className="muted small">mm, so {sizeLabel(customSize.w, customSize.h)}</span>
            <button className="btn sm" disabled={!customFit.ok} title={customFit.ok ? undefined : customFit.reason} onClick={() => apply(customSize)}>
              Use this size
            </button>
          </div>
        </section>

        <section className="book-section" aria-labelledby="bs-make">
          <h3 id="bs-make">
            <span className="n">3</span> How it is made
          </h3>
          <div className="kind-grid">
            {kinds.map(({ kind: k, first, fix, fits }) => {
              const active = k.id === kind.id;
              const showId = active ? prod.techniqueId : (first?.id ?? fits[0].id);
              return (
                <div key={k.id} className={`kind-card ${active ? 'active' : ''} ${first ? '' : 'blocked'}`}>
                  <button className="kind-main" aria-pressed={active} disabled={!first && !active} onClick={() => !active && first && apply({ techniqueId: first.id, paper: first.paper })}>
                    <span className="kind-art" dangerouslySetInnerHTML={{ __html: finishedSvg(showId, f.widthMm, f.heightMm, 150) }} />
                    <span className="kind-text">
                      <b>
                        {k.name} {active && <Check size={14} className="ok-icon" />}
                      </b>
                      <small className="muted">{k.blurb}</small>
                      {!first && !active && <small className="warn-text">{fits[0].fit.reason}</small>}
                    </span>
                  </button>
                  {!first && !active && fix && (
                    <button className="btn sm" onClick={() => apply({ w: fix.w, h: fix.h, techniqueId: fits.find((x) => fitTechnique(fix, x.id, x.paper, prod).ok)?.id ?? fits[0].id, paper: fits[0].paper })}>
                      Use {sizeLabel(fix.w, fix.h)} instead
                    </button>
                  )}
                  {active && k.techniques.length > 1 && (
                    <div className="seg kind-options" role="radiogroup" aria-label={`${k.name} options`}>
                      {fits.map((x) => (
                        <button key={x.id} role="radio" aria-checked={prod.techniqueId === x.id} className={prod.techniqueId === x.id ? 'active' : ''} disabled={!x.fit.ok} title={x.fit.ok ? technique(x.id).summary : x.fit.reason} onClick={() => apply({ techniqueId: x.id, paper: x.paper })}>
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

        <section className="book-section" aria-labelledby="bs-paper">
          <h3 id="bs-paper">
            <span className="n">4</span> {isDiy(prod) ? 'Paper and pages' : 'Pages'}
          </h3>
          {isDiy(prod) && (
            <div className="paper-row" role="radiogroup" aria-label="Paper">
              {SIMPLE_PAPERS.map((p) => {
                const spec = paperById(p.id)!;
                const why = paperProblem(spec, tech) ?? (fitTechnique(size, prod.techniqueId, spec, prod, pages).ok ? null : 'does not work at this size');
                const active = prod.paper.id === p.id;
                return (
                  <button key={p.id} role="radio" aria-checked={active} disabled={!!why} className={`paper-card ${active ? 'active' : ''}`} title={why ? `This paper ${why}.` : spec.notes} onClick={() => apply({ paper: { ...spec } })}>
                    <span className="swatch" style={{ background: spec.tone }} />
                    <b>{p.label}</b>
                    <small>{why ? `Not for this book: ${why}` : p.hint}</small>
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
          )}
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
                <button className="btn icon" aria-label="More pages" disabled={(rules.max !== null && pages + rules.step > rules.max) || !fitTechnique(size, prod.techniqueId, prod.paper, prod, pages + rules.step).ok} onClick={() => apply({ pages: pages + rules.step })}>
                  <Plus size={15} />
                </button>
                <span className="muted small">
                  {rules.step > 2 ? `In steps of ${rules.step}: each folded sheet carries ${rules.step} pages.` : 'In steps of 2: every leaf has a front and a back.'}
                  {rules.max ? ` At most ${rules.max} for one ${tech.id === 'saddle' ? 'booklet' : 'book'} on this paper.` : ''}
                </span>
              </>
            )}
          </div>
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
          {!isDiy(prod) && <p className="faint small">{f.binding === 'spreads' ? `Spreads of ${sizeLabel(2 * f.widthMm, f.heightMm)}` : 'Single pages'} with 3 mm bleed, ready to upload.</p>}
        </section>
      </aside>
    </div>
  );
}
