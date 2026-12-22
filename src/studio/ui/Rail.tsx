import { Ban, Blend, Crosshair, FileDown, Dices, MoveHorizontal, MoveVertical, Scaling, BookCopy, Clapperboard, Columns3, Frame, Hash, Minus, PaintBucket, Plus, StickyNote } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CUSTOM_MM, newFilm, PAPERS, paperOf, sheetSize } from '../book';
import { FILM_NAMES, filmArt, filmPages } from '../films';
import { edgeMm, partMm } from '../pageArt';
import { creepOf, thicknessOf } from '../thickness';
import type { BookDoc, Design, Film, FilmKind, Numbers, PaperSort } from '../types';
import { usePlan, useStudio, useStudioState } from './context';
import { IconButton, NumberBox, Range, Segments, Swatches } from './controls';
import { Border, FilmLeft, FilmLeftOn, FilmRight, FilmRightOn, FoldBack, FoldBoth, FoldFront, FoldNone, NumberOff, NumberOnPage, NumberOnPhoto, Poster, ShiftArrow, Thickness } from './glyphs';
import { Lines } from './PageArtView';
import { SheetDrawing } from './SheetDrawing';
import { tip } from './Tip';

type Panel = 'design' | 'paper' | 'pages' | 'border' | 'colour' | 'numbers' | 'flick' | 'thickness' | 'folds' | 'printer';
type Folds = 'none' | 'front' | 'back' | 'both';

