import { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, ListChecks, RefreshCw } from 'lucide-react';
import { Dialog } from '../components/common';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { preflight, type Issue } from '../../export/preflight';
import { checkLinks } from '../../files/linker';

export function PreflightDialog({ onClose, onExport }: { onClose(): void; onExport?(): void }) {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const linkStatus = useProjectStore((s) => s.linkStatus);
  const [checking, setChecking] = useState(false);
  const issues = useMemo(() => preflight(project, photos, linkStatus), [project, photos, linkStatus]);
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;

  const go = (i: Issue) => {
    const ui = useUI.getState();
    if (i.sheetIndex !== undefined) ui.setSheet(i.sheetIndex);
    if (i.frameId && i.regionId) ui.select({ type: 'frame', regionId: i.regionId, frameId: i.frameId });
    else if (i.textId && i.regionId) ui.select({ type: 'text', regionId: i.regionId, textId: i.textId });
    onClose();
  };

  return (
    <Dialog
      title="Preflight"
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
            Close
          </button>
          {onExport && (
            <button className="btn primary" onClick={onExport}>
              Continue to export
            </button>
          )}
        </>
      }
    >
      <div className="row">
        {errors === 0 && warnings === 0 ? <CheckCircle2 color="var(--ok)" /> : errors ? <AlertCircle color="var(--danger)" /> : <AlertTriangle color="var(--warn)" />}
        <strong>{errors === 0 && warnings === 0 ? 'Ready to print' : `${errors} error(s), ${warnings} warning(s)`}</strong>
      </div>
      <div className="issue-list">
        {issues.length === 0 && <span className="muted">No issues found.</span>}
        {issues.map((i, n) => (
          <div key={n} className="issue">
            {i.severity === 'error' ? <AlertCircle size={16} color="var(--danger)" /> : i.severity === 'warning' ? <AlertTriangle size={16} color="var(--warn)" /> : <Info size={16} className="muted" />}
            <span className="grow small">{i.message}</span>
            {i.sheetIndex !== undefined && (
              <button className="btn sm" onClick={() => go(i)}>
                Show
              </button>
            )}
          </div>
        ))}
      </div>
    </Dialog>
  );
}
