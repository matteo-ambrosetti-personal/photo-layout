import { useMemo, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { Dialog, NumberField, Seg } from '../components/common';
import { FORMAT_PRESETS, makeFormat, mmToUnit, unitToMm, type FormatPreset } from '../../model/formats';
import { createProject, reflowProject } from '../../model/ops';
import type { Binding, TechniqueId, Units } from '../../model/types';
import { FAMILY_LABEL, TECHNIQUES, technique, type Family } from '../../model/techniques';
import { PAPERS, defaultProduction, paperById, withTechnique } from '../../model/production';
import { spreadsForPages } from '../../model/bookPages';
import { db } from '../../db/db';
import { navigate } from '../App';

export function NewProjectDialog({ onClose }: { onClose(): void }) {
  const [name, setName] = useState('My album');
  const [presetId, setPresetId] = useState<string>('sq-30');
  const [custom, setCustom] = useState({ w: 300, h: 300 });
  const [units, setUnits] = useState<Units>('mm');
  const [binding, setBinding] = useState<Binding>('spreads');
  const [count, setCount] = useState(10);
  const [bleed, setBleed] = useState(3);
  const [margin, setMargin] = useState(10);
  const [gap, setGap] = useState(4);
  const [dpi, setDpi] = useState(300);
  const [techniqueId, setTechniqueId] = useState<TechniqueId>('lab');
  const [paperId, setPaperId] = useState('silk-150');
  const [pages, setPages] = useState(24);
  const tech = technique(techniqueId);
  const diy = techniqueId !== 'lab';

  const size = useMemo(() => {
    const p = FORMAT_PRESETS.find((x) => x.id === presetId);
    return p ? { w: p.widthMm, h: p.heightMm } : custom;
  }, [presetId, custom]);

  const create = async () => {
    const preset: FormatPreset | { widthMm: number; heightMm: number } = FORMAT_PRESETS.find((x) => x.id === presetId) ?? { widthMm: custom.w, heightMm: custom.h };
    const format = { ...makeFormat(preset, binding), bleedMm: bleed, marginMm: margin, gapMm: gap, exportDpi: dpi };
    let production = defaultProduction();
    if (diy) {
      production = withTechnique({ ...production, paper: { ...paperById(paperId)! } }, techniqueId);
      if (paperById(paperId)!.sides === 'one') production.sides = 'single';
    }
    const bookPagesWanted = tech.fixedPages ?? pages;
    const sheets = !diy ? count : binding === 'spreads' ? spreadsForPages(bookPagesWanted, production.numbering) : bookPagesWanted;
    const p = createProject(name.trim() || 'Untitled album', format, Math.max(1, sheets));
    p.production = production;
    reflowProject(p);
    p.settings.units = units;
    await db.projects.put({ id: p.id, name: p.name, updatedAt: p.updatedAt, data: p, coverPhotoId: null });
    navigate(`/p/${p.id}/photos`);
  };

  const groups = ['Square', 'Landscape', 'Portrait'] as const;
  return (
    <Dialog
      title="New album"
      icon={<BookOpen size={18} />}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={create}>
            Create album
          </button>
        </>
      }
    >
      <label className="field">
        Name
        <input className="input" value={name} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
      </label>

      <div className="col">
        <div className="row">
          <span className="section-title grow">Page format</span>
          <Seg value={units} onChange={setUnits} options={[{ value: 'mm', label: 'mm' }, { value: 'in', label: 'in' }]} label="Units" />
        </div>
        {groups.map((g) => (
          <div key={g} className="col" style={{ gap: 6 }}>
            <span className="faint small">{g}</span>
            <div className="preset-grid">
              {FORMAT_PRESETS.filter((p) => p.group === g).map((p) => (
                <PresetButton key={p.id} active={presetId === p.id} w={p.widthMm} h={p.heightMm} label={p.name} onClick={() => setPresetId(p.id)} />
              ))}
              {g === 'Portrait' && <PresetButton active={presetId === 'custom'} w={custom.w} h={custom.h} label="Custom size" onClick={() => setPresetId('custom')} />}
            </div>
          </div>
        ))}
        {presetId === 'custom' && (
          <div className="row">
            <NumberField label={`Width (${units})`} value={mmToUnit(custom.w, units)} step={units === 'in' ? 0.25 : 1} min={20} onChange={(v) => setCustom((c) => ({ ...c, w: unitToMm(v, units) }))} />
            <NumberField label={`Height (${units})`} value={mmToUnit(custom.h, units)} step={units === 'in' ? 0.25 : 1} min={20} onChange={(v) => setCustom((c) => ({ ...c, h: unitToMm(v, units) }))} />
          </div>
        )}
      </div>

      <div className="row wrap" style={{ gap: 14, alignItems: 'flex-end' }}>
        <label className="field">
          How will it be made?
          <select className="select" aria-label="How will it be made?" value={techniqueId} onChange={(e) => setTechniqueId(e.target.value as TechniqueId)} style={{ minWidth: 280 }}>
            {(Object.keys(FAMILY_LABEL) as Family[]).map((fam) => (
              <optgroup key={fam} label={FAMILY_LABEL[fam]}>
                {TECHNIQUES.filter((x) => x.family === fam).map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {diy && (
          <label className="field">
            Paper
            <select className="select" aria-label="Paper stock" value={paperId} onChange={(e) => setPaperId(e.target.value)}>
              {PAPERS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                  {x.sides === 'one' ? ' (one side)' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {diy && (
        <p className="small muted" style={{ margin: 0 }}>
          {tech.summary} {tech.sides === 'both' && paperById(paperId)?.sides === 'one' ? 'This paper prints on one side only: leaves will be glued back to back (change it later in Print & bind).' : ''} Sheet size, margins and arrangement are set in Print & bind.
        </p>
      )}

      <div className="row wrap" style={{ gap: 18, alignItems: 'flex-end' }}>
        <div className="field" role="group" aria-label="Binding">
          {diy ? 'Design view' : 'Binding'}
          <Seg
            value={binding}
            onChange={setBinding}
            options={[
              { value: 'spreads', label: diy ? 'Spreads' : 'Layflat spreads', title: 'Design two facing pages at a time' },
              { value: 'single', label: 'Single pages' },
            ]}
          />
        </div>
        {diy ? (
          tech.fixedPages ? (
            <span className="small" style={{ paddingBottom: 6 }}>
              {tech.fixedPages} pages (fixed by the technique)
            </span>
          ) : (
            <NumberField label="Pages" value={pages} min={2} max={400} step={2} onChange={setPages} />
          )
        ) : (
          <NumberField label={binding === 'spreads' ? 'Spreads' : 'Pages'} value={count} min={1} max={200} onChange={setCount} />
        )}
        <span className="muted small" style={{ paddingBottom: 6 }}>
          {!diy && binding === 'spreads' ? `${count * 2} pages, ` : ''}
          spread {Math.round(mmToUnit(size.w * (binding === 'spreads' ? 2 : 1), units) * 10) / 10} × {Math.round(mmToUnit(size.h, units) * 10) / 10} {units}
        </span>
      </div>

      <details>
        <summary className="muted" style={{ cursor: 'pointer' }}>
          Print settings (bleed, margins, resolution)
        </summary>
        <div className="row wrap" style={{ gap: 14, marginTop: 10 }}>
          <NumberField label="Bleed" value={bleed} min={0} max={20} step={0.5} suffix="mm" onChange={setBleed} />
          <NumberField label="Margin" value={margin} min={0} max={60} step={1} suffix="mm" onChange={setMargin} />
          <NumberField label="Gap between photos" value={gap} min={0} max={40} step={0.5} suffix="mm" onChange={setGap} />
          <NumberField label="Export resolution" value={dpi} min={150} max={600} step={10} suffix="dpi" onChange={setDpi} />
        </div>
        <p className="faint small">Most photo-book printers ask for 3 mm bleed and 300 dpi. You can change all of this later, and layouts adapt automatically.</p>
      </details>
    </Dialog>
  );
}

function PresetButton({ active, w, h, label, onClick }: { active: boolean; w: number; h: number; label: string; onClick(): void }) {
  const s = 46 / Math.max(w, h);
  return (
    <button className={`preset ${active ? 'active' : ''}`} onClick={onClick} type="button">
      <div style={{ height: 48, display: 'grid', placeItems: 'center' }}>
        <div className="shape" style={{ width: w * s, height: h * s }} />
      </div>
      <span className="small">{label}</span>
    </button>
  );
}
