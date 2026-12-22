import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { usePlan, useStudio, useStudioState } from './context';
import { IconButton, Segments } from './controls';
import { ShiftArrow } from './glyphs';
import { NestDrawing } from './Rail';
import { SheetDrawing } from './SheetDrawing';

const TIMES = [1, 2, 5, 10, 20, 50, 100];

/** The sheets as they come out of the printer, one side at a time, as large as fits. */
export function SheetView() {
  const studio = useStudio();
  const plan = usePlan();
  const { doc, showShift } = useStudioState((s) => ({ doc: s.doc, showShift: s.showShift }));
  const [at, setAt] = useState('0');
  const many = plan.sheets.length > 1;
  const sides = plan.sheets.flatMap((s, i) => (['front', 'back'] as const).flatMap((side) => (s[side] ? [{ art: s[side], name: `${many ? `Sheet ${i + 1}, ` : ''}${many ? side : side === 'front' ? 'Front' : 'Back'}` }] : [])));
  const index = Math.min(Number(at), sides.length - 1);
  const now = sides[index];
  const held = plan.design.gutterMm;
  // Real shifts are fractions of a millimetre: enlarge the largest to under a tenth of the page.
  const most = Math.max(...Array.from({ length: doc.count }, (_, i) => Math.abs(plan.shift(i + 1).page)));
  const times = most > 0 ? [...TIMES].reverse().find((t) => t * most <= plan.page.w * 0.08) ?? 1 : 1;
  const ghost = showShift && most > 0 ? { times } : undefined;
  return (
    <section className="stage-view" aria-label="Printed sheet">
      <div className="stage-fit">
        <div className="sheet-stage" style={{ '--ratio': plan.sheet.w / plan.sheet.h } as CSSProperties}>
          <SheetDrawing side={now.art} sheet={plan.sheet} doc={doc} shift={plan.shift} ghost={ghost} label={now.name} />
        </div>
      </div>
      <div className="stage-foot">
        {sides.length > 1 && sides.length <= 4 && <Segments label="Side" value={String(index)} options={sides.map((s, i) => ({ value: String(i), label: s.name }))} onChange={setAt} />}
        {sides.length > 4 && (
          <div className="stepper">
            <IconButton icon={ChevronLeft} label="Previous side" disabled={index === 0} onClick={() => setAt(String(index - 1))} />
            <output aria-label="Side">{now.name}</output>
            <IconButton icon={ChevronRight} label="Next side" disabled={index === sides.length - 1} onClick={() => setAt(String(index + 1))} />
          </div>
        )}
        {most > 0 && <IconButton icon={ShiftArrow} label={held ? 'Show the shift' : 'Show the paper shift'} what={`How far each picture moves to ${held ? 'keep clear of the binding' : "make up for the paper's thickness"}`} pressed={showShift} onClick={() => studio.setShowShift(!showShift)} />}
        {ghost && (
          <div className="shift-why">
            <p className="hint">
              <span className="shift-key" aria-hidden />
              Each picture moves this far{held ? ', clear of the binding' : ''}{times > 1 && `, drawn ${times} times larger`}.
            </p>
            {plan.design.folds?.(doc.count).trimmed && (
              <>
                <figure>
                  <NestDrawing layers={4} corrected={false} />
                  <figcaption>Without the shift</figcaption>
                </figure>
                <figure>
                  <NestDrawing layers={4} corrected />
                  <figcaption>With it</figcaption>
                </figure>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
