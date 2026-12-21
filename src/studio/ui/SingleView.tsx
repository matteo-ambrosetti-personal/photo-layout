import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState, type DragEvent, type CSSProperties, type PointerEvent } from 'react';
import { contentOf, inPair, isCover, ownerOf, partnerOf } from '../book';
import { frameAt, pageArt } from '../pageArt';
import { measurer, usePlan, useStudio, useStudioState } from './context';
import { IconButton } from './controls';
import { DRAG_ORDER, dragOrder, pageName } from './Flatplan';
import { PageArtView } from './PageArtView';
import { tip } from './Tip';
import { PagePanel } from './PagePanel';

/** One page at a time: the page itself, every page in a bar below, and all its settings beside it. */
export function SingleView() {
  const studio = useStudio();
  const plan = usePlan();
  const { count, page } = useStudioState((s) => ({ count: s.doc.count, page: s.selected ?? 1 }));
  const pages = [...Array.from({ length: count }, (_, i) => i + 1), ...(plan.poster ? [0] : [])];
  const at = pages.indexOf(page);
  const go = (i: number) => pages[i] !== undefined && studio.select(pages[i]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, dialog, .rail')) return;
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      if (e.shiftKey && page) studio.movePage(page, page + step);
      else go(at + step);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
      <main>
        <section className="stage-view is-single" aria-label="Single page">
          <h2 className="stage-name" aria-live="polite">
            {pageName(page, count)}
          </h2>
          <div className="stage-row">
            <IconButton icon={ChevronLeft} label="Previous page" disabled={at <= 0} onClick={() => go(at - 1)} />
            <PageStage page={page} />
            <IconButton icon={ChevronRight} label="Next page" disabled={at >= pages.length - 1} onClick={() => go(at + 1)} />
          </div>
        </section>
      </main>
      <PageBar pages={pages} page={page} />
      <PagePanel page={page} />
    </>
  );
}

function PageStage({ page }: { page: number }) {
  const studio = useStudio();
  const plan = usePlan();
  const { doc, frame } = useStudioState((s) => ({ doc: s.doc, frame: s.frame }));
  const id = useId();
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; frame: number } | null>(null);
  const size = page === 0 ? plan.sheet : plan.page;
  const src = contentOf(doc, ownerOf(doc, page));
  const across = page > 0 && src.across !== null && !!src.frames[src.across]?.photo;
  const pair = [page, page > 0 ? partnerOf(page, doc.count) : 0];
  const right = pair.find((p) => p === 1 || (p !== doc.count && p % 2 === 1)) ?? page;
  const left = across ? pair.find((p) => p !== right)! : page;
  const w = across ? size.w * 2 : size.w;
  const art = pageArt(doc, page, size, measurer());
  const chosen = art.frames.length > 1 ? art.frames.find((f) => f.index === frame)?.box : undefined;

  const point = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const mm = w / box.width;
    // Measured from the corner of the page that is being edited.
    return { x: (e.clientX - box.x) * mm - (across && page === right ? size.w : 0), y: (e.clientY - box.y) * mm, mm };
  };
  /** The empty place for words at a point, or -1. */
  const wordsAt = (x: number, y: number) => (page > 0 && isCover(doc, page) ? -1 : contentOf(doc, page).place === 'gaps' ? art.gaps.findIndex((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) : -1);
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    const { x, y } = point(e);
    if (wordsAt(x, y) >= 0) return;
    const index = frameAt(art, x, y);
    studio.select(page, index);
    const f = src.frames[index];
    if (!f?.photo) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, cx: f.cx, cy: f.cy, frame: index };
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    const p = art.photos.find((q) => q.index === d?.frame);
    if (!d || !p) return;
    const { mm } = point(e);
    // The photo follows the pointer and stops when its edge reaches the frame.
    const clamp = (v: number, whole: number, part: number) => (whole <= part ? 0.5 : Math.min(1 - part / whole / 2, Math.max(part / whole / 2, v)));
    studio.setFrame({ page, frame: d.frame }, { cx: clamp(d.cx - ((e.clientX - d.x) * mm) / p.display.w, p.display.w, p.frame.w), cy: clamp(d.cy - ((e.clientY - d.y) * mm) / p.display.h, p.display.h, p.frame.h) }, 'move');
  };

  return (
    <div className="stage-fit">
      <svg
        className={`page-stage${art.photos.length ? ' can-move' : ''}`}
        viewBox={`0 0 ${w} ${size.h}`}
        style={{ '--ratio': w / size.h } as CSSProperties}
        role="img"
        aria-label={`${pageName(page, doc.count)}. Drag a photo to move it in its frame.`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={(e) => {
          drag.current = null;
          const { x, y } = point(e);
          document.querySelector<HTMLElement>(`[data-words="${wordsAt(x, y)}"]`)?.focus();
        }}
        onPointerCancel={() => (drag.current = null)}
      >
        <PageArtView doc={doc} page={across ? left : page} size={size} id={`${id}-l`} hints wordHints={!isCover(doc, page)} />
        {across && (
          <g transform={`translate(${size.w} 0)`}>
            <PageArtView doc={doc} page={right} size={size} id={`${id}-r`} hints />
            <line className="preview-fold" y2={size.h} strokeWidth={size.h / 400} />
          </g>
        )}
        {chosen && <rect className="chosen-place" x={chosen.x} y={chosen.y} width={chosen.w} height={chosen.h} strokeWidth={size.h / 200} />}
      </svg>
    </div>
  );
}

