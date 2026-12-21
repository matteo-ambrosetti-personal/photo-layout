import { useId } from 'react';
import type { Shift } from '../thickness';
import type { BookDoc, PrintSide, Size } from '../types';
import { PageArtView } from './PageArtView';

/** One side of a printed sheet: panels with the cover marked and numbers unless `bare`, or the real pages when a book is given. */
export function SheetDrawing({ side, sheet, doc, shift, label, bare }: { side: PrintSide; sheet: Size; doc?: BookDoc; shift?: (page: number) => Shift; label?: string; bare?: boolean }) {
  const id = useId();
  const unit = Math.min(sheet.w, sheet.h) / 100;
  return (
    <svg className="sheet-drawing" viewBox={`0 0 ${sheet.w} ${sheet.h}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <rect className="sheet-paper" width={sheet.w} height={sheet.h} />
      {side.slots.map((s) => {
        const flip = s.turned ? ` rotate(180 ${s.w / 2} ${s.h / 2})` : '';
        return (
          <g key={s.page} transform={`translate(${s.x} ${s.y})${flip}`}>
            {doc ? (
              <PageArtView doc={doc} page={s.page} size={s} id={`${id}-${s.page}`} shift={shift?.(s.page)} />
            ) : (
              <>
                {s.page === 1 && <rect className="sheet-cover" width={s.w} height={s.h} />}
                {!bare && (
                  <text className="sheet-number" x={s.w / 2} y={s.h / 2} dominantBaseline="central" textAnchor="middle" fontSize={Math.min(s.w, s.h) * 0.42}>
                    {s.page || ''}
                  </text>
                )}
              </>
            )}
          </g>
        );
      })}
      {doc && side.lines.map((l, i) => <line key={`h${i}`} className="sheet-halo" x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} strokeWidth={unit * (l.kind === 'cut' ? 1.4 : 0.9)} />)}
      {side.lines.map((l, i) => (
        <line key={i} className={`sheet-${l.kind}`} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} strokeWidth={unit * (l.kind === 'cut' ? (doc ? 0.9 : 6) : doc ? 0.4 : 2)} strokeDasharray={l.kind === 'fold' ? doc ? `${unit * 2} ${unit * 2}` : `${unit * 6} ${unit * 5}` : undefined} />
      ))}
    </svg>
  );
}
