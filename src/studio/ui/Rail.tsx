import { BookCopy, Columns3, Frame, Hash, Minus, PaintBucket, Plus, StickyNote } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PAPERS, sheetSize } from '../book';
import { partMm } from '../pageArt';
import { creepOf } from '../thickness';
import type { Design, Numbers } from '../types';
import { usePlan, useStudio, useStudioState } from './context';
import { IconButton, Range, Segments, Swatches } from './controls';
import { Border, FoldBack, FoldBoth, FoldFront, FoldNone, NumberOff, NumberOnPage, NumberOnPhoto, Poster, ShiftArrow, Thickness } from './glyphs';
import { SheetDrawing } from './SheetDrawing';
import { tip } from './Tip';

type Panel = 'design' | 'paper' | 'pages' | 'border' | 'colour' | 'numbers' | 'thickness' | 'folds';
type Folds = 'none' | 'front' | 'back' | 'both';

/** Everything that shapes the whole book, as a narrow column of symbols. */
export function Rail() {
  const studio = useStudio();
  const doc = useStudioState((s) => s.doc);
  const { design, page } = usePlan();
  const [opened, setOpened] = useState<{ id: Panel; label: string; by: HTMLElement } | null>(null);
  const open = opened?.id;
  const ref = useRef<HTMLElement>(null);
  const flyout = useRef<HTMLDivElement>(null);

  // Beside the button it comes from, moved up only as far as it needs to stay on the screen.
  useLayoutEffect(() => {
    const f = flyout.current;
    if (!opened || !f || !ref.current) return;
    const top = ref.current.getBoundingClientRect().top;
    const by = opened.by.getBoundingClientRect();
    f.style.setProperty('--top', `${Math.max(8, Math.min(by.top - top, window.innerHeight - top - f.offsetHeight - 8))}px`);
  });
  const { min, max, step } = design.pages;
  const paper = PAPERS.find((p) => p.id === doc.paper) ?? PAPERS[0];
  const { noun } = studio.kind;
  const folds: Folds = doc.foldFront ? (doc.foldBack ? 'both' : 'front') : doc.foldBack ? 'back' : 'none';

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpened(null);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpened(null);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  const edit = (patch: Partial<typeof doc>, group?: string) => studio.edit((d) => ({ ...d, ...patch }), group);
  const opener = (id: Panel, label: string, what: string, icon: ReactNode, on = false) => (
    <button type="button" className="icon" aria-label={label} aria-expanded={open === id} data-on={on || undefined} onClick={(e) => setOpened(open === id ? null : { id, label, by: e.currentTarget })} {...tip(label, what)}>
      {icon}
    </button>
  );

  return (
    <nav className="rail" ref={ref} aria-label={`The ${noun}`}>
      <div className="rail-list">
        {opener('design', `${studio.kind.name} design`, `${design.name}: ${design.summary}`, <DesignDrawing design={design} />)}
        <hr />
        {opener('paper', 'Paper size', 'The paper in your printer', <span className="paper-name">{paper.name}</span>)}
        {min !== max && opener('pages', 'Number of pages', `Goes up in steps of ${step}`, <span className="count">{doc.count}</span>)}
        {opener('border', 'Border', 'The empty edge around your photos, and the space between them', <Border />)}
        {opener(
          'colour',
          'Background colour',
          'For every page. A page can also have its own.',
          <span className="bucket">
            <PaintBucket />
            <i style={{ background: doc.background }} />
          </span>,
        )}
        {opener('numbers', 'Automatic numbers', 'On each page, or on each picture', <Hash />, doc.numbers.on !== 'off')}
        <hr />
        {design.folds && opener('thickness', 'Paper thickness', 'Moves the pictures to make up for the folds', <Thickness />)}
        {opener('folds', 'Folding lines', 'Thin dashed lines on the print, to show where to fold', FOLDS[folds].icon, folds !== 'none')}
        {design.posterBack && <IconButton icon={Poster} label="Poster on the back" what={`One large photo, seen when the ${noun} is unfolded`} pressed={doc.poster} onClick={() => studio.setPoster(!doc.poster)} />}
      </div>

      {opened && (
        <div className={`flyout is-${open}`} ref={flyout} role="group" aria-label={opened.label}>
          {open === 'design' && (
            <div className="designs" role="radiogroup" aria-label="Design">
              {studio.kind.designs.map((d) => (
                <DesignOption key={d.id} design={d} checked={d === design} />
              ))}
            </div>
          )}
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
              <Range label="Border" icon={Frame} value={doc.border} min={0} max={30} step={0.5} unit="%" onChange={(border) => edit({ border }, 'border')} />
              <Range label="Space between photos" icon={Columns3} value={doc.gap} min={0} max={15} step={0.5} unit="%" onChange={(gap) => edit({ gap }, 'gap')} />
              <p className="hint">
                Border {partMm(doc.border, page).toFixed(1)} mm.{partMm(doc.border, page) < 4 && ' Most home printers leave about 4 mm white at the edge of the sheet.'}
              </p>
            </>
          )}
          {open === 'colour' && <Swatches label="Background" value={doc.background} onChange={(c, group) => edit({ background: c ?? '#ffffff' }, group)} />}
          {open === 'numbers' && <NumbersPanel />}
          {open === 'thickness' && <ThicknessPanel design={design} />}
          {open === 'folds' && (
            <>
              <Segments<Folds> label="Folding lines" value={folds} options={(Object.keys(FOLDS) as Folds[]).map((value) => ({ value, label: FOLDS[value].label, icon: FOLDS[value].Icon }))} onChange={(v) => edit({ foldFront: v === 'front' || v === 'both', foldBack: v === 'back' || v === 'both' })} />
              {doc.foldBack && <p className="hint">Print on both sides of the paper.</p>}
            </>
          )}
        </div>
      )}
    </nav>
  );
}