/** Every page in reading order. Dragging one moves it; a page under a photo that runs across takes its neighbour along. */
function PageBar({ pages, page }: { pages: number[]; page: number }) {
  const studio = useStudio();
  const plan = usePlan();
  const doc = useStudioState((s) => s.doc);
  const id = useId();
  const current = useRef<HTMLButtonElement>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const [drop, setDrop] = useState<{ page: number; side: 'before' | 'after' | 'on' } | null>(null);
  const onOver = (e: DragEvent<HTMLElement>, p: number) => {
    if (!dragged || !p || !e.dataTransfer.types.includes(DRAG_ORDER)) return;
    e.preventDefault();
    const b = e.currentTarget.getBoundingClientRect();
    const side = inPair(doc, dragged) ? 'on' : e.clientX < b.x + b.width / 2 ? 'before' : 'after';
    if (drop?.page !== p || drop.side !== side) setDrop({ page: p, side });
  };
  const onDrop = (e: DragEvent) => {
    if (!dragged || !drop) return;
    e.preventDefault();
    const { page: p, side } = drop;
    // Once the page is taken out, the ones after it stand one place earlier.
    const to = side === 'on' ? p : side === 'before' ? (dragged < p ? p - 1 : p) : dragged > p ? p + 1 : p;
    studio.movePage(dragged, to);
    end();
  };
  const end = () => {
    setDragged(null);
    setDrop(null);
  };
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [page]);
  return (
    <nav className="strip page-bar" aria-label="All pages">
      <ul>
        {pages.map((p) => {
          const size = p === 0 ? plan.sheet : plan.page;
          return (
            <li key={p} className={drop?.page === p ? `is-${drop.side}` : dragged === p ? 'is-dragged' : undefined} onDragOver={(e) => onOver(e, p)} onDrop={onDrop}>
              <button type="button" ref={p === page ? current : undefined} aria-label={pageName(p, doc.count)} aria-current={p === page ? 'page' : undefined} draggable={p > 0}
                onDragStart={(e) => {
                  dragOrder(e, p);
                  setDragged(p);
                }}
                onDragEnd={end}
                onClick={() => studio.select(p)}
                {...tip(pageName(p, doc.count), p ? 'Drag to move it. Shift and an arrow key do the same.' : undefined)}
              >
                <svg viewBox={`0 0 ${size.w} ${size.h}`} style={{ aspectRatio: size.w / size.h }} aria-hidden>
                  <PageArtView doc={doc} page={p} size={size} id={`${id}-${p}`} />
                </svg>
                <span>{p === 0 || p === 1 || p === doc.count ? pageName(p, doc.count) : p}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
