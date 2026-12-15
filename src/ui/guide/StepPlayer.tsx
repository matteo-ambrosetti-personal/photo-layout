import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import type { ImpositionPlan } from '../../export/imposition';
import type { GuideStep } from '../../guide/steps';
import { animSvg, buildAnim } from '../../guide/anim2d/scenes';
import { defs, SYMBOLS, symbolIcon, VH, VW } from '../../guide/anim2d/draw';

const HOLD_MS = 1600;

/**
 * The making steps as 2D animations: a numbered list, the moving picture with
 * its symbols explained, the instruction, and what you should have after it.
 */
export function StepPlayer({ steps, plan, thumbs, compact = false }: { steps: GuideStep[]; plan: ImpositionPlan; thumbs?: Record<number, string>; compact?: boolean }) {
  const pfx = `a${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [t, setT] = useState(0);
  const stage = useRef<SVGGElement>(null);
  const step = steps[Math.min(i, steps.length - 1)];
  const kit = useMemo(() => ({ pfx, thumbs }), [pfx, thumbs]);
  const anim = useMemo(() => (step ? buildAnim(step.scene, plan, kit, step.repeat) : null), [step, plan, kit]);
  const reduce = useMemo(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);
  const shared = useMemo(() => defs(kit), [kit]);

  // play: t runs 0..1 over the animation, holds the end for a moment, then starts again
  useEffect(() => {
    if (!anim) return;
    if (reduce) {
      setT(anim.still);
      return;
    }
    if (!playing) return;
    let raf = 0;
    const begin = performance.now() - t * anim.duration;
    const tick = (now: number) => {
      const e = (now - begin) % (anim.duration + HOLD_MS);
      setT(Math.min(1, e / anim.duration));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anim, playing, reduce]);

  useEffect(() => {
    if (stage.current && anim) stage.current.innerHTML = anim.frame(t);
  }, [anim, t]);

  const go = (k: number) => {
    setI(Math.max(0, Math.min(steps.length - 1, k)));
    setT(0);
  };

  const check = useMemo(() => (step?.check ? animSvg(step.scene, plan, { pfx: `${pfx}c`, thumbs }, 1) : ''), [step, plan, pfx, thumbs]);
  if (!step || !anim) return null;

  return (
    <div className={`guide-steps ${compact ? 'compact' : ''}`} onKeyDown={(e) => (e.key === 'ArrowRight' ? go(i + 1) : e.key === 'ArrowLeft' ? go(i - 1) : undefined)}>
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
          <button className="btn icon sm" aria-label={playing ? 'Pause' : 'Play'} onClick={() => setPlaying(!playing)} disabled={reduce}>
            {playing && !reduce ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <input
            type="range"
            min={0}
            max={1000}
            value={Math.round(t * 1000)}
            aria-label="Animation position"
            onChange={(e) => {
              setPlaying(false);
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
