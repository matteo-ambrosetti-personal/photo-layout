import { useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, ListChecks, RefreshCw } from 'lucide-react';
import { Dialog } from '../components/common';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import type { Issue } from '../../export/preflight';
import type { ExportKind } from '../../export/exportJob';
import { usePreflight } from '../usePreflight';
import { checkLinks } from '../../files/linker';
import { navigate } from '../App';

const FIX_IN_LINKS = /Links|drive not connected|low-res copy/;

/** "2 to fix, 3 to look at", or "Ready to print". */
export function checkSummary(issues: Issue[]): { errors: number; warnings: number; text: string } {
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;
  const text = errors === 0 && warnings === 0 ? 'Ready to print' : [errors && `${errors} to fix before printing`, warnings && `${warnings} to look at`].filter(Boolean).join(', ');
  return { errors, warnings, text };
}

export function CheckIcon({ errors, warnings, size = 18 }: { errors: number; warnings: number; size?: number }) {
  return errors ? <AlertCircle size={size} color="var(--danger)" /> : warnings ? <AlertTriangle size={size} color="var(--warn)" /> : <CheckCircle2 size={size} color="var(--ok)" />;
}

/**
 * The album check: what would print wrong, each with Show (the page in Layout) or Fix
 * (Links, or the Book step for paper and printing). Opened by an export, it offers "Export anyway".
 */
export function PreflightDialog({ onClose, exportKind }: { onClose(): void; exportKind?: ExportKind | 'archive' | null }) {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const [checking, setChecking] = useState(false);
  const issues = usePreflight();
  const { errors, warnings, text } = checkSummary(issues);

  const show = (i: Issue) => {
    const ui = useUI.getState();
    if (i.sheetIndex !== undefined) ui.setSheet(i.sheetIndex);
    if (i.frameId && i.regionId) ui.select({ type: 'frame', regionId: i.regionId, frameId: i.frameId });
    else if (i.textId && i.regionId) ui.select({ type: 'text', regionId: i.regionId, textId: i.textId });
    ui.setLayoutView('design');
    onClose();
    navigate(`/p/${project.id}/layout`);
  };
  const fix = (i: Issue): (() => void) | null => {
    if (FIX_IN_LINKS.test(i.message)) return () => useUI.getState().openDialog('links');
    if (i.sheetIndex === undefined)
      return () => {
        onClose();
        navigate(`/p/${project.id}/book`);
      };
    return null;
  };

  return (
    <Dialog
      title="Check the album"
      icon={<ListChecks size={18} />}
      onClose={onClose}
      wide
      footer={
        <>
          <button
            className="btn"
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
            <RefreshCw size={14} /> {checking ? 'Checking...' : 'Check links now'}
          </button>
          <div className="spacer" />
          <button className="btn" onClick={onClose}>
            {exportKind ? 'Cancel' : 'Close'}
          </button>
          {exportKind && (
            <button className="btn primary" onClick={() => useUI.getState().openExport(exportKind)}>
              {errors ? 'Export anyway' : 'Export'}
            </button>
          )}
        </>
      }
    >
      <div className="row">
        <CheckIcon errors={errors} warnings={warnings} />
        <strong>{text}</strong>
      </div>
      {errors > 0 && <p className="small muted check-lead">{exportKind ? 'These would print wrong. Fix them first, or export anyway.' : 'Fix these before you print. Show opens the page in Layout.'}</p>}
      <div className="issue-list" aria-label="Things to check">
        {issues.length === 0 && <span className="muted">Nothing to fix.</span>}
        {issues.map((i, n) => {
          const doFix = fix(i);
          return (
            <div key={n} className={`issue ${i.severity}`}>
              {i.severity === 'error' ? <AlertCircle size={16} color="var(--danger)" /> : i.severity === 'warning' ? <AlertTriangle size={16} color="var(--warn)" /> : <Info size={16} className="muted" />}
              <span className="grow small">{i.message}</span>
              {doFix && (
                <button className="btn sm" onClick={doFix}>
                  Fix
                </button>
              )}
              {i.sheetIndex !== undefined && (
                <button className="btn sm" onClick={() => show(i)}>
                  Show
                </button>
              )}
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}
