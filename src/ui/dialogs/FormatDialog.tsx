import { useState } from 'react';
import { Ruler } from 'lucide-react';
import { Dialog, NumberField, Seg } from '../components/common';
import { useProjectStore } from '../../store/projectStore';
import { FORMAT_PRESETS, mmToUnit, unitToMm } from '../../model/formats';
import { setFormat } from '../../model/ops';
import type { AlbumFormat } from '../../model/types';

export function FormatDialog({ onClose }: { onClose(): void }) {
  const project = useProjectStore((s) => s.project)!;
  const customs = useProjectStore((s) => s.customLayouts);
  const [f, setF] = useState<AlbumFormat>(project.format);
  const [units, setUnits] = useState(project.settings.units);
  const set = (patch: Partial<AlbumFormat>) => setF((x) => ({ ...x, ...patch }));

  const apply = () => {
    useProjectStore.getState().update((d) => {
      setFormat(d, f, customs);
      d.settings.units = units;
    });
    onClose();
  };

  const presetValue = FORMAT_PRESETS.some((p) => p.id === f.presetId) ? f.presetId! : 'custom';
  return (
    <Dialog
      title="Album format"
      icon={<Ruler size={18} />}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={apply}>
            Apply
          </button>
        </>
      }
    >
      <div className="row wrap" style={{ alignItems: 'flex-end' }}>
        <label className="field grow">
          Page size
          <select
            className="select"
            value={presetValue}
            onChange={(e) => {
              const p = FORMAT_PRESETS.find((x) => x.id === e.target.value);
              if (p) set({ presetId: p.id, widthMm: p.widthMm, heightMm: p.heightMm });
              else set({ presetId: null });
            }}
          >
            {FORMAT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.group}: {p.name}
              </option>
            ))}
            <option value="custom">Custom</option>
          </select>
        </label>
        <Seg value={units} onChange={setUnits} options={[{ value: 'mm', label: 'mm' }, { value: 'in', label: 'in' }]} label="Units" />
      </div>
      <div className="row wrap">
        <NumberField label={`Page width (${units})`} value={mmToUnit(f.widthMm, units)} step={units === 'in' ? 0.25 : 1} min={20} onChange={(v) => set({ widthMm: unitToMm(v, units), presetId: null })} />
        <NumberField label={`Page height (${units})`} value={mmToUnit(f.heightMm, units)} step={units === 'in' ? 0.25 : 1} min={20} onChange={(v) => set({ heightMm: unitToMm(v, units), presetId: null })} />
      </div>
      <p className="faint small" style={{ margin: 0 }}>
        Binding: {f.binding === 'spreads' ? 'layflat spreads' : 'single pages'} (fixed for this album; duplicate the album from the dashboard to try another binding). Layouts reflow automatically and crops keep their centre point.
      </p>
      <div className="row wrap">
        <NumberField label="Bleed" value={f.bleedMm} min={0} max={20} step={0.5} suffix="mm" onChange={(v) => set({ bleedMm: v })} />
        <NumberField label="Safe area" value={f.safeMm} min={0} max={30} step={0.5} suffix="mm" onChange={(v) => set({ safeMm: v })} />
        <NumberField label="Margin" value={f.marginMm} min={0} max={60} step={0.5} suffix="mm" onChange={(v) => set({ marginMm: v })} />
        <NumberField label="Gap" value={f.gapMm} min={0} max={40} step={0.5} suffix="mm" onChange={(v) => set({ gapMm: v })} />
      </div>
      <div className="row wrap">
        <NumberField label="Export resolution" value={f.exportDpi} min={150} max={600} step={10} suffix="dpi" onChange={(v) => set({ exportDpi: v })} />
        <NumberField label="Cover spine width" value={f.spineMm} min={0} max={80} step={0.5} suffix="mm" onChange={(v) => set({ spineMm: v })} />
      </div>
      <p className="faint small" style={{ margin: 0 }}>Ask your printer for the spine width: it depends on the page count and paper.</p>
    </Dialog>
  );
}
