import { useMemo } from 'react';
import { PAPERS, sheetSize } from '../book';
import { BOOK_FONTS } from '../fonts';
import type { Design } from '../types';
import { Choice } from './Choice';
import { useStudio, useStudioState } from './context';
import { Toggle } from './PagePanel';
import { SheetDrawing } from './SheetDrawing';

/** The choices that shape the whole book. */
export function BookPanel() {
  const studio = useStudio();
  const doc = useStudioState((s) => s.doc);
  const design = studio.kind.designs.find((d) => d.id === doc.design) ?? studio.kind.designs[0];
  const { min, max, step } = design.pages;
  const hasWords = doc.pages.slice(0, doc.count).some((p) => p.text.trim()) || (doc.poster && !!doc.posterPage.text.trim());
  return (
    <section className="panel book-panel" aria-label={`The ${studio.kind.noun}`}>
      <fieldset>
        <legend>Design</legend>
        <div className="designs">
          {studio.kind.designs.map((d) => (
            <DesignOption key={d.id} design={d} checked={d === design} />
          ))}
        </div>
      </fieldset>

      {min !== max && (
        <div className="field stepper">
          <span id="pages-label">Pages</span>
          <div role="group" aria-labelledby="pages-label">
            <button type="button" aria-label={`${step} fewer pages`} disabled={doc.count <= min} onClick={() => studio.setCount(doc.count - step)}>
              −
            </button>
            <output>{doc.count}</output>
            <button type="button" aria-label={`${step} more pages`} disabled={doc.count >= max} onClick={() => studio.setCount(doc.count + step)}>
              +
            </button>
          </div>
        </div>
      )}
      <Choice label="Paper" value={doc.paper} options={PAPERS.map((p) => [p.id, p.name])} onChange={(paper) => studio.edit((d) => ({ ...d, paper }))} />
      <Toggle label="White border" checked={doc.border} onChange={(border) => studio.edit((d) => ({ ...d, border }))} />
      {!doc.border && <p className="hint">Most home printers leave about 4 mm white at the edge of the sheet.</p>}
      {design.posterBack && <Toggle label="Poster on the back" checked={doc.poster} onChange={studio.setPoster} />}
      {hasWords && (
        <label className="field">
          <span>Lettering</span>
          <select value={doc.font} style={{ fontFamily: `"${doc.font}"` }} onChange={(e) => studio.edit((d) => ({ ...d, font: e.target.value }))}>
            {BOOK_FONTS.map((f) => (
              <option key={f.family} value={f.family}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
      )}
    </section>
  );
}

function DesignOption({ design, checked }: { design: Design; checked: boolean }) {
  const { setDesign } = useStudio();
  const sheet = sheetSize(design, 'a4');
  const side = useMemo(() => design.sheets(sheet, design.pages.start)[0].front, [design, sheet]);
  return (
    <label className="design">
      <input type="radio" name="design" checked={checked} onChange={() => setDesign(design.id)} />
      <span className="design-art">
        <SheetDrawing side={side} sheet={sheet} />
      </span>
      <span className="design-words">
        <strong>{design.name}</strong>
        <small>{design.summary}</small>
      </span>
    </label>
  );
}
