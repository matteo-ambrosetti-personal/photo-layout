import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { BookOpen, BookOpenCheck, ChevronRight, Crosshair, FileImage, FileOutput, FileStack, FileText, Package, Scissors, Table } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { technique } from '../../model/techniques';
import { isDiy } from '../../model/production';
import { usePreflight } from '../usePreflight';
import type { ExportKind } from '../../export/exportJob';
import { projectPlan } from '../../guide/samplePlan';
import { guideSteps } from '../../guide/steps';
import { albumPageImages, placeholderPage } from '../../guide/pageImages';
import { StepPlayer } from '../guide/StepPlayer';
import { CheckIcon, checkSummary } from '../dialogs/PreflightDialog';
import { navigate } from '../App';

type Kind = ExportKind | 'archive';
type Card = { kind: Kind; icon: React.ReactNode; title: string; text: string };

/** Exports that print the photos: an error found by the check would show in them. */
const PRINTS_PHOTOS: Kind[] = ['imposed', 'pages', 'pdf', 'jpeg'];

/** Step 4: the files to export first, a one-line check that opens when something is wrong, and how to make the book. */
export function PrintStep() {
  const project = useProjectStore((s) => s.project)!;
  const prod = project.production;
  const tech = technique(prod.techniqueId);
  const diy = isDiy(prod);
  const issues = usePreflight();
  const { errors, warnings, text } = checkSummary(issues);

  const { plan } = useMemo(() => projectPlan(project), [project]);
  const steps = useMemo(() => (diy ? guideSteps(prod, plan) : []), [diy, prod, plan]);
  const thumbs = useAlbumThumbs(diy, plan);

  // Something would print wrong: say so as the step opens (once per visit, before it is drawn).
  useLayoutEffect(() => {
    if (errors) useUI.getState().openChecks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Opens the export, after the check when it found something that would print wrong. */
  const exportFile = (kind: Kind) => {
    if (errors && PRINTS_PHOTOS.includes(kind)) useUI.getState().openChecks(kind);
    else useUI.getState().openExport(kind);
  };

  const sheetName = prod.sheet.presetId ?? `${prod.sheet.widthMm} × ${prod.sheet.heightMm} mm`;
  const summary = diy
    ? `${tech.name}: ${plan.sheets.length} ${sheetName} sheet${plan.sheets.length === 1 ? '' : 's'}, printed on ${prod.sides === 'double' ? 'both sides' : 'one side'}, ${plan.pages} pages.`
    : `${tech.name}: ${project.sheets.length} pages or spreads, printed and bound by the lab.`;

  const tests = [plan.doubleSided ? 'a test to line up the front and back on your printer' : 'a test page for your printer', tech.holes === 'fold-stations' ? 'the punching template for the sewing stations' : tech.holes === 'edge' ? 'the hole template for the binding' : '', tech.structure === 'zine-grid' ? 'the page shift test sheet' : ''].filter(Boolean);
  const scaled = prod.scale !== 1 ? ` The pages are scaled to ${Math.round(prod.scale * 100)} %.` : '';
  const main: Card[] = diy
    ? [
        {
          kind: 'imposed',
          icon: <BookOpenCheck size={20} />,
          title: 'Printed sheets PDF',
          text: `Your pages arranged on the ${sheetName} sheets, with fold and cut marks. Print at actual size (100 %)${plan.flip ? (prod.duplex === 'manual' ? ', the fronts first, then the backs' : `, on both sides, flipping on the ${plan.flip} edge`) : ''}.${scaled}`,
        },
        { kind: 'dummy', icon: <FileStack size={18} />, title: 'Folding dummy', text: 'The same sheets with big page numbers. Print on plain paper and fold it first to check the order.' },
        { kind: 'templates', icon: <Crosshair size={18} />, title: 'Test sheets', text: `${tests.join(', ').replace(/^./, (c) => c.toUpperCase())}.` },
      ]
    : [
        { kind: 'pdf', icon: <FileText size={20} />, title: 'Spreads PDF', text: 'The album as designed, from the high-res originals, with bleed. The cover goes in its own file.' },
        { kind: 'jpeg', icon: <FileImage size={18} />, title: 'JPEG per page or spread', text: 'High-res JPEG files with an sRGB profile, the format many photo-book labs ask for.' },
      ];
  const other: Card[] = [
    { kind: 'pages', icon: <Scissors size={16} />, title: 'Pages PDF', text: diy ? 'One page per PDF page with bleed, for an online printer that prints and binds for you.' : 'Every page on its own PDF page with bleed and trim box.' },
    ...(diy
      ? [
          { kind: 'pdf' as const, icon: <FileText size={16} />, title: 'Spreads PDF', text: 'The album as designed, page by page or in spreads, with bleed.' },
          { kind: 'jpeg' as const, icon: <FileImage size={16} />, title: 'JPEG per page or spread', text: 'High-res JPEG files with an sRGB profile.' },
        ]
      : []),
    { kind: 'proof', icon: <FileOutput size={16} />, title: 'Proof PDF', text: 'A small PDF from the preview copies, to share for approval.' },
    { kind: 'manifest', icon: <Table size={16} />, title: 'Layout manifest', text: 'Every frame in JSON and CSV: position, original file, crop.' },
    { kind: 'archive', icon: <Package size={16} />, title: 'Project backup', text: 'The whole album in one .album file, to keep or open on another computer.' },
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

        <section className="print-block" aria-label="Export the files">
          <h3>Export the files</h3>
          <div className="export-cards">
            {main.map((c, n) => (
              <button key={c.kind} className={`export-card ${n === 0 ? 'main' : ''}`} onClick={() => exportFile(c.kind)}>
                <span className="export-icon">{c.icon}</span>
                <span className="col" style={{ gap: 2, alignItems: 'flex-start' }}>
                  <strong>{c.title}</strong>
                  <span className="small muted">{c.text}</span>
                </span>
              </button>
            ))}
          </div>
          <div className={`check-line ${errors ? 'error' : warnings ? 'warning' : 'ok'}`} role="status">
            <CheckIcon errors={errors} warnings={warnings} size={16} />
            <span className="grow small">
              <strong>{text}</strong>
              {errors > 0 && ': the files would show the problems.'}
            </span>
            {issues.length > 0 && (
              <button className="btn sm" onClick={() => useUI.getState().openChecks()}>
                Review <ChevronRight size={13} />
              </button>
            )}
          </div>
          <details className="other-files">
            <summary>Other files</summary>
            <div className="other-file-list">
              {other.map((c) => (
                <button key={c.kind} className="other-file" onClick={() => exportFile(c.kind)}>
                  <span className="faint">{c.icon}</span>
                  <span className="col" style={{ gap: 1, alignItems: 'flex-start' }}>
                    <strong>{c.title}</strong>
                    <span className="small muted">{c.text}</span>
                  </span>
                </button>
              ))}
            </div>
          </details>
        </section>

        {diy && steps.length > 0 && (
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
