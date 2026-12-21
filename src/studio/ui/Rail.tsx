import { Minus, PaintBucket, Plus, StickyNote } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PAPERS, sheetSize } from '../book';
import { borderMm } from '../pageArt';
import { creepOf } from '../thickness';
import type { Design } from '../types';
import { usePlan, useStudio, useStudioState } from './context';
import { IconButton, Range, Segments, Swatches } from './controls';
import { Border, FoldBack, FoldFront, Poster, Thickness } from './glyphs';
import { SheetDrawing } from './SheetDrawing';
import { tip } from './Tip';

type Panel = 'paper' | 'pages' | 'border' | 'colour' | 'thickness';

/** Everything that shapes the whole book, as a narrow column of symbols. */
export function Rail() {
  const studio = useStudio();
  const doc = useStudioState((s) => s.doc);
  const { design, page } = usePlan();
  const [open, setOpen] = useState<Panel | null>(null);
  const ref = useRef<HTMLElement>(null);
  const { min, max, step } = design.pages;
  const paper = PAPERS.find((p) => p.id === doc.paper) ?? PAPERS[0];
  const { noun } = studio.kind;

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(null);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  const edit = (patch: Partial<typeof doc>, group?: string) => studio.edit((d) => ({ ...d, ...patch }), group);
  const opener = (id: Panel, label: string, what: string, icon: ReactNode) => (
    <button type="button" className="icon" aria-label={label} aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)} {...tip(label, what)}>
      {icon}
    </button>
  );

  return (
    <nav className="rail" ref={ref} aria-label={`The ${noun}`}>
      <div className="rail-list">
        <div className="designs" role="radiogroup" aria-label="Design">
          {studio.kind.designs.map((d) => (
            <DesignOption key={d.id} design={d} checked={d === design} />
          ))}
        </div>
        <hr />
        {opener('paper', 'Paper size', 'The paper in your printer', <span className="paper-name">{paper.name}</span>)}
        {min !== max && opener('pages', 'Number of pages', `Goes up in steps of ${step}`, <span className="count">{doc.count}</span>)}
        {opener('border', 'Border', 'The empty edge around your photos', <Border />)}
        {opener(
          'colour',
          'Background colour',
          'For every page. A page can also have its own.',
          <span className="bucket">
            <PaintBucket />
            <i style={{ background: doc.background }} />
          </span>,
        )}
        {design.folds && opener('thickness', 'Paper thickness', 'Moves the pictures to make up for the folds', <Thickness />)}
        <hr />
        <IconButton icon={FoldFront} label="Folding lines on the front" what="Prints thin dashed lines where to fold" pressed={doc.foldFront} onClick={() => edit({ foldFront: !doc.foldFront })} />
        <IconButton icon={FoldBack} label="Folding lines on the back" what="Prints them behind the pages. Needs printing on both sides." pressed={doc.foldBack} onClick={() => edit({ foldBack: !doc.foldBack })} />
        {design.posterBack && <IconButton icon={Poster} label="Poster on the back" what={`One large photo, seen when the ${noun} is unfolded`} pressed={doc.poster} onClick={() => studio.setPoster(!doc.poster)} />}
      </div>

      {open && (
        <div className="flyout" role="group" aria-label={{ paper: 'Paper size', pages: 'Number of pages', border: 'Border', colour: 'Background colour', thickness: 'Paper thickness' }[open]}>
          {open === 'paper' && <Segments label="Paper size" value={doc.paper} options={PAPERS.map((p) => ({ value: p.id, label: p.name }))} onChange={(v) => edit({ paper: v })} />}
          {open === 'pages' && (
            <div className="stepper">
              <IconButton icon={Minus} label={`${step} fewer pages`} disabled={doc.count <= min} onClick={() => studio.setCount(doc.count - step)} />
              <output aria-label="Pages">{doc.count}</output>
              <IconButton icon={Plus} label={`${step} more pages`} disabled={doc.count >= max} onClick={() => studio.setCount(doc.count + step)} />
            </div>
          )}
          {open === 'border' && (
            <>
              <Range label="Border" value={doc.border} min={0} max={30} step={0.5} unit="%" onChange={(border) => edit({ border }, 'border')} />
              <p className="hint">
                {borderMm(doc.border, page).toFixed(1)} mm{borderMm(doc.border, page) < 4 && '. Most home printers leave about 4 mm white at the edge of the sheet.'}
              </p>
            </>
          )}
          {open === 'colour' && <Swatches label="Background" value={doc.background} onChange={(c, group) => edit({ background: c ?? '#ffffff' }, group)} />}
          {open === 'thickness' && <ThicknessPanel design={design} />}
        </div>
      )}
    </nav>
  );
}

function ThicknessPanel({ design }: { design: Design }) {
  const studio = useStudio();
  const doc = useStudioState((s) => s.doc);
  const creep = creepOf(design, doc);
  const trimmed = design.folds?.(doc.count).trimmed;
  return (
    <>
      <NestDrawing layers={Math.min(6, Math.max(2, doc.count / 4))} corrected={doc.compensate} />
      <Range label="Paper thickness" icon={StickyNote} value={doc.paperMm} min={0.05} max={0.5} step={0.01} unit="mm" onChange={(paperMm) => studio.edit((d) => ({ ...d, paperMm }), 'paper')} />
      <p className="hint">
        About {Math.round((doc.paperMm * 800) / 10) * 10} g/m² for plain paper. Inner pages {trimmed ? `stick out ${creep.toFixed(1)} mm` : `sit up to ${creep.toFixed(1)} mm off`}.
      </p>
      <label className="toggle">
        <input type="checkbox" role="switch" checked={doc.compensate} onChange={(e) => studio.edit((d) => ({ ...d, compensate: e.target.checked }))} />
        <span>Move pictures to match</span>
      </label>
    </>
  );
}

/** Folded sheets from the end, with a dot for the middle of each picture: in line once corrected. */
function NestDrawing({ layers, corrected }: { layers: number; corrected: boolean }) {
  const gap = 5;
  const mid = 40;
  return (
    <svg className="nest" viewBox="0 0 200 80" aria-hidden>
      {Array.from({ length: layers }, (_, i) => {
        const r = (layers - i) * gap;
        const end = 172 - (Math.PI / 2) * r + 6;
        const dot = corrected ? 96 : 122 - (Math.PI / 2) * r;
        return (
          <g key={i}>
            <path className="nest-sheet" d={`M${end} ${mid - r}H40a${r} ${r} 0 0 0 0 ${2 * r}H${end}`} />
            <path className="nest-picture" d={`M${dot - 26} ${mid - r}h52`} />
          </g>
        );
      })}
    </svg>
  );
}

function DesignOption({ design, checked }: { design: Design; checked: boolean }) {
  const { setDesign } = useStudio();
  const sheet = sheetSize(design, 'a4');
  const side = useMemo(() => design.sheets(sheet, design.pages.start)[0].front, [design, sheet]);
  const { min, max } = design.pages;
  return (
    <label className="design" {...tip(design.name, design.summary)}>
      <input type="radio" name="design" aria-label={design.name} checked={checked} onChange={() => setDesign(design.id)} />
      <SheetDrawing side={side} sheet={sheet} bare />
      <span>{min === max ? min : `${min}+`}</span>
    </label>
  );
}
