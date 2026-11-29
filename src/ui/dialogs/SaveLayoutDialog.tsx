import { useState } from 'react';
import { Save, Trash2 } from 'lucide-react';
import { Dialog } from '../components/common';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { db } from '../../db/db';
import { uid } from '../../model/ops';

export function SaveLayoutDialog({ onClose }: { onClose(): void }) {
  const project = useProjectStore((s) => s.project)!;
  const customs = useProjectStore((s) => s.customLayouts);
  const { sheetIndex, selection, notify } = useUI.getState();
  const sheet = project.sheets[sheetIndex];
  const region = sheet.regions.find((r) => selection.type !== 'none' && r.id === selection.regionId) ?? sheet.regions[0];
  const [name, setName] = useState(`My layout (${region.frames.length})`);

  const save = async () => {
    const scope = region.side === 'full' && project.format.binding === 'spreads' ? 'spread' : 'page';
    const id = uid();
    await db.layouts.put({ id, name: name.trim() || 'My layout', scope, rects: region.frames.map((f) => ({ ...f.rect })), createdAt: Date.now() });
    await useProjectStore.getState().reloadCustomLayouts();
    useProjectStore.getState().update((d) => {
      const r = d.sheets[sheetIndex].regions.find((x) => x.id === region.id);
      if (r) r.templateId = `custom:${id}`;
    });
    notify('Layout saved. It is available in every album.', 'success');
    onClose();
  };

  return (
    <Dialog
      title="Save layout"
      icon={<Save size={18} />}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={!region.frames.length}>
            Save
          </button>
        </>
      }
    >
      <label className="field">
        Name
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
      </label>
      <span className="muted small">Saves the {region.frames.length} frame(s) of the selected page as a reusable layout.</span>
      {customs.length > 0 && (
        <div className="col" style={{ gap: 4 }}>
          <span className="section-title">Saved layouts</span>
          {customs.map((c) => (
            <div key={c.id} className="row">
              <span className="grow">
                {c.name} <span className="faint small">({c.rects.length} frames, {c.scope})</span>
              </span>
              <button
                className="btn icon sm ghost danger"
                aria-label={`Delete ${c.name}`}
                onClick={async () => {
                  await db.layouts.delete(c.id);
                  await useProjectStore.getState().reloadCustomLayouts();
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
