import { ArrowRightLeft, ChevronLeft, ChevronRight, CircleCheck, CircleHelp, CornerUpLeft, Maximize, Pause, Play, Printer, Ruler, Scan, Spline, TriangleAlert, Unlink, Waves, ZoomIn, ZoomOut, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { planOf } from '../book';
import { sheetPictures } from '../export';
import type { FoldStage } from '../fold3d';
import { creasesOf, placeOnCreases } from '../folding';
import { risksOf, type Risk } from '../risks';
import type { BookDoc } from '../types';
import { usePlan, useStudio, useStudioState } from './context';
import { IconButton, Segments } from './controls';
import { tip } from './Tip';

/** How long one movement of the hands takes on screen. */
const MOVE_MS = 2200;
const THICKER = ['1', '3', '8'] as const;
type Thicker = (typeof THICKER)[number];

/** The real folding, on a model of the printed sheet that follows the paper: cut and fold along, one step at a time. */
export function FoldView({ onGuide }: { onGuide: () => void }) {
  const studio = useStudio();
  const doc = useStudioState((s) => s.doc);
  const { design } = usePlan();
  const plan = useMemo(() => design.folding?.(doc.count), [design, doc.count]);
  if (!plan)
    return (
      <section className="stage-view fold-none" aria-label="Folding">
        <p>There is no model of this design yet. The zines and the stapled booklet have one.</p>
        <button type="button" className="with-icon" onClick={onGuide}>
          <CircleHelp /> How to fold {design.name}
        </button>
        <button type="button" className="with-icon" onClick={() => studio.show('sheets')}>
          <Printer /> Printed sheet
        </button>
      </section>
    );
  return <Folding key={`${design.id}-${doc.count}`} doc={doc} />;
}

function Folding({ doc }: { doc: BookDoc }) {
  const studio = useStudio();
  const { kind, lib } = studio;
  const [thicker, setThicker] = useState<Thicker>('1');
  const [equal, setEqual] = useState(false);
  const [spine, setSpine] = useState(false);
  const [at, setAt] = useState({ step: 0, t: 0 });
  const [playing, setPlaying] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'none'>('loading');
  const [pages, setPages] = useState<{ turned: number; of: number } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<FoldStage | null>(null);

  // The same book on paper so many times thicker: what the model shows is worked out again, not stretched.
  const shown = useMemo(() => ({ ...doc, paperMm: doc.paperMm * Number(thicker), compensate: doc.compensate && !equal }), [doc, thicker, equal]);
  const model = useMemo(() => {
    const { design, sheet } = planOf(kind, shown);
    const even = design.sheets(sheet, shown.count);
    // Hands follow the paper: the folds end up where the thickness puts them, whatever has been printed.
    const creases = creasesOf(design, shown.count, sheet, even, shown.paperMm)?.at ?? null;
    return { plan: design.folding!(shown.count), sheet, creases, made: creases ? [placeOnCreases(sheet, even[0], creases)] : even, mm: shown.paperMm, bends: doc.paperMm, gsm: doc.paperGsm, sort: shown.paperSort };
  }, [kind, shown, doc.paperMm, doc.paperGsm]);
  const { steps } = model.plan;

  useEffect(() => {
    let gone = false;
    void import('../fold3d')
      .then(({ FoldStage: Stage }) => {
        if (gone) return;
        stage.current = new Stage(canvas.current!, setPages);
        setState('ready');
      })
      .catch(() => !gone && setState('none'));
    return () => {
      gone = true;
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);

  useEffect(() => {
    if (state !== 'ready') return;
    stage.current!.setModel(model);
    let old = false;
    const sides = model.made.length * (model.made[0].back ? 2 : 1);
    void sheetPictures(kind, shown, lib, sides <= 2 ? 2600 : sides <= 8 ? 1500 : 1000, () => old)
      .then((p) => {
        if (old || !p) return;
        stage.current?.setPictures(p);
        canvas.current?.setAttribute('data-printed', 'true');
      })
      .catch(() => undefined);
    return () => {
      old = true;
    };
  }, [state, model, kind, lib, shown]);

  useEffect(() => stage.current?.show(at), [at, state, model]);
  useEffect(() => stage.current?.look(spine), [spine, state, model]);

  const go = (step: number, play = true) => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setAt({ step, t: play && !still ? 0 : 1 });
    setPlaying(play && !still);
  };
  useEffect(() => {
    if (!playing) return;
    let last = 0;
    let id = 0;
    const long = MOVE_MS * Math.max(1, steps[at.step].moves.length);
    const tick = (now: number) => {
      const by = last ? (now - last) / long : 0;
      last = now;
      setAt((a) => ({ ...a, t: Math.min(1, a.t + by) }));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, at.step, steps]);
  useEffect(() => {
    if (at.t >= 1) setPlaying(false);
  }, [at.t]);

  const back = () => (at.t > 0.02 ? (setPlaying(false), setAt({ step: at.step, t: 0 })) : at.step > 0 && go(at.step - 1, false));
  const on = () => (at.t < 1 ? setPlaying(true) : at.step < steps.length - 1 && go(at.step + 1));
  const done = at.step === steps.length - 1 && at.t >= 1;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, dialog, .segments')) return;
      const way = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!way) return;
      if (pages && (way > 0 || pages.turned > 0)) stage.current?.leafOver(way > 0);
      else if (way > 0) on();
      else back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <section className="stage-view is-fold" aria-label="Folding">
      <div className="fold-stage">
        <canvas ref={canvas} role="img" aria-label={`Model of the paper. ${steps[at.step].text}`} data-place={(at.step + at.t).toFixed(2)} data-turned={pages?.turned} />
        {pages && (
          <div className="fold-turn">
            <IconButton icon={ChevronLeft} label="Turn back" what="Or drag a page, tap it, or use the arrow keys" disabled={pages.turned === 0} onClick={() => stage.current?.leafOver(false)} />
            <IconButton icon={ChevronRight} label="Turn the page" what="Or drag a page, tap it, or use the arrow keys" disabled={pages.turned === pages.of} onClick={() => stage.current?.leafOver(true)} />
          </div>
        )}
        {state === 'none' && <p className="fold-off">This browser cannot draw in 3D. The steps below still hold.</p>}
        <div className="fold-look">
          <Segments<Thicker>
            className="is-tall"
            label="Paper drawn"
            value={thicker}
            options={THICKER.map((v) => ({ value: v, label: `×${v}`, what: v === '1' ? `Your paper as it is, ${doc.paperMm.toFixed(2)} mm` : `As if the paper were ${v} times thicker, to see what it does` }))}
            onChange={setThicker}
          />
          {doc.compensate && <IconButton icon={ArrowRightLeft} label="Without the correction" what="The same book printed in equal parts, to compare" pressed={equal} onClick={() => setEqual(!equal)} />}
          <IconButton icon={Scan} label="Look at the spine" what="From above, close to the folds" pressed={spine} onClick={() => setSpine(!spine)} />
          <IconButton icon={ZoomIn} label="Closer" what="Or turn the wheel. Drag to look from another side." onClick={() => stage.current?.zoom(1.4)} />
          <IconButton icon={ZoomOut} label="Further" onClick={() => stage.current?.zoom(1 / 1.4)} />
        </div>
        <Watch risks={risksOf(planOf(kind, doc), doc)} />
      </div>
      <div className="fold-foot">
        <IconButton icon={ChevronLeft} label="Step back" disabled={at.step === 0 && at.t === 0} onClick={back} />
        {playing ? <IconButton icon={Pause} label="Pause" onClick={() => setPlaying(false)} /> : done ? <IconButton icon={CornerUpLeft} label="Start again" onClick={() => (setPlaying(false), setAt({ step: 0, t: 0 }))} /> : <IconButton icon={Play} label={at.t > 0 && at.t < 1 ? 'Go on' : 'Fold'} what="Shows this step, then waits for you" className="is-main" onClick={on} />}
        <IconButton icon={ChevronRight} label="Next step" disabled={at.step === steps.length - 1} onClick={() => go(at.step + 1)} />
        <p aria-live="polite">
          <b>
            {at.step + 1}/{steps.length}
          </b>{' '}
          {steps[at.step].text}
        </p>
        <div className="fold-bar">
          <input
            type="range"
            aria-label="Place in the folding"
            min={0}
            max={steps.length}
            step={0.01}
            value={at.step + at.t}
            onChange={(e) => {
              const v = Number(e.target.value);
              const step = Math.min(steps.length - 1, Math.max(0, Math.ceil(v) - 1));
              setPlaying(false);
              setAt({ step, t: v - step });
            }}
          />
        </div>
      </div>
    </section>
  );
}

const SIGNS: Record<Risk['id'], LucideIcon> = { creep: Maximize, creases: Ruler, printer: Printer, scale: Scan, ties: Waves, crack: Unlink, spring: Spline, edge: TriangleAlert };

/** What can go wrong with this book on this paper: a sign and a number each, the rest on hover. */
function Watch({ risks }: { risks: Risk[] }) {
  const studio = useStudio();
  return (
    <ul className="fold-watch" aria-label="What can go wrong">
      {risks.map(({ id, state, figure, title, text, fix }) => {
        const Sign = SIGNS[id];
        return (
          <li key={id}>
            <button type="button" className={`is-${state}`} aria-disabled={!fix} aria-label={`${title}, ${figure}. ${text}`} onClick={() => fix && studio.edit((d) => ({ ...d, [fix]: true }))} {...tip(title, text)}>
              <Sign />
              <span>{figure}</span>
              {state === 'solved' && <CircleCheck className="ok" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
