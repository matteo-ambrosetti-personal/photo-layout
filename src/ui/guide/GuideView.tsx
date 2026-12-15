import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink, Pause, Play } from 'lucide-react';
import { navigate } from '../App';
import { db } from '../../db/db';
import { migrateProject } from '../../model/migrations';
import { FAMILY_LABEL, TECHNIQUES, technique, type Family } from '../../model/techniques';
import { bookPages } from '../../model/bookPages';
import { impose, type ImpositionPlan } from '../../export/imposition';
import { samplePlan } from '../../guide/samplePlan';
import { withTechnique } from '../../model/production';
import { innerLines, legendSvg, sideSvg } from '../../guide/sheetSvg';
import { explodedSvg } from '../../guide/explodedSvg';
import { guideSteps, type GuideStep } from '../../guide/steps';
import { stepDiagram } from '../../guide/diagrams';
import { albumPageImages, placeholderPage, sheetCanvas } from '../../guide/pageImages';
import type { Production, Project, TechniqueId } from '../../model/types';
import { Seg, SliderRow } from '../components/common';
import type { BookScene } from '../../guide/three/bookScene';

type Tab = 'overview' | '2d' | 'exploded' | '3d' | 'exploded3d' | 'steps';

interface Ctx {
  plan: ImpositionPlan;
  prod: Production;
  pageImage: (n: number | null) => HTMLCanvasElement | null;
  sheetImage: (i: number, back: boolean) => HTMLCanvasElement | null;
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
      prod = project.production.techniqueId === id ? project.production : withTechnique(project.production, id);
      const preview = { ...project, production: prod };
      plan = impose({ pageCount: bookPages(preview).pages.length, trimW: project.format.widthMm, trimH: project.format.heightMm, bleed: project.format.bleedMm, prod });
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
    const sheetCache = new Map<string, HTMLCanvasElement>();
    const sheetImage = (i: number, back: boolean) => {
      const sh = plan.sheets[i];
      const side = back ? sh?.back : sh?.front;
      if (!side) return null;
      const key = `${i}:${back}`;
      if (!sheetCache.has(key)) sheetCache.set(key, sheetCanvas(plan, side, pageImage, prod.paper.tone));
      return sheetCache.get(key)!;
    };
    return { plan, prod, pageImage, sheetImage, thumbs, title };
  }, [id, project, images]);

  const back = () => navigate(projectId ? `/p/${projectId}/print` : '/');
  if (projectId && !project) return <div className="muted" style={{ padding: 40 }}>Loading...</div>;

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
                <div key={t.id} className="project-card" role="button" tabIndex={0} onClick={() => navigate(projectId ? `/p/${projectId}/guide/${t.id}` : `/guide/${t.id}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(projectId ? `/p/${projectId}/guide/${t.id}` : `/guide/${t.id}`)}>
                  <div className="cover" style={{ background: '#2a2a2e' }} dangerouslySetInnerHTML={{ __html: first ? sideSvg(plan, first.front, { width: 200, showFoldLines: true, lines: innerLines(plan, 0, false) }) : '' }} />
                  <div className="meta">
                    <strong>{t.name}</strong>
                    <span className="small muted">{t.summary}</span>
                    <span className="row wrap" style={{ gap: 4, marginTop: 4 }}>
                      {t.sides === 'one' ? <span className="badge ok">one-sided paper OK</span> : t.sides === 'both' ? <span className="badge">double-sided</span> : null}
                      {t.liesFlat && <span className="badge">lies flat</span>}
                      <span className="badge">{'●'.repeat(t.difficulty)}{'○'.repeat(3 - t.difficulty)}</span>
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
            ['steps', 'Step by step'],
            ['3d', '3D'],
            ['exploded3d', 'Exploded 3D'],
            ['2d', 'Printed sheets (2D)'],
            ['exploded', 'Exploded 2D'],
            ['overview', 'About'],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'overview' && (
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
      {tab === '2d' && <SheetsView ctx={ctx} />}
      {tab === 'exploded' && (
        <div className="col" style={{ gap: 8 }}>
          <div className="imposition-preview" style={{ background: '#fff' }} dangerouslySetInnerHTML={{ __html: explodedSvg(ctx.plan, 760) }} />
          <span className="small muted">Cross-section seen from the head of the book: how the printed pieces sit once folded, nested or stacked.</span>
        </div>
      )}
      {(tab === '3d' || tab === 'exploded3d') && <BookView ctx={ctx} exploded={tab === 'exploded3d'} />}
      {tab === 'steps' && <StepsView ctx={ctx} steps={steps} />}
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

/** Mounts the 3D scene (three.js is loaded only here). */
function useBookScene(ctx: Ctx) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState<BookScene | null>(null);
  useEffect(() => {
    let s: BookScene | null = null;
    let live = true;
    void import('../../guide/three/bookScene').then(({ BookScene }) => {
      if (!live || !canvas.current) return;
      s = new BookScene(canvas.current, ctx.plan, ctx.prod, ctx.pageImage, ctx.sheetImage);
      setScene(s);
    });
    // the canvas can be hidden (Diagram view) and shown again, so watch its own size
    const ro = new ResizeObserver(() => s?.resize());
    if (canvas.current) ro.observe(canvas.current);
    return () => {
      live = false;
      ro.disconnect();
      s?.dispose();
    };
  }, [ctx]);
  return { canvas, scene };
}

function BookView({ ctx, exploded }: { ctx: Ctx; exploded: boolean }) {
  const { canvas, scene } = useBookScene(ctx);
  const spreads = Math.max(1, Math.ceil(ctx.plan.pages / 2));
  const [open, setOpen] = useState(exploded ? 0 : Math.min(2, spreads));
  const [explode, setExplode] = useState(exploded ? 1 : 0);
  useEffect(() => {
    setExplode(exploded ? 1 : 0);
    setOpen(exploded ? 0 : Math.min(2, spreads));
  }, [exploded, spreads]);
  useEffect(() => scene?.showBook({ explode, open }), [scene, explode, open]);
  return (
    <div className="col" style={{ gap: 8 }}>
      <canvas ref={canvas} className="guide-canvas" aria-label="3D view of the book" />
      <div className="grid2">
        <SliderRow label="Open at" value={open} min={0} max={spreads} step={1} format={(v) => (v === 0 ? 'closed' : `spread ${v}`)} onChange={setOpen} />
        <SliderRow label="Explode" value={explode} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={setExplode} />
      </div>
      <span className="small muted">Drag to rotate, scroll to zoom. Pages show {ctx.title === 'Sample book' ? 'sample numbers' : 'your album'}.</span>
    </div>
  );
}

function StepsView({ ctx, steps }: { ctx: Ctx; steps: GuideStep[] }) {
  const { canvas, scene } = useBookScene(ctx);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [view, setView] = useState<'3d' | '2d'>('3d');
  const step = steps[i];
  useEffect(() => {
    if (!scene || !step) return;
    scene.playStep(step);
  }, [scene, step]);
  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => setI((x) => (x + 1) % steps.length), 4300);
    return () => clearTimeout(id);
  }, [playing, i, steps.length]);
  if (!step) return null;
  return (
    <div className="guide-steps">
      <ol className="step-list">
        {steps.map((s, k) => (
          <li key={s.id + k}>
            <button className={k === i ? 'active' : ''} onClick={() => (setI(k), setPlaying(false))}>
              <span className="num">{k + 1}</span> {s.title}
            </button>
          </li>
        ))}
      </ol>
      <div className="col" style={{ gap: 10, minWidth: 0 }}>
        <div className="row">
          <Seg
            value={view}
            onChange={setView}
            options={[
              { value: '3d', label: '3D animation' },
              { value: '2d', label: 'Diagram' },
            ]}
          />
          <div className="spacer" />
          <button className="btn icon sm" aria-label="Previous step" onClick={() => (setI((i - 1 + steps.length) % steps.length), setPlaying(false))}>
            <ChevronLeft size={14} />
          </button>
          <button className="btn sm" onClick={() => setPlaying(!playing)}>
            {playing ? <Pause size={13} /> : <Play size={13} />} {playing ? 'Pause' : 'Play all'}
          </button>
          <button className="btn icon sm" aria-label="Next step" onClick={() => (setI((i + 1) % steps.length), setPlaying(false))}>
            <ChevronRight size={14} />
          </button>
        </div>
        <canvas ref={canvas} className="guide-canvas" style={{ display: view === '3d' ? 'block' : 'none' }} aria-label={`Animation: ${step.title}`} />
        {view === '2d' && <div className="step-diagram" dangerouslySetInnerHTML={{ __html: stepDiagram(step, ctx.plan, ctx.prod) }} />}
        <div className="card col" style={{ gap: 4 }}>
          <strong>
            {i + 1}. {step.title}
          </strong>
          <span>{step.text}</span>
          {step.tip && <span className="small" style={{ color: 'var(--accent)' }}>{step.tip}</span>}
        </div>
      </div>
    </div>
  );
}
