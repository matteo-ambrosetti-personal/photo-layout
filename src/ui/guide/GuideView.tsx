import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { navigate } from '../App';
import { db } from '../../db/db';
import { migrateProject } from '../../model/migrations';
import { FAMILY_LABEL, TECHNIQUES, technique, type Family } from '../../model/techniques';
import { readingOpenings } from '../../model/bookPages';
import type { ImpositionPlan } from '../../export/imposition';
import { projectPlan, samplePlan } from '../../guide/samplePlan';
import { innerLines, legendSvg, sideSvg } from '../../guide/sheetSvg';
import { guideSteps } from '../../guide/steps';
import { albumPageImages, placeholderPage } from '../../guide/pageImages';
import type { Production, Project, TechniqueId } from '../../model/types';
import { FlipBook } from '../editor/FinishedBook';
import { StepPlayer } from './StepPlayer';

type Tab = 'steps' | 'sheets' | 'book' | 'about';

interface Ctx {
  plan: ImpositionPlan;
  prod: Production;
  thumbs: Record<number, string>;
  title: string;
}

export default function GuideView({ projectId, techniqueId }: { projectId: string | null; techniqueId: string | null }) {
  const [project, setProject] = useState<Project | null>(null);
  const [images, setImages] = useState<Map<number, HTMLCanvasElement> | null>(null);
  const [progress, setProgress] = useState<string | null>(null);

  useEffect(() => {
    if (!projectId) return;
    let live = true;
    void (async () => {
      const row = await db.projects.get(projectId);
      if (!row || !live) return;
      const p = migrateProject(row.data);
      const ph = Object.fromEntries((await db.photos.where('projectId').equals(projectId).toArray()).map((x) => [x.id, x]));
      setProject(p);
      setProgress('Rendering your pages...');
      const imgs = await albumPageImages(p, ph, (d, t) => live && setProgress(`Rendering your pages ${d}/${t}...`));
      if (live) {
        setImages(imgs);
        setProgress(null);
      }
    })();
    return () => {
      live = false;
    };
  }, [projectId]);

  const id = (techniqueId ?? project?.production.techniqueId ?? null) as TechniqueId | null;
  const ctx = useMemo<Ctx | null>(() => {
    if (!id || id === 'lab') return null;
    let plan: ImpositionPlan;
    let prod: Production;
    let title: string;
    if (project) {
      ({ plan, prod } = projectPlan(project, id));
      title = project.name;
    } else {
      ({ plan, prod } = samplePlan(id));
      title = 'Sample book';
    }
    const W = plan.forms[0]?.front.find((s) => s.kind === 'page')?.w ?? 140;
    const H = plan.forms[0]?.front.find((s) => s.kind === 'page')?.h ?? 200;
    const cache = new Map<number, HTMLCanvasElement>();
    const pageImage = (n: number | null) => {
      if (n === null) return null;
      if (images?.has(n)) return images.get(n)!;
      if (!cache.has(n)) cache.set(n, placeholderPage(n, W, H, prod.paper.tone));
      return cache.get(n)!;
    };
    const thumbs: Record<number, string> = {};
    for (let n = 1; n <= plan.pages; n++) {
      const c = pageImage(n);
      if (c) thumbs[n] = c.toDataURL('image/jpeg', 0.7);
    }
    return { plan, prod, thumbs, title };
  }, [id, project, images]);

  const back = () => navigate(projectId ? `/p/${projectId}/print` : '/');
  if (projectId && !project)
    return (
      <div className="muted" style={{ padding: 40 }}>
        Loading...
      </div>
    );

  return (
    <div className="dashboard guide">
      <div className="dash-inner">
        <div className="dash-head">
          <button className="btn icon ghost" aria-label="Back" onClick={back}>
            <ArrowLeft size={17} />
          </button>
          <div className="grow">
            <h1 style={{ fontSize: 20 }}>{id && id !== 'lab' ? technique(id).name : 'Bookbinding techniques'}</h1>
            <div className="muted small">{id && id !== 'lab' ? (project ? `Showing ${project.name} with this technique` : 'Showing a sample book') : 'Choose a way to make your book'}</div>
          </div>
          <select className="select" aria-label="Technique" value={id ?? ''} onChange={(e) => navigate(projectId ? `/p/${projectId}/guide/${e.target.value}` : `/guide/${e.target.value}`)}>
            <option value="" disabled>
              Choose a technique
            </option>
            {TECHNIQUES.filter((t) => t.id !== 'lab').map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        {progress && <div className="card small muted">{progress}</div>}
        {!ctx ? <Catalogue projectId={projectId} /> : <TechniquePage ctx={ctx} />}
      </div>
    </div>
  );
}

function Catalogue({ projectId }: { projectId: string | null }) {
  const families = (Object.keys(FAMILY_LABEL) as Family[]).filter((f) => f !== 'lab');
  return (
    <div className="col" style={{ gap: 18 }}>
      {families.map((fam) => (
        <div key={fam} className="col" style={{ gap: 8 }}>
          <span className="section-title">{FAMILY_LABEL[fam]}</span>
          <div className="project-grid">
            {TECHNIQUES.filter((t) => t.family === fam).map((t) => {
              const { plan } = samplePlan(t.id);
              const first = plan.sheets[0];
              return (
                <div
                  key={t.id}
                  className="project-card"
                  role="button"
                  tabIndex={0}
                  onClick={() => navigate(projectId ? `/p/${projectId}/guide/${t.id}` : `/guide/${t.id}`)}
                  onKeyDown={(e) => e.key === 'Enter' && navigate(projectId ? `/p/${projectId}/guide/${t.id}` : `/guide/${t.id}`)}
                >
                  <div className="cover" style={{ background: '#2a2a2e' }} dangerouslySetInnerHTML={{ __html: first ? sideSvg(plan, first.front, { width: 200, showFoldLines: true, lines: innerLines(plan, 0, false) }) : '' }} />
                  <div className="meta">
                    <strong>{t.name}</strong>
                    <span className="small muted">{t.summary}</span>
                    <span className="row wrap" style={{ gap: 4, marginTop: 4 }}>
                      {t.sides === 'one' ? <span className="badge ok">one-sided paper OK</span> : t.sides === 'both' ? <span className="badge">double-sided</span> : null}
                      {t.liesFlat && <span className="badge">lies flat</span>}
                      <span className="badge">
                        {'●'.repeat(t.difficulty)}
                        {'○'.repeat(3 - t.difficulty)}
                      </span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function TechniquePage({ ctx }: { ctx: Ctx }) {
  const [tab, setTab] = useState<Tab>('steps');
  const t = ctx.plan.technique;
  const steps = useMemo(() => guideSteps(ctx.prod, ctx.plan), [ctx]);
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="tabs" role="tablist">
        {(
          [
            ['steps', 'Steps'],
            ['sheets', 'Printed sheets'],
            ['book', 'Finished book'],
            ['about', 'About'],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'about' && (
        <div className="card col">
          <p style={{ margin: 0 }}>{t.description}</p>
          {t.variants && <span className="small">Variants: {t.variants.map((v) => v.name).join(', ')}</span>}
          {t.tools.length > 0 && <span className="small muted">Tools: {t.tools.join(', ')}</span>}
          {t.materials.length > 0 && <span className="small muted">Materials: {t.materials.join(', ')}</span>}
          <span className="small muted">Paper: {t.paperAdvice}</span>
          <span className="small muted">
            {t.liesFlat ? 'Lies flat when open.' : 'Does not lie completely flat: keep photos away from the spine.'} Printing: {t.sides === 'one' ? 'one side is enough' : t.sides === 'both' ? 'both sides' : 'one or both sides'}.
          </span>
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
      )}
      {tab === 'sheets' && <SheetsView ctx={ctx} />}
      {tab === 'book' && <BookView ctx={ctx} />}
      {tab === 'steps' && <StepPlayer steps={steps} plan={ctx.plan} thumbs={ctx.thumbs} />}
    </div>
  );
}

function SheetsView({ ctx }: { ctx: Ctx }) {
  const [n, setN] = useState(0);
  const sheet = ctx.plan.sheets[Math.min(n, ctx.plan.sheets.length - 1)];
  if (!sheet) return null;
  const kinds = [...sheet.front.marks, ...innerLines(ctx.plan, sheet.index, false)].map((m) => m.kind);
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row small">
        <button className="btn icon sm ghost" aria-label="Previous sheet" disabled={n === 0} onClick={() => setN(n - 1)}>
          <ChevronLeft size={14} />
        </button>
        <span>{sheet.label}</span>
        <button className="btn icon sm ghost" aria-label="Next sheet" disabled={n >= ctx.plan.sheets.length - 1} onClick={() => setN(n + 1)}>
          <ChevronRight size={14} />
        </button>
        <span className="faint">{sheet.formIds.map((id) => ctx.plan.forms[id].label).join(', ')}</span>
      </div>
      <div className="imposition-preview">
        <figure>
          <div dangerouslySetInnerHTML={{ __html: sideSvg(ctx.plan, sheet.front, { width: 420, thumbs: ctx.thumbs, showFoldLines: true, lines: innerLines(ctx.plan, sheet.index, false) }) }} />
          <figcaption>Front</figcaption>
        </figure>
        {sheet.back && (
          <figure>
            <div dangerouslySetInnerHTML={{ __html: sideSvg(ctx.plan, sheet.back, { width: 420, thumbs: ctx.thumbs, showFoldLines: true, lines: innerLines(ctx.plan, sheet.index, true) }) }} />
            <figcaption>Back (after turning the sheet left to right)</figcaption>
          </figure>
        )}
      </div>
      <div style={{ color: 'var(--text-dim)' }} dangerouslySetInnerHTML={{ __html: legendSvg(kinds.length ? kinds : ['crop']) }} />
    </div>
  );
}

/** The finished object with the album's pages (or numbered samples): a flip-through, or the opened-out strip for folded strips. */
function BookView({ ctx }: { ctx: Ctx }) {
  const { plan, thumbs } = ctx;
  const page = plan.forms.flatMap((f) => f.front).find((s) => s.kind === 'page');
  const aspect = page ? page.w / page.h : 0.7;
  const img = (n: number, w: number) => (thumbs[n] ? <img src={thumbs[n]} alt={`Page ${n}`} style={{ width: w, height: w / aspect, display: 'block', objectFit: 'cover' }} /> : null);
  const sample = ctx.title === 'Sample book' ? ' Numbers stand in for your photos.' : '';
  if (plan.technique.structure === 'accordion' || plan.technique.structure === 'flag') {
    const n = plan.pages;
    const pageW = Math.max(40, Math.min(150, 860 / Math.max(1, n)));
    return (
      <div className="finished-book strip">
        <div className="fb-strip" style={{ maxWidth: 900 }}>
          {Array.from({ length: n }, (_, i) => (
            <div key={i} className={`fb-panel ${i % 2 ? 'odd' : 'even'}`} style={{ width: pageW, height: pageW / aspect }}>
              {img(i + 1, pageW)}
            </div>
          ))}
        </div>
        <p className="faint small">
          The {n} pages opened out. They fold back and forth along the joins.{sample}
        </p>
      </div>
    );
  }
  const openings = readingOpenings(plan.pages).map((o) => ({ left: o.left === null ? null : { kind: 'page' as const, n: o.left }, right: o.right === null ? null : { kind: 'page' as const, n: o.right } }));
  return <FlipBook openings={openings} aspect={aspect} width={900} height={560} render={(f, w) => (f.kind === 'page' ? img(f.n, w) : null)} note={`Use the arrow keys to turn the pages.${sample}`} />;
}
