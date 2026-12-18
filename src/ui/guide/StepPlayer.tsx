import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import type { ImpositionPlan } from '../../export/imposition';
import type { GuideStep } from '../../guide/steps';
import { animSvg, buildAnim } from '../../guide/anim2d/scenes';
import { defs, SYMBOLS, symbolIcon, VH, VW } from '../../guide/anim2d/draw';

/**
 * The making steps as 2D animations: a numbered list, the moving picture with
 * its symbols explained, the instruction, and what you should have after it.
 * Nothing moves on its own: each step shows the frame that explains it best,
 * Play runs the animation once from the start and stops at the end, and the
 * slider moves it by hand.
 */
export function StepPlayer({ steps, plan, thumbs, compact = false }: { steps: GuideStep[]; plan: ImpositionPlan; thumbs?: Record<number, string>; compact?: boolean }) {
  const pfx = `a${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  /** Still resting on the step's picture: Play starts from the beginning. */
  const [fresh, setFresh] = useState(true);
  const stage = useRef<SVGGElement>(null);
  const step = steps[Math.min(i, steps.length - 1)];
  const kit = useMemo(() => ({ pfx, thumbs }), [pfx, thumbs]);
  const anim = useMemo(() => (step ? buildAnim(step.scene, plan, kit, step.repeat) : null), [step, plan, kit]);
  const reduce = useMemo(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);
  const shared = useMemo(() => defs(kit), [kit]);

  // Play: t runs from where it is to 1 over the animation, once, then stops at the end.
  useEffect(() => {
    if (!anim || !playing) return;
    if (reduce) {
      setT(1);
      setPlaying(false);
      return;
    }
    let raf = 0;
    const begin = performance.now() - t * anim.duration;
    const tick = (now: number) => {
      const k = Math.min(1, (now - begin) / anim.duration);
      setT(k);
      if (k >= 1) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anim, playing, reduce]);

  // A new step rests on its picture until Play (new page pictures arriving do not reset it).
  const still = useRef(0);
  still.current = anim?.still ?? 0;
  useEffect(() => {
    setT(still.current);
    setFresh(true);
    setPlaying(false);
  }, [i, step?.id]);

  useEffect(() => {
    if (stage.current && anim) stage.current.innerHTML = anim.frame(t);
  }, [anim, t]);

  const go = (k: number) => setI(Math.max(0, Math.min(steps.length - 1, k)));
  const ended = t >= 1 && !fresh;
  const play = () => {
    if (playing) return setPlaying(false);
    if (fresh || t >= 1) setT(0);
    setFresh(false);
    setPlaying(true);
  };

  const check = useMemo(() => (step?.check ? animSvg(step.scene, plan, { pfx: `${pfx}c`, thumbs }, 1) : ''), [step, plan, pfx, thumbs]);
  if (!step || !anim) return null;

  return (
    <div
      className={`guide-steps ${compact ? 'compact' : ''}`}
      onKeyDown={(e) => {
        // On the slider the arrows move the animation; elsewhere they move between steps.
        if (e.target instanceof HTMLInputElement) return;
        if (e.key === 'ArrowRight') go(i + 1);
        else if (e.key === 'ArrowLeft') go(i - 1);
      }}
    >
      <ol className="step-list" aria-label="Steps">
        {steps.map((s, k) => (
          <li key={s.id}>
            <button className={k === i ? 'active' : ''} aria-current={k === i ? 'step' : undefined} onClick={() => go(k)}>
              <span className="num">{k + 1}</span> {s.title}
            </button>
          </li>
        ))}
      </ol>
      <div className="col step-main">
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: shared }} />
        <div className="step-stage">
          <svg viewBox={`0 0 ${VW} ${VH}`} role="img" aria-label={`Step ${i + 1}: ${step.title}`}>
            <rect width={VW} height={VH} fill="#fff" />
            <g ref={stage} />
          </svg>
          <span className="step-badge">
            {i + 1} / {steps.length}
          </span>
        </div>
        <div className="row step-controls">
          <button className="btn icon sm" aria-label="Previous step" disabled={i === 0} onClick={() => go(i - 1)}>
            <ChevronLeft size={15} />
          </button>
          <button className="btn sm step-play" aria-label={playing ? 'Pause' : ended ? 'Replay' : 'Play'} onClick={play}>
            {playing ? <Pause size={14} /> : ended ? <RotateCcw size={14} /> : <Play size={14} />} {playing ? 'Pause' : ended ? 'Replay' : 'Play'}
          </button>
          <input
            type="range"
            min={0}
            max={1000}
            value={Math.round(t * 1000)}
            aria-label="Animation position"
            onChange={(e) => {
              setPlaying(false);
              setFresh(false);
              setT(Number(e.target.value) / 1000);
            }}
          />
          <button className="btn sm primary" aria-label="Next step" disabled={i >= steps.length - 1} onClick={() => go(i + 1)}>
            Next <ChevronRight size={14} />
          </button>
        </div>
        {anim.symbols.length > 0 && (
          <div className="step-legend">
            {anim.symbols.map((s) => (
              <span key={s} className="sym">
                <span dangerouslySetInnerHTML={{ __html: symbolIcon(kit, s) }} /> {SYMBOLS[s]}
              </span>
            ))}
          </div>
        )}
        <div className="step-info">
          <h3>
            <span className="num">{i + 1}</span> {step.title}
          </h3>
          <p>{step.text}</p>
          {step.tip && <p className="step-tip">{step.tip}</p>}
          {step.check && (
            <div className="step-check">
              <div className="check-art" dangerouslySetInnerHTML={{ __html: check }} />
              <div>
                <strong>
                  <CheckCircle2 size={14} /> You should now have
                </strong>
                <p>{step.check}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