/** Everything that shapes the whole book, as a narrow column of symbols. */
export function Rail() {
  const studio = useStudio();
  const doc = useStudioState((s) => s.doc);
  const { design, page, sheets } = usePlan();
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
  const paper = paperOf(doc);
  const groups = [...new Set(studio.kind.designs.map((d) => d.group))];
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
        {opener('paper', 'Paper size', `${mm(paper.w)} × ${mm(paper.h)} mm. The paper in your printer.`, <span className="paper-name">{paper.name}</span>)}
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
        {opener('flick', 'Flick-book', 'A little film, played by flicking through the pages', <Clapperboard />, !!(doc.films.odd || doc.films.even))}
        <hr />
        {design.folds && opener('thickness', 'Paper thickness', 'Moves the pictures and the folds to make up for it', <Thickness />)}
        {opener('folds', 'Folding lines', 'Thin dashed lines on the print, to show where to fold', FOLDS[folds].icon, folds !== 'none')}
        {sheets.some((s) => s.back) && opener('printer', 'Printer', 'Makes up for a back that lands beside the front', <Crosshair />, !!(doc.backShift.x || doc.backShift.y))}
        {design.posterBack && <IconButton icon={Poster} label="Poster on the back" what={`One large photo, seen when the ${noun} is unfolded`} pressed={doc.poster} onClick={() => studio.setPoster(!doc.poster)} />}
      </div>

      {opened && (
        <div className={`flyout is-${open}`} ref={flyout} role="group" aria-label={opened.label}>
          {open === 'design' && (
            <div className="designs" role="radiogroup" aria-label="Design">
              {groups.map((g) => (
                <section key={g} aria-label={g}>
                  <h3>{g}</h3>
                  {studio.kind.designs
                    .filter((d) => d.group === g)
                    .map((d) => (
                      <DesignOption key={d.id} design={d} checked={d === design} />
                    ))}
                </section>
              ))}
            </div>
          )}
          {open === 'paper' && <PaperPanel />}
          {open === 'pages' && (
            <div className="stepper">
              <IconButton icon={Minus} label={`${step} fewer pages`} disabled={doc.count <= min} onClick={() => studio.setCount(doc.count - step)} />
              <output aria-label="Pages">{doc.count}</output>
              <IconButton icon={Plus} label={`${step} more pages`} disabled={doc.count >= max} onClick={() => studio.setCount(doc.count + step)} />
            </div>
          )}
          {open === 'border' && (
            <>
              <Segments<BookDoc['edgeUnit']>
                label="Measured in"
                value={doc.edgeUnit}
                options={[
                  { value: '%', label: '%', what: 'Of the page: it grows with the paper' },
                  { value: 'mm', label: 'mm', what: 'The same on any paper' },
                ]}
                onChange={(edgeUnit) => {
                  const to = (which: 'border' | 'gap') => Math.round((edgeUnit === 'mm' ? edgeMm(doc, which, page) : (edgeMm(doc, which, page) / partMm(100, page)) * 100) * 10) / 10;
                  if (edgeUnit !== doc.edgeUnit) edit({ edgeUnit, border: to('border'), gap: to('gap') });
                }}
              />
              <Range label="Border" icon={Frame} value={doc.border} min={0} max={doc.edgeUnit === 'mm' ? Math.floor(partMm(30, page)) : 30} step={0.5} unit={doc.edgeUnit} onChange={(border) => edit({ border }, 'border')} />
              <Range label="Space between photos" icon={Columns3} value={doc.gap} min={0} max={doc.edgeUnit === 'mm' ? Math.floor(partMm(15, page)) : 15} step={0.5} unit={doc.edgeUnit} onChange={(gap) => edit({ gap }, 'gap')} />
              <p className="hint">
                {doc.edgeUnit === '%' && `Border ${edgeMm(doc, 'border', page).toFixed(1)} mm.`}{edgeMm(doc, 'border', page) < 4 && ' Most home printers leave about 4 mm white at the edge of the sheet.'}
              </p>
            </>
          )}
          {open === 'colour' && <Swatches label="Background" value={doc.background} onChange={(c, group) => edit({ background: c ?? '#ffffff' }, group)} />}
          {open === 'numbers' && <NumbersPanel />}
          {open === 'flick' && <FlickPanel />}
          {open === 'thickness' && <ThicknessPanel design={design} />}
          {open === 'printer' && <PrinterPanel />}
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

const mm = (v: number) => String(Math.round(v * 10) / 10);

/** Every sheet drawn at the same scale. */
function PaperPanel() {
  const studio = useStudio();
  const { paper, custom } = useStudioState((s) => ({ paper: s.doc.paper, custom: s.doc.custom }));
  const size = (patch: Partial<typeof custom>) => studio.edit((d) => ({ ...d, custom: { ...d.custom, ...patch } }), 'paper');
  return (
    <>
      <div className="papers" role="radiogroup" aria-label="Paper size">
        {[...PAPERS, paperOf({ paper: 'custom', custom })].map((p) => {
          const [w, h] = [Math.min(p.w, p.h), Math.max(p.w, p.h)];
          const k = 34 / Math.max(594, h);
          return (
            <button key={p.id} type="button" role="radio" aria-checked={paper === p.id} aria-label={p.name} onClick={() => studio.edit((d) => ({ ...d, paper: p.id }))} {...tip(p.name, `${mm(p.w)} × ${mm(p.h)} mm`)}>
              <svg viewBox="0 0 36 36" aria-hidden>
                <rect className={p.id === 'custom' ? 'is-custom' : undefined} x={18 - (w * k) / 2} y={35 - h * k} width={w * k} height={h * k} />
              </svg>
              {p.name}
            </button>
          );
        })}
      </div>
      {paper === 'custom' && (
        <div className="custom-size">
          <NumberBox label="Width" value={custom.w} {...CUSTOM_MM} step={0.1} unit="mm" onChange={(w) => size({ w })} />
          ×
          <NumberBox label="Height" value={custom.h} {...CUSTOM_MM} step={0.1} unit="mm" onChange={(h) => size({ h })} />
        </div>
      )}
    </>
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
                  return <button key={v + h} type="button" role="radio" aria-checked={n.y === (v === 'top' ? 0 : 1) && n.h === h} aria-label={label} onClick={() => set({ y: v === 'top' ? 0 : 1, h })} {...tip(label)} />;
                }),
              )}
            </div>
            <div className="corner-rest">
              <IconButton icon={BookCopy} label="Front and back too" what="Numbers the covers like the other pages" pressed={n.covers} onClick={() => set({ covers: !n.covers })} />
            </div>
          </div>
          <Range label="Up and down" what="From the top of the page to the bottom" icon={MoveVertical} value={Math.round(n.y * 100)} min={0} max={100} step={1} unit="%" onChange={(v) => set({ y: v / 100 }, 'numbers')} />
          <Range label="Size of the numbers" icon={Hash} value={Math.round(n.scale * 100)} min={50} max={400} step={5} unit="%" onChange={(v) => set({ scale: v / 100 }, 'numbers')} />
          <Swatches label="Number colour" value={n.color} auto={{ label: 'Pressed into the page', colour: '#ffffff' }} onChange={(color, group) => set({ color }, group)} />
        </>
      )}
    </>
  );
}

