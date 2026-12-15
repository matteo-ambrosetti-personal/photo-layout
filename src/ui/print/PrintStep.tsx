import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, BookOpen, BookOpenCheck, CheckCircle2, Crosshair, FileImage, FileStack, FileText, Info, RefreshCw, Scissors } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { technique } from '../../model/techniques';
import { isDiy } from '../../model/production';
import { preflight, type Issue } from '../../export/preflight';
import type { ExportKind } from '../../export/exportJob';
import { checkLinks } from '../../files/linker';
import { projectPlan } from '../../guide/samplePlan';
import { guideSteps } from '../../guide/steps';
import { albumPageImages, placeholderPage } from '../../guide/pageImages';
import { Seg } from '../components/common';
import { StepPlayer } from '../guide/StepPlayer';
import { navigate } from '../App';

type Who = 'self' | 'lab';

const FIX_IN_LINKS = /Links|drive not connected|low-res copy/;

/** Step 4: who prints it, what is left to fix, the files to export and how to make the book. */
export function PrintStep() {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const linkStatus = useProjectStore((s) => s.linkStatus);
  const prod = project.production;
  const tech = technique(prod.techniqueId);
  const diy = isDiy(prod);
  const [who, setWho] = useState<Who>(diy ? 'self' : 'lab');
  const [allIssues, setAllIssues] = useState(false);
  const [checking, setChecking] = useState(false);
  const issues = useMemo(() => preflight(project, photos, linkStatus), [project, photos, linkStatus]);
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;
  const shown = allIssues ? issues : issues.slice(0, 6);

  const { plan } = useMemo(() => projectPlan(project), [project]);
  const steps = useMemo(() => (diy ? guideSteps(prod, plan) : []), [diy, prod, plan]);
  const thumbs = useAlbumThumbs(diy && who === 'self', plan);

  const show = (i: Issue) => {
    const ui = useUI.getState();
    if (i.sheetIndex !== undefined) ui.setSheet(i.sheetIndex);
    if (i.frameId && i.regionId) ui.select({ type: 'frame', regionId: i.regionId, frameId: i.frameId });
    else if (i.textId && i.regionId) ui.select({ type: 'text', regionId: i.regionId, textId: i.textId });
    ui.setLayoutView('design');
    navigate(`/p/${project.id}/layout`);
  };

  const sheetName = prod.sheet.presetId ?? `${prod.sheet.widthMm} × ${prod.sheet.heightMm} mm`;
  const summary = diy
    ? `${tech.name}: ${plan.sheets.length} ${sheetName} sheet${plan.sheets.length === 1 ? '' : 's'}, printed on ${prod.sides === 'double' ? 'both sides' : 'one side'}, ${plan.pages} pages.`
    : `${tech.name}: ${project.sheets.length} pages or spreads, printed and bound by the lab.`;

  type Card = { kind: ExportKind; icon: React.ReactNode; title: string; text: string; main?: boolean };
  const cards: Card[] =
    who === 'self'
      ? [
          {
            kind: 'imposed',
            icon: <BookOpenCheck size={18} />,
            title: 'Printed sheets PDF',
            text: `Your pages arranged on the ${sheetName} sheets, with fold and cut marks. Print at 100 %${prod.sides === 'double' ? ', both sides, flipping on the long edge' : ''}.`,
            main: true,
          },
          { kind: 'dummy', icon: <FileStack size={18} />, title: 'Folding dummy', text: 'The same sheets with big page numbers. Print on plain paper and fold it first to check the order.' },
          { kind: 'templates', icon: <Crosshair size={18} />, title: 'Templates and duplex test', text: 'Hole template for the binding, and a test page to line up the front and back on your printer.' },
        ]
      : diy
        ? [
            { kind: 'pages', icon: <Scissors size={18} />, title: 'Pages PDF', text: 'Every page on its own PDF page with bleed: what online printers that bind for you ask for.', main: true },
            { kind: 'imposed', icon: <BookOpenCheck size={18} />, title: 'Printed sheets PDF', text: 'For a print shop that prints your sheets and leaves the folding to you.' },
          ]
        : [
            { kind: 'pdf', icon: <FileText size={18} />, title: 'Spreads PDF', text: 'The album as designed, from the high-res originals, with bleed. The cover goes in its own file.', main: true },
            { kind: 'jpeg', icon: <FileImage size={18} />, title: 'JPEG per page or spread', text: 'High-res JPEG files with an sRGB profile, the format many photo-book labs ask for.' },
            { kind: 'pages', icon: <Scissors size={18} />, title: 'Pages PDF', text: 'Every page on its own PDF page with bleed and trim box.' },
          ];

  return (
    <div className="step-page">
      <div className="step-page-inner wide">
        <div>
          <h2>Print and make</h2>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            {summary}
          </p>
        </div>

        {diy && (
          <section className="print-block">
            <h3>Who prints it?</h3>
            <Seg
              label="Who prints it"
              value={who}
              onChange={setWho}
              options={[
                { value: 'self', label: 'Copy shop or my printer' },
                { value: 'lab', label: 'Online printer or lab' },
              ]}
            />
            <p className="small muted">{who === 'self' ? 'You get the printed sheets and fold, cut and bind them yourself with the steps below.' : 'The printer prints and binds the book from single pages.'}</p>
          </section>
        )}

        <section className="print-block">
          <div className="row">
            <h3 className="grow">Check the album</h3>
            <button
              className="btn sm"
              disabled={checking}
              onClick={async () => {
                setChecking(true);
                try {
                  useProjectStore.getState().setLinkStatus(await checkLinks(Object.values(photos), true));
                } finally {
                  setChecking(false);
                }
              }}
            >
              <RefreshCw size={13} /> {checking ? 'Checking...' : 'Check links now'}
            </button>
          </div>
          <div className="row">
            {errors === 0 && warnings === 0 ? <CheckCircle2 size={18} color="var(--ok)" /> : errors ? <AlertCircle size={18} color="var(--danger)" /> : <AlertTriangle size={18} color="var(--warn)" />}
            <strong>{errors === 0 && warnings === 0 ? 'Ready to print' : [errors && `${errors} to fix before printing`, warnings && `${warnings} to look at`].filter(Boolean).join(', ')}</strong>
          </div>
          {issues.length > 0 && (
            <ul className="checklist" aria-label="Things to check">
              {shown.map((i, n) => (
                <li key={n} className={i.severity}>
                  {i.severity === 'error' ? <AlertCircle size={15} color="var(--danger)" /> : i.severity === 'warning' ? <AlertTriangle size={15} color="var(--warn)" /> : <Info size={15} className="muted" />}
                  <span className="grow small">{i.message}</span>
                  {FIX_IN_LINKS.test(i.message) && (
                    <button className="btn sm" onClick={() => useUI.getState().openDialog('links')}>
                      Fix
                    </button>
                  )}
                  {i.sheetIndex !== undefined && (
                    <button className="btn sm" onClick={() => show(i)}>
                      Show
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {issues.length > shown.length && (
            <button className="btn sm ghost" onClick={() => setAllIssues(true)}>
              Show all {issues.length}
            </button>
          )}
        </section>

        <section className="print-block">
          <h3>Export the files</h3>
          <div className="export-cards">
            {cards.map((c) => (
              <button key={c.kind} className={`export-card ${c.main ? 'main' : ''}`} onClick={() => useUI.getState().openExport(c.kind)}>
                <span className="faint">{c.icon}</span>
                <span className="col" style={{ gap: 2, alignItems: 'flex-start' }}>
                  <strong>{c.title}</strong>
                  <span className="small muted">{c.text}</span>
                </span>
              </button>
            ))}
          </div>
          <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => useUI.getState().openExport('proof')}>
            Proof, layout manifest or backup...
          </button>
        </section>

        {diy && who === 'self' && steps.length > 0 && (
          <section className="print-block">
            <div className="row">
              <h3 className="grow">How to make it</h3>
              <button className="btn sm" onClick={() => navigate(`/p/${project.id}/guide/${tech.id}`)}>
                <BookOpen size={14} /> Open the full guide
              </button>
            </div>
            <StepPlayer steps={steps} plan={plan} thumbs={thumbs} compact />
          </section>
        )}
      </div>
    </div>
  );
}

/** Small pictures of the album's pages for the steps (numbered placeholders until they are drawn). */
function useAlbumThumbs(on: boolean, plan: ReturnType<typeof projectPlan>['plan']): Record<number, string> {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const page = plan.forms.flatMap((f) => f.front).find((s) => s.kind === 'page');
  const placeholders = useMemo(() => {
    const out: Record<number, string> = {};
    for (let n = 1; n <= plan.pages; n++) out[n] = placeholderPage(n, page?.w ?? 140, page?.h ?? 200, project.production.paper.tone).toDataURL('image/png');
    return out;
  }, [plan.pages, page?.w, page?.h, project.production.paper.tone]);
  const [drawn, setDrawn] = useState<Record<number, string> | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const id = window.setTimeout(async () => {
      const imgs = await albumPageImages(project, photos);
      if (!live) return;
      const out: Record<number, string> = {};
      for (const [n, c] of imgs) out[n] = c.toDataURL('image/jpeg', 0.7);
      setDrawn(out);
    }, 400);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [on, project, photos]);
  return useMemo(() => ({ ...placeholders, ...(drawn ?? {}) }), [placeholders, drawn]);
}
