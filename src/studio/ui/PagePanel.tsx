import { useEffect, useId, useRef, type CSSProperties, type PointerEvent } from 'react';
import { contentOf, isCovered, ownerOf, partnerOf } from '../book';
import { pageArt } from '../pageArt';
import type { TextSize } from '../types';
import { measurer, usePlan, useStudio, useStudioState } from './context';
import { pageName } from './Flatplan';
import { PageArtView } from './PageArtView';
import { Choice } from './Choice';

/** What can be done to the page that is selected: its photo, then its words. */
export function PagePanel({ page }: { page: number }) {
  const studio = useStudio();
  const plan = usePlan();
  const doc = useStudioState((s) => s.doc);
  const id = useId();
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const owner = page > 0 && isCovered(doc, page) ? ownerOf(page, doc.count) : page;
  const c = contentOf(doc, owner);
  const size = page === 0 ? plan.sheet : plan.page;
  const wide = owner > 0 && c.wide && !!c.photo;
  const other = owner > 0 ? partnerOf(owner, doc.count) : 0;
  const left = owner === 1 ? other : owner;
  const right = owner === 1 ? owner : other;
  const art = pageArt(doc, owner, size, measurer());
  const set = (patch: Parameters<typeof studio.setPage>[1], group?: string) => studio.setPage(owner, patch, group);

  useEffect(() => heading.current?.focus({ preventScroll: true }), [page]);

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || !art.photo) return;
    const box = e.currentTarget.getBoundingClientRect();
    const mmPerPx = (wide ? size.w * 2 : size.w) / box.width;
    const { display, frame } = art.photo;
    // The photo follows the pointer and stops when its edge reaches the frame.
    const clamp = (v: number, whole: number, part: number) => (whole <= part ? 0.5 : Math.min(1 - part / whole / 2, Math.max(part / whole / 2, v)));
    set({ cx: clamp(d.cx - ((e.clientX - d.x) * mmPerPx) / display.w, display.w, frame.w), cy: clamp(d.cy - ((e.clientY - d.y) * mmPerPx) / display.h, display.h, frame.h) }, 'move');
  };

  return (
    <section className="panel page-panel" aria-label="Selected page">
      <header className="panel-head">
        <h2 ref={heading} tabIndex={-1}>
          {wide ? `${pageName(left, doc.count)} and ${pageName(right, doc.count).toLowerCase()}` : pageName(owner, doc.count)}
        </h2>
        <button type="button" className="quiet" onClick={() => studio.select(null)}>
          Done
        </button>
      </header>

      <svg
        className={`page-preview${art.photo ? ' can-move' : ''}`}
        viewBox={`0 0 ${wide ? size.w * 2 : size.w} ${size.h}`}
        style={{ '--ratio': (wide ? size.w * 2 : size.w) / size.h } as CSSProperties}
        aria-hidden
        onPointerDown={(e) => {
          if (!art.photo) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, cx: c.cx, cy: c.cy };
        }}
        onPointerMove={onMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <PageArtView doc={doc} page={wide ? left : owner} size={size} id={`${id}-l`} />
        {wide && (
          <g transform={`translate(${size.w} 0)`}>
            <PageArtView doc={doc} page={right} size={size} id={`${id}-r`} />
            <line className="preview-fold" y2={size.h} strokeWidth={size.h / 300} />
          </g>
        )}
      </svg>

      {c.photo ? (
        <div className="group">
          {art.photo && art.photo.dpi < 150 && <p className="warn">This photo is small for this page and may print soft.</p>}
          <Choice label="Photo" value={c.fit} options={[['cover', 'Fill the page'], ['contain', 'Show it all']]} onChange={(fit) => set({ fit, zoom: 1, cx: 0.5, cy: 0.5 })} />
          <label className="field">
            <span>Zoom</span>
            <input type="range" min={1} max={3} step={0.01} value={c.zoom} onChange={(e) => set({ zoom: Number(e.target.value) }, 'zoom')} />
          </label>
          {owner > 0 && <Toggle label="Across both pages" checked={wide} onChange={(on) => studio.setWide(owner, on)} />}
          <div className="row">
            <button type="button" onClick={() => set({ turn: ((c.turn + 90) % 360) as typeof c.turn, cx: 0.5, cy: 0.5 })}>
              Rotate
            </button>
            <button type="button" onClick={() => studio.putPhoto(owner, null)}>
              Take out
            </button>
          </div>
        </div>
      ) : (
        <p className="hint">{doc.photos.length ? 'Pick a photo below, or write something.' : 'Add photos, or write something.'}</p>
      )}

      <div className="group">
        <label className="field">
          <span>Words</span>
          <textarea rows={2} value={c.text} placeholder={owner === 1 ? 'Title' : 'Caption'} onChange={(e) => set({ text: e.target.value }, 'text')} />
        </label>
        {c.text.trim() && (
          <>
            <Choice<TextSize> label="Size" value={c.size} options={[['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]} onChange={(size) => set({ size })} />
            {c.photo && <Choice label="Place" value={c.place} options={[['below', 'Under the photo'], ['over', 'On the photo']]} onChange={(place) => set({ place })} />}
            {c.photo && c.place === 'over' && <Choice label="Colour" value={c.ink} options={[['light', 'White'], ['dark', 'Black']]} onChange={(ink) => set({ ink })} />}
          </>
        )}
      </div>
    </section>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