type FilmSide = keyof BookDoc['films'];

function FlickPanel() {
  const studio = useStudio();
  const { films, count } = useStudioState((s) => ({ films: s.doc.films, count: s.doc.count }));
  const [side, setSide] = useState<FilmSide>(films.odd || !films.even ? 'odd' : 'even');
  const f = films[side];
  const put = (film: Film | null, group?: string) => studio.edit((d) => ({ ...d, films: { ...d.films, [side]: film } }), group);
  const set = (patch: Partial<Film>, group?: string) => f && put({ ...f, ...patch }, group);
  const frames = filmPages(side, count).length;
  return (
    <>
      <Segments<FilmSide>
        label="Pages of the film"
        value={side}
        options={[
          { value: 'odd', label: 'Right pages', what: 'Plays from the front to the back', icon: films.odd ? FilmRightOn : FilmRight },
          { value: 'even', label: 'Left pages', what: 'Plays from the back to the front. It can be another film.', icon: films.even ? FilmLeftOn : FilmLeft },
        ]}
        onChange={setSide}
      />
      <div className="films" role="radiogroup" aria-label="Film">
        <button type="button" role="radio" aria-checked={!f} aria-label="No film" onClick={() => put(null)} {...tip('No film')}>
          <Ban />
        </button>
        {FILM_NAMES.map(([kind, name]) => (
          <button key={kind} type="button" role="radio" aria-checked={f?.kind === kind} aria-label={name} onClick={() => put(f ? { ...f, kind } : newFilm(kind))} {...tip(name)}>
            <FilmFrame kind={kind} seed="sample" t={kind === 'flock' ? 1 : kind === 'butterfly' ? 0.4 : 0.55} />
          </button>
        ))}
      </div>
      {f && (
        <>
          <div className="film-play" {...tip(`${frames} pictures`, `This is how it looks when you flick the ${side === 'odd' ? 'right' : 'left'} pages`)}>
            <FilmLoop film={f} frames={frames} />
            <IconButton icon={Dices} label="Another version" what="Draws this film again, a little differently" onClick={() => set({ seed: crypto.randomUUID() })} />
          </div>
          <Range label="Transparency" icon={Blend} value={Math.round((1 - f.opacity) * 100)} min={0} max={95} step={1} unit="%" onChange={(v) => set({ opacity: 1 - v / 100 }, 'film-look')} />
          <Range label="Size" icon={Scaling} value={f.size} min={8} max={100} step={1} unit="%" onChange={(size) => set({ size }, 'film-look')} />
          <Range label="From the outer edge" what="The same on every page. You can also drag the picture on a page." icon={MoveHorizontal} value={Math.round(f.x * 100)} min={2} max={98} step={1} unit="%" onChange={(v) => set({ x: v / 100 }, 'film-move')} />
          <Range label="From the top" what="The same on every page. You can also drag the picture on a page." icon={MoveVertical} value={Math.round(f.y * 100)} min={2} max={98} step={1} unit="%" onChange={(v) => set({ y: v / 100 }, 'film-move')} />
          <Swatches label="Film colour" value={f.color} auto={{ label: 'Pressed into the page', colour: '#ffffff' }} onChange={(color, group) => set({ color }, group)} />
          {frames < 7 && <p className="hint">{frames} pictures make a short film. More pages make it smoother.</p>}
        </>
      )}
    </>
  );
}

/** One picture of a film, in the colour of the interface. */
function FilmFrame({ kind, seed, t }: { kind: FilmKind; seed: string; t: number }) {
  const art = useMemo(() => filmArt({ kind, seed, opacity: 1 }, t, { x: 50, y: 50, r: 48 }, '#ffffff'), [kind, seed, t]);
  return (
    <svg className="film-frame" viewBox="0 0 100 100" aria-hidden>
      <Lines paths={art} />
    </svg>
  );
}

