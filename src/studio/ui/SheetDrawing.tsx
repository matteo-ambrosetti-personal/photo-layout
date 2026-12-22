import { useId } from 'react';
import type { Shift } from '../thickness';
import type { BookDoc, PrintSide, Size } from '../types';
import { PageArtView } from './PageArtView';

/** One side of a printed sheet: panels with the cover marked and numbers unless `bare`, or the real pages when a book is given. */
export function SheetDrawing({ side, sheet, doc, shift, label, bare, ghost }: { side: PrintSide; sheet: Size; doc?: BookDoc; shift?: (page: number) => Shift; label?: string; bare?: boolean; ghost?: { times: number } }) {
  const id = useId();
  const unit = Math.min(sheet.w, sheet.h) / 100;
  return (
    <svg className="sheet-drawing" viewBox={bare ? `${-2 * unit} ${-2 * unit} ${sheet.w + 4 * unit} ${sheet.h + 4 * unit}` : `0 0 ${sheet.w} ${sheet.h}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <rect className="sheet-paper" width={sheet.w} height={sheet.h} />
      {side.slots.map((s) => {
        const flip = s.turned ? ` rotate(180 ${s.w / 2} ${s.h / 2})` : '';
        return (
          <g key={s.page} transform={`translate(${s.x} ${s.y})${flip}`}>
            {doc ? (
              <>
                <PageArtView doc={doc} page={s.page} size={s} id={`${id}-${s.page}`} shift={shift?.(s.page)} />
                {ghost && shift && s.page > 0 && <Push size={s} turned={s.turned} mm={shift(s.page).page} u={Math.min(s.w, s.h, Math.min(sheet.w, sheet.h) * 0.45) / 100} {...ghost} />}
              </>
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

/**
 * How far a page's picture is pushed, and which way: a band as wide as the move, `times` larger than it is, along
 * the edge the picture moves away from, with an arrow and the distance.
 */
function Push({ size, u, turned, mm, times }: { size: Size; u: number; turned: boolean; mm: number; times: number }) {
  const still = Math.abs(mm) < 0.005;
  const way = Math.sign(mm);
  const wide = Math.abs(mm) * times;
  const [x, y] = [way > 0 ? 0 : size.w - wide, size.h / 2];
  const from = way > 0 ? wide : size.w - wide;
  const tip = from + way * 20 * u;
  const arrow = `M${from} ${y}H${tip}m${-way * 6 * u} ${-6 * u}l${way * 6 * u} ${6 * u}l${-way * 6 * u} ${6 * u}`;
  // The number stands beside the arrow, upright on the sheet.
  const at = still ? size.w / 2 : tip + way * 21 * u;
  return (
    <g className="push">
      {!still && (
        <>
          <rect className="push-band" x={x} width={wide} height={size.h} />
          <path className="push-halo" strokeWidth={6 * u} d={arrow} />
          <path className="push-arrow" strokeWidth={2.6 * u} d={arrow} />
        </>
      )}
      <g transform={`translate(${at} ${y})${turned ? ' rotate(180)' : ''}`}>
        <rect className="push-tag" x={-17 * u} y={-7 * u} width={34 * u} height={14 * u} rx={7 * u} />
        <text textAnchor="middle" dominantBaseline="central" fontSize={8 * u}>
          {still ? 'stays' : `${Math.abs(mm).toFixed(2)} mm`}
        </text>
      </g>
    </g>
  );
}
