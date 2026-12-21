import { useId } from 'react';
import type { Shift } from '../thickness';
import type { BookDoc, PrintSide, Size } from '../types';
import { PageArtView } from './PageArtView';

/** One side of a printed sheet: panels with the cover marked and numbers unless `bare`, or the real pages when a book is given. */
export function SheetDrawing({ side, sheet, doc, shift, label, bare, ghost }: { side: PrintSide; sheet: Size; doc?: BookDoc; shift?: (page: number) => Shift; label?: string; bare?: boolean; ghost?: { times: number; inset: number } }) {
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
                <g opacity={ghost ? 0.4 : undefined}>
                  <PageArtView doc={doc} page={s.page} size={s} id={`${id}-${s.page}`} shift={shift?.(s.page)} />
                </g>
                {ghost && shift && s.page > 0 && <Ghost size={s} turned={s.turned} mm={shift(s.page).page} {...ghost} />}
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
 * How the paper's thickness moves a page's pictures. The solid outline is where they are printed;
 * the dashed one is where they would have been, with the distance drawn `times` larger than it is.
 */
function Ghost({ size, turned, mm, times, inset }: { size: Size; turned: boolean; mm: number; times: number; inset: number }) {
  const u = Math.min(size.w, size.h) / 100;
  const box = { y: inset, width: size.w - 2 * inset, height: size.h - 2 * inset };
  const move = mm * times;
  const [cx, cy] = [size.w / 2, size.h / 2];
  const from = cx - move + mm;
  const to = cx + mm;
  const head = Math.sign(mm) * Math.min(Math.abs(move), 3.5 * u);
  return (
    <g className="ghost" strokeWidth={u * 0.9}>
      {Math.abs(mm) >= 0.005 && (
        <>
          <rect className="ghost-before" x={inset + mm - move} {...box} strokeDasharray={`${3 * u} ${2 * u}`} />
          <rect className="ghost-after" x={inset + mm} {...box} />
          <path className="ghost-halo" strokeWidth={u * 3.2} d={`M${from} ${cy}H${to}m${-head} ${-3 * u}l${head} ${3 * u}l${-head} ${3 * u}`} />
          <path className="ghost-arrow" strokeWidth={u * 1.4} d={`M${from} ${cy}H${to}m${-head} ${-3 * u}l${head} ${3 * u}l${-head} ${3 * u}`} />
        </>
      )}
      <g transform={`translate(${cx} ${cy + 13 * u})${turned ? ' rotate(180)' : ''}`}>
        <rect className="ghost-tag" x={-15 * u} y={-5.5 * u} width={30 * u} height={11 * u} rx={2 * u} />
        <text textAnchor="middle" dominantBaseline="central" fontSize={7 * u}>
          {Math.abs(mm).toFixed(2)} mm
        </text>
      </g>
    </g>
  );
}