/** The film as it plays under the thumb, with as many pictures as the book has pages for it. */
function FilmLoop({ film, frames }: { film: Film; frames: number }) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => setAt((x) => (x + 1) % (frames + 4)), 150);
    return () => window.clearInterval(timer);
  }, [frames]);
  // It rests on the last picture before it starts again.
  return <FilmFrame kind={film.kind} seed={film.seed} t={Math.min(at, frames - 1) / Math.max(1, frames - 1)} />;
}

const SORTS: { value: PaperSort; label: string }[] = [
  { value: 'plain', label: 'Plain' },
  { value: 'photo', label: 'Photo' },
  { value: 'art', label: 'Cotton' },
];

function ThicknessPanel({ design }: { design: Design }) {
  const studio = useStudio();
  const doc = useStudioState((s) => s.doc);
  const creep = creepOf(design, doc);
  const paper = (patch: Partial<Pick<BookDoc, 'paperGsm' | 'paperSort'>>) =>
    studio.edit((d) => {
      const next = { ...d, ...patch };
      return { ...next, paperMm: thicknessOf(next.paperGsm, next.paperSort) };
    }, 'paper');
  const trimmed = design.folds?.(doc.count).trimmed;
  return (
    <>
      <NestDrawing layers={Math.min(6, Math.max(2, doc.count / 4))} corrected={doc.compensate} />
      <Segments<PaperSort> label="Kind of paper" value={doc.paperSort} options={SORTS} onChange={(paperSort) => paper({ paperSort })} />
      <Range label="Paper weight" what="It is printed on the packet" icon={StickyNote} value={doc.paperGsm} min={40} max={350} step={1} unit="g/m²" onChange={(paperGsm) => paper({ paperGsm })} />
      <div className="measured" {...tip('Thickness', 'Worked out from the weight. If you have measured your paper, type it here.')}>
        <span>Thickness</span>
        <NumberBox label="Paper thickness" value={doc.paperMm} min={0.03} max={0.6} step={0.01} unit="mm" onChange={(paperMm) => studio.edit((d) => ({ ...d, paperMm }), 'paper')} />
      </div>
      <p className="hint">
        Inner pages {trimmed ? `stick out ${creep.toFixed(1)} mm` : `sit up to ${creep.toFixed(1)} mm off`}.
      </p>
      <label className="toggle">
        <input type="checkbox" role="switch" checked={doc.compensate} onChange={(e) => studio.edit((d) => ({ ...d, compensate: e.target.checked }))} />
        <span>Move pictures and folds to match</span>
      </label>
      {doc.compensate && (
        <button
          type="button"
          className="with-icon"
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

/** Where the printer puts the back, read once on a test sheet. */
function PrinterPanel() {
  const studio = useStudio();
  const { shift, busy } = useStudioState((s) => ({ shift: s.doc.backShift, busy: !!s.busy }));
  const set = (patch: Partial<typeof shift>) => studio.edit((d) => ({ ...d, backShift: { ...d.backShift, ...patch } }), 'printer');
  return (
    <>
      <button type="button" className="with-icon" disabled={busy} onClick={() => void studio.download('test')}>
        <FileDown /> Test sheet
      </button>
      <p className="hint">Print it on both sides and hold it against the light. Type where the line from the back crosses each ruler.</p>
      <Range label="Across" what="To the right is +" icon={MoveHorizontal} value={shift.x} min={-5} max={5} step={0.05} unit="mm" onChange={(x) => set({ x })} />
      <Range label="Down" what="Downwards is +" icon={MoveVertical} value={shift.y} min={-5} max={5} step={0.05} unit="mm" onChange={(y) => set({ y })} />
    </>
  );
}

/** Folded sheets from the end, with a dot for the middle of each picture: in line once corrected. */
export function NestDrawing({ layers, corrected }: { layers: number; corrected: boolean }) {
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
  const sheet = sheetSize(design, PAPERS.find((p) => p.id === 'a4')!);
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
