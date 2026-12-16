import { useMemo, useState } from 'react';
import { Wand2 } from 'lucide-react';
import { Dialog, Seg } from '../components/common';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { isPicked, photoUsage } from '../../model/ops';
import { autofill, type AutofillOptions } from '../../model/autofill';

export function AutofillDialog({ onClose }: { onClose(): void }) {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const customs = useProjectStore((s) => s.customLayouts);
  const { traySelection, sheetIndex, notify } = useUI.getState();
  const usage = useMemo(() => photoUsage(project), [project]);
  const pickedFree = useMemo(() => Object.values(photos).filter((p) => isPicked(p, usage) && !usage.has(p.id)).length, [photos, usage]);
  const [which, setWhich] = useState<'selected' | 'picked' | 'unused'>(traySelection.length ? 'selected' : pickedFree ? 'picked' : 'unused');
  const [perPage, setPerPage] = useState<AutofillOptions['perPage']>('auto');
  const [from, setFrom] = useState<'current' | 'start'>('current');
  const [createPages, setCreatePages] = useState(true);
  const [bw, setBw] = useState(false);
  const list = useMemo(() => {
    const all = Object.values(photos).sort((a, b) => (a.captureDate ?? 0) - (b.captureDate ?? 0) || a.fileName.localeCompare(b.fileName));
    if (which === 'selected') return all.filter((p) => traySelection.includes(p.id));
    if (which === 'picked') return all.filter((p) => isPicked(p, usage) && !usage.has(p.id));
    return all.filter((p) => !usage.has(p.id));
  }, [photos, which, traySelection, usage]);

  const run = () => {
    let n = 0;
    useProjectStore.getState().update((d) => {
      n = autofill(d, list, { startSheet: from === 'current' ? sheetIndex : 0, perPage, createPages, tone: bw ? 'bw-neutral' : 'colour' }, customs);
    });
    notify(`${n} photo(s) placed. Empty pages were filled; pages with photos were left untouched. Undo is available.`, 'success');
    onClose();
  };

  return (
    <Dialog
      title="Autofill pages"
      icon={<Wand2 size={18} />}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!list.length} onClick={run}>
            Place {list.length} photo(s)
          </button>
        </>
      }
    >
      <p className="muted" style={{ margin: 0 }}>
        Photos are placed in capture-date order. For each empty page the layout whose frames best match the photos' orientation is chosen.
      </p>
      <div className="field" role="group" aria-label="Photos">
        Photos
        <Seg
          value={which}
          onChange={setWhich}
          options={[
            { value: 'selected', label: `Selected in tray (${traySelection.length})` },
            { value: 'picked', label: `Picked, not placed (${pickedFree})` },
            { value: 'unused', label: 'Every photo not placed' },
          ]}
        />
      </div>
      <div className="field" role="group" aria-label="Photos per page">
        Photos per page
        <Seg
          value={String(perPage)}
          onChange={(v) => setPerPage(v === 'auto' ? 'auto' : (Number(v) as AutofillOptions['perPage']))}
          options={[
            { value: 'auto', label: 'Varied' },
            { value: '1', label: '1' },
            { value: '2', label: '2' },
            { value: '3', label: '3' },
            { value: '4', label: '4' },
            { value: '6', label: '6' },
          ]}
        />
      </div>
      <div className="field" role="group" aria-label="Start from">
        Start from
        <Seg
          value={from}
          onChange={setFrom}
          options={[
            { value: 'current', label: 'Current page' },
            { value: 'start', label: 'First page' },
          ]}
        />
      </div>
      <label className="row small">
        <input type="checkbox" checked={createPages} onChange={(e) => setCreatePages(e.target.checked)} /> Add pages when needed
      </label>
      <label className="row small">
        <input type="checkbox" checked={bw} onChange={(e) => setBw(e.target.checked)} /> Place in black & white
      </label>
    </Dialog>
  );
}
