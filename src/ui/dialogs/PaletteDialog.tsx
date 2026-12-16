import { useMemo, useState } from 'react';
import { Palette as PaletteIcon, Pipette, Sparkles } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { PRESETS, STYLES, albumPalette, stylePalette, type Palette, type PaletteGroup, type PaletteStyle } from '../../model/palette';
import { findFrame, forEachPlacement } from '../../model/ops';
import { Dialog, Seg } from '../components/common';
import { canPickFromScreen, coloursFromPhotos, pickFromScreen, sameColour, sheetSamples, type PhotoSample } from '../components/colours';

const GROUPS: PaletteGroup[] = ['Colour', 'Black & white', 'Metallic'];
type Source = 'page' | 'photo' | 'all';

function Strip({ colours, big }: { colours: string[]; big?: boolean }) {
  return (
    <span className={`palette-strip ${big ? 'big' : ''}`} aria-hidden>
      {colours.map((c) => (
        <span key={c} style={{ background: c }} title={c} />
      ))}
    </span>
  );
}

function PaletteButton({ palette, style, active, onClick }: { palette: Palette; style: PaletteStyle; active: boolean; onClick(): void }) {
  return (
    <button type="button" className={`palette-preset ${active ? 'active' : ''}`} aria-pressed={active} aria-label={palette.name} onClick={onClick}>
      <Strip colours={stylePalette(palette.colours, style)} />
      <span className="small">{palette.name}</span>
    </button>
  );
}

/** The album's colours: a preset, colours from the photos or from the screen, in a style. */
export function PaletteDialog({ onClose }: { onClose(): void }) {
  const project = useProjectStore((s) => s.project)!;
  const sheetIndex = useUI((s) => s.sheetIndex);
  const selection = useUI((s) => s.selection);
  const [base, setBase] = useState<Palette>(albumPalette(project));
  const [style, setStyle] = useState<PaletteStyle>('natural');
  const [source, setSource] = useState<Source>('page');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Palette | null>(null);
  const sheet = project.sheets[sheetIndex];
  const selected = selection.type === 'frame' && sheet ? findFrame(project, sheet.id, selection.regionId, selection.frameId)?.placement : null;
  const samples = useMemo((): PhotoSample[] => {
    if (source === 'page') return sheetSamples(sheet);
    if (source === 'photo') return selected ? [{ photoId: selected.photoId, bw: selected.tone !== 'colour' }] : [];
    const all = new Map<string, PhotoSample>();
    forEachPlacement(project, (p) => all.set(p.photoId, { photoId: p.photoId, bw: p.tone !== 'colour' }));
    return [...all.values()];
  }, [source, sheet, selected, project]);
  const result = stylePalette(base.colours, style);
  const styleName = STYLES.find((s) => s.value === style)!.label;

  const fromPhotos = async () => {
    setBusy(true);
    try {
      const colours = await coloursFromPhotos(samples, 7);
      const p = { name: source === 'photo' ? 'From the photo' : 'From your photos', colours };
      setFound(p);
      setBase(p);
    } finally {
      setBusy(false);
    }
  };
  const use = () => {
    useProjectStore.getState().update((d) => void (d.palette = { name: style === 'natural' ? base.name : `${base.name}, ${styleName}`, colours: result }));
    onClose();
  };

  return (
    <Dialog
      title="Album colours"
      icon={<PaletteIcon size={18} />}
      onClose={onClose}
      wide
      footer={
        <>
          <span className="grow faint small">Every colour field offers these colours. Colours already on the pages stay as they are.</span>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!result.length} onClick={use}>
            Use these colours
          </button>
        </>
      }
    >
      <section className="palette-result">
        <div className="row wrap" style={{ gap: 10 }}>
          <strong className="grow">
            {base.name}
            {style !== 'natural' && `, ${styleName}`}
          </strong>
          <Seg value={style} onChange={setStyle} label="Style" options={STYLES.map((s) => ({ value: s.value, label: s.label, title: s.title }))} />
        </div>
        <div className="palette-chosen" role="list" aria-label="Chosen colours">
          {result.map((c) => (
            <span key={c} role="listitem" className="palette-chip" style={{ background: c }} title={c} aria-label={c} />
          ))}
        </div>
      </section>

      <section className="palette-section">
        <h3>From your photos</h3>
        <div className="row wrap" style={{ gap: 8 }}>
          <Seg
            value={source}
            onChange={setSource}
            label="Photos to use"
            options={[
              { value: 'page', label: 'This page' },
              { value: 'photo', label: 'Selected photo' },
              { value: 'all', label: 'Every placed photo' },
            ]}
          />
          <button className="btn sm" disabled={busy || !samples.length} onClick={fromPhotos}>
            <Sparkles size={13} /> {busy ? 'Reading the photos…' : 'Get colours'}
          </button>
          {canPickFromScreen() && (
            <button
              className="btn sm"
              title="Click any spot on the screen, a photo included, to add its colour"
              onClick={async () => {
                const c = await pickFromScreen();
                if (c) setBase((b) => ({ name: b.name, colours: [...b.colours.filter((x) => !sameColour(x, c)), c] }));
              }}
            >
              <Pipette size={13} /> Add a colour from the screen
            </button>
          )}
        </div>
        {!samples.length && <span className="faint small">{source === 'photo' ? 'Select a photo on the page first.' : source === 'page' ? 'No photos on this page yet.' : 'No photos placed yet.'}</span>}
        {found && (
          <div className="palette-presets">
            <PaletteButton palette={found} style={style} active={base === found} onClick={() => setBase(found)} />
          </div>
        )}
      </section>

      {GROUPS.map((g) => (
        <section key={g} className="palette-section">
          <h3>{g}</h3>
          <div className="palette-presets">
            {PRESETS.filter((p) => p.group === g).map(({ palette }) => (
              <PaletteButton key={palette.name} palette={palette} style={style} active={base.name === palette.name && base.colours.join() === palette.colours.join()} onClick={() => setBase(palette)} />
            ))}
          </div>
        </section>
      ))}
    </Dialog>
  );
}
