import { useEffect, useState } from 'react';
import { NumberField, Seg } from '../components/common';
import { useProjectStore } from '../../store/projectStore';
import { mmToUnit, unitToMm } from '../../model/formats';
import { setFormat, setSpacing } from '../../model/ops';
import { isDiy } from '../../model/production';
import type { AlbumFormat } from '../../model/types';
import { Lit, type Part } from './PrintSettings';

/** A slider with the exact value next to it: dragging is one step to undo. */
function SliderField({ label, value, min, max, step, unit, onChange, hint }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange(v: number): void; hint?: string }) {
  const { beginGesture, endGesture } = useProjectStore.getState();
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(Math.round(value * 100) / 100)), [value]);
  const commit = () => {
    const v = Number(text);
    if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
    else setText(String(value));
  };
  return (
    <div className="slider-field">
      <span className="label">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, value)}
        aria-label={label}
        onPointerDown={beginGesture}
        onPointerUp={endGesture}
        onKeyDown={beginGesture}
        onKeyUp={endGesture}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="row" style={{ gap: 4 }}>
        <input
          className="input num"
          type="number"
          step={step}
          min={min}
          max={max}
          value={text}
          aria-label={`${label} (${unit})`}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        <span className="faint small">{unit}</span>
      </span>
      {hint && <span className="faint small slider-hint">{hint}</span>}
    </div>
  );
}

/**
 * Step 2, section "Margins and bleed": the space around and between the photos, the bleed
 * past the trim and the safe area, applied to the whole book as they are moved. A page can
 * still have its own margin and gap in Layout.
 */
export function SizeSettings({ onHighlight }: { onHighlight(p: Part): void }) {
  const project = useProjectStore((s) => s.project)!;
  const customs = useProjectStore((s) => s.customLayouts);
  const f = project.format;
  const units = project.settings.units;
  const u = (mm: number) => Math.round(mmToUnit(mm, units) * 100) / 100;
  const step = units === 'in' ? 0.02 : 0.5;
  const update = useProjectStore.getState().update;
  const spacing = (v: { margin?: number; gap?: number }) => update((d) => setSpacing(d, { sheetIndex: 0, regionId: '' }, 'book', v, customs));
  const format = (patch: Partial<AlbumFormat>) => update((d) => setFormat(d, { ...d.format, ...patch }, customs));
  const own = project.sheets.reduce((n, s) => n + s.regions.filter((r) => r.marginMm !== null || r.gapMm !== null).length, 0);
  const hasCover = project.sheets.some((s) => s.kind === 'cover');

  return (
    <div className="size-settings">
      <div className="row wrap">
        <span className="small muted">Units</span>
        <Seg
          value={units}
          onChange={(v) => update((d) => void (d.settings.units = v), { history: false })}
          label="Units"
          options={[
            { value: 'mm', label: 'mm' },
            { value: 'in', label: 'inches' },
          ]}
        />
      </div>
      <div className="ss-grid">
        <Lit part="margin" on={onHighlight}>
          <SliderField label="Margin" value={u(f.marginMm)} min={0} max={u(60)} step={step} unit={units} onChange={(v) => spacing({ margin: unitToMm(v, units) })} hint="Space between the photos and the page edge." />
        </Lit>
        <Lit part="gap" on={onHighlight}>
          <SliderField label="Gap" value={u(f.gapMm)} min={0} max={u(40)} step={step} unit={units} onChange={(v) => spacing({ gap: unitToMm(v, units) })} hint="Space between photos on the same page." />
        </Lit>
        <Lit part="bleed" on={onHighlight}>
          <SliderField
            label="Bleed"
            value={u(f.bleedMm)}
            min={0}
            max={u(10)}
            step={step}
            unit={units}
            onChange={(v) => format({ bleedMm: unitToMm(v, units) })}
            hint={isDiy(project.production) ? 'Photo printed past the trim, so cutting a little off never leaves a white edge.' : 'Labs usually ask for 3 mm.'}
          />
        </Lit>
        <Lit part="safe" on={onHighlight}>
          <SliderField label="Safe area" value={u(f.safeMm)} min={0} max={u(30)} step={step} unit={units} onChange={(v) => format({ safeMm: unitToMm(v, units) })} hint="Keep faces and text inside it: the dashed line in Layout." />
        </Lit>
      </div>
      {own > 0 && <p className="faint small">{own === 1 ? '1 page has' : `${own} pages have`} their own margin or gap from Layout; moving these sliders sets every page to the book's.</p>}
      <div className="row wrap">
        <NumberField label="Export resolution" value={f.exportDpi} min={150} max={600} step={10} suffix="dpi" onChange={(v) => format({ exportDpi: v })} />
        {hasCover && <NumberField label="Cover spine width" value={f.spineMm} min={0} max={80} step={0.5} suffix="mm" onChange={(v) => format({ spineMm: v })} />}
      </div>
      {hasCover && (
        <p className="faint small">{project.production.autoSpine && isDiy(project.production) ? 'The spine follows the pages and paper (see Printing, Binding).' : 'Ask your printer for the spine width: it depends on the page count and paper.'}</p>
      )}
    </div>
  );
}