const FOLDS: Record<Folds, { label: string; Icon: () => ReactNode; icon: ReactNode }> = {
  none: { label: 'No lines', Icon: FoldNone, icon: <FoldBoth /> },
  front: { label: 'On the front', Icon: FoldFront, icon: <FoldFront /> },
  back: { label: 'On the back', Icon: FoldBack, icon: <FoldBack /> },
  both: { label: 'On both sides', Icon: FoldBoth, icon: <FoldBoth /> },
};

function NumbersPanel() {
  const studio = useStudio();
  const n = useStudioState((s) => s.doc.numbers);
  const set = (patch: Partial<Numbers>, group?: string) => studio.edit((d) => ({ ...d, numbers: { ...d.numbers, ...patch } }), group);
  return (
    <>
      <Segments<Numbers['on']>
        label="Automatic numbers"
        value={n.on}
        options={[
          { value: 'off', label: 'No numbers', icon: NumberOff },
          { value: 'page', label: 'Number the pages', what: 'At the edge of each page', icon: NumberOnPage },
          { value: 'photo', label: 'Number the pictures', what: 'On top of each picture, in reading order', icon: NumberOnPhoto },
        ]}
        onChange={(on) => set({ on })}
      />
      {n.on !== 'off' && (
        <>
          <div className="corners">
            {/* A right-hand page: its spine is on the left. */}
            <div className="corner-page" role="radiogroup" aria-label="Position of the numbers">
              {(['top', 'bottom'] as const).flatMap((v) =>
                (['inside', 'centre', 'outside'] as const).map((h) => {
                  const label = `${v === 'top' ? 'Top' : 'Bottom'}, ${h === 'centre' ? 'centre' : h === 'inside' ? 'by the spine' : 'outside corner'}`;
                  return <button key={v + h} type="button" role="radio" aria-checked={n.v === v && n.h === h} aria-label={label} onClick={() => set({ v, h })} {...tip(label)} />;
                }),
              )}
            </div>
            <div className="corner-rest">
              <IconButton icon={BookCopy} label="Front and back too" what="Numbers the covers like the other pages" pressed={n.covers} onClick={() => set({ covers: !n.covers })} />
            </div>
          </div>
          <Range label="Size of the numbers" icon={Hash} value={Math.round(n.scale * 100)} min={50} max={400} step={5} unit="%" onChange={(v) => set({ scale: v / 100 }, 'numbers')} />
          <Swatches label="Number colour" value={n.color} auto={{ label: 'Automatic', colour: '#ffffff' }} onChange={(color, group) => set({ color }, group)} />
        </>
      )}
    </>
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
      {doc.compensate && (
        <button
          type="button"
          onClick={() => {
            studio.setShowShift(true);
            studio.show('sheets');
          }}
        >
          <ShiftArrow /> See the shift
        </button>
      )}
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

function DesignDrawing({ design }: { design: Design }) {
  const sheet = sheetSize(design, 'a4');
  const side = useMemo(() => design.sheets(sheet, design.pages.start)[0].front, [design, sheet]);
  const { min, max } = design.pages;
  return (
    <span className="design-drawing">
      <SheetDrawing side={side} sheet={sheet} bare />
      <span>{min === max ? min : `${min}+`}</span>
    </span>
  );
}

function DesignOption({ design, checked }: { design: Design; checked: boolean }) {
  const { setDesign } = useStudio();
  return (
    <label className="design" {...tip(design.name, design.summary)}>
      <input type="radio" name="design" aria-label={design.name} checked={checked} onChange={() => setDesign(design.id)} />
      <DesignDrawing design={design} />
      <strong>{design.name}</strong>
    </label>
  );
}
