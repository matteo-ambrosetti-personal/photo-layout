import { useEffect, useRef } from 'react';
import type { StepArt } from '../types';
import { usePlan, useStudio, useStudioState } from './context';

/** How to turn the printed sheets into the book, step by step. */
export function FoldGuide({ onClose }: { onClose: () => void }) {
  const studio = useStudio();
  const { design } = usePlan();
  const { count, busy } = useStudioState((s) => ({ count: s.doc.count, busy: !!s.busy }));
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className="guide" aria-labelledby="guide-title" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div className="guide-body">
        <header className="panel-head">
          <h2 id="guide-title">Make the {design.name.toLowerCase()}</h2>
          <button type="button" className="quiet" onClick={() => ref.current?.close()}>
            Close
          </button>
        </header>
        <p className="hint">You need: {design.needs === 'Nothing' ? 'only your hands' : design.needs.toLowerCase()}. Paper of 80 to 120 g/m² folds best.</p>
        <ol className="steps">
          {design.steps(count).map((s, i) => (
            <li key={i}>
              <StepDrawing art={s.art} />
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
        <footer>
          <button type="button" disabled={busy} onClick={() => void studio.download('practice')}>
            Download a practice sheet
          </button>
          <p className="hint">Numbered pages with fold lines, to try on plain paper first.</p>
        </footer>
      </div>
    </dialog>
  );
}

function StepDrawing({ art }: { art: StepArt }) {
  if (art.kind === 'grid') {
    const long = 96;
    const ratio = Math.SQRT2;
    const tall = art.portrait || art.cols < art.rows * 0.9;
    const strip = art.rows === 1 && art.cols === 4;
    const w = tall ? long / ratio : long;
    const h = tall ? long : strip ? long / (ratio * 2) : long / ratio;
    const x0 = (120 - w) / 2;
    const y0 = (108 - h) / 2;
    const X = (c: number) => x0 + (c * w) / art.cols;
    const Y = (r: number) => y0 + (r * h) / art.rows;
    return (
      <svg className="step-art" viewBox="0 0 120 108" aria-hidden>
        <rect className="art-paper" x={x0} y={y0} width={w} height={h} />
        {art.mark && (
          <>
            <rect className="art-cover" x={X(art.mark[0])} y={Y(art.mark[1])} width={w / art.cols} height={h / art.rows} />
            <text x={X(art.mark[0] + 0.5)} y={Y(art.mark[1] + 0.5)} textAnchor="middle" dominantBaseline="central">
              1
            </text>
          </>
        )}
        {art.lines.map((l, i) => (
          <line key={i} className={`art-${l.kind}`} x1={X(l.from[0])} y1={Y(l.from[1])} x2={X(l.to[0])} y2={Y(l.to[1])} />
        ))}
      </svg>
    );
  }
  return (
    <svg className="step-art" viewBox="0 0 120 108" aria-hidden>
      {ART[art.kind]}
    </svg>
  );
}

const ART: Record<Exclude<StepArt['kind'], 'grid'>, React.ReactNode> = {
  // Seen from above: the cut opened into a cross, with the push from both ends.
  plus: (
    <>
      <path className="art-line" d="M24 54h24M72 54h24M48 54L60 34L72 54L60 74Z" />
      <path className="art-arrow" d="M4 54h12m-5-5l5 5l-5 5M116 54h-12m5-5l-5 5l5 5" />
    </>
  ),
  zigzag: (
    <>
      <path className="art-line" d="M14 78L30 32L46 78L62 32L78 78L94 32L108 72" />
      <path className="art-arrow" d="M36 96h48m-6-5l6 5l-6 5" />
    </>
  ),
  nest: (
    <>
      <path className="art-line" d="M18 30L60 84L102 30M30 26L60 66L90 26M42 22L60 48L78 22" />
      <path className="art-arrow" d="M60 6v16m-5-5l5 5l5-5" />
    </>
  ),
  staple: (
    <>
      <rect className="art-paper" x="14" y="22" width="92" height="64" />
      <rect className="art-cover" x="60" y="22" width="46" height="64" />
      <line className="art-fold" x1="60" y1="22" x2="60" y2="86" />
      <path className="art-cut" d="M60 34v10M60 64v10" />
      <text x="83" y="54" textAnchor="middle" dominantBaseline="central">
        1
      </text>
    </>
  ),
  // Two strips end to end, with tape over the join.
  join: (
    <>
      <path className="art-line" d="M6 38h52v32H6zM62 38h52v32H62zM32 38v32M88 38v32" />
      <path className="art-cover" d="M50 32h20v44H50z" />
      <path className="art-arrow" d="M50 32h20v44H50z" />
    </>
  ),
  stack: (
    <>
      <path className="art-line" d="M20 74l28-14h54l-28 14zM20 66l28-14h54l-28 14zM20 58l28-14h54l-28 14z" />
      <path className="art-arrow" d="M61 14v18m-5-5l5 5l5-5" />
    </>
  ),
  sew: (
    <>
      <rect className="art-paper" x="28" y="16" width="62" height="78" />
      <line className="art-fold" x1="38" y1="16" x2="38" y2="94" />
      <path className="art-arrow" d="M38 28h-10M38 46h-10M38 64h-10M38 82h-10" />
      <text x="66" y="55" textAnchor="middle" dominantBaseline="central">
        1
      </text>
    </>
  ),
  book: (
    <>
      <path className="art-line" d="M40 20l-6 5v66l6-3M44 17l-10 8" />
      <rect className="art-cover" x="40" y="18" width="46" height="70" />
      <rect className="art-paper art-outline" x="40" y="18" width="46" height="70" />
      <text x="63" y="53" textAnchor="middle" dominantBaseline="central">
        1
      </text>
    </>
  ),
};
