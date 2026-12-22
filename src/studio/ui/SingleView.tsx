import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type DragEvent, type CSSProperties, type PointerEvent } from 'react';
import { contentOf, inPair, isCover, ownerOf, partnerOf } from '../book';
import { filmPlace } from '../films';
import { extraAt, extraBox, extrasArt, thin } from '../extras';
import { frameAt, pageArt } from '../pageArt';
import { smooth } from '../pens';
import type { Brushes, Tool } from '../store';
import type { Extra, Mark } from '../types';
import { measurer, usePlan, useStudio, useStudioState } from './context';
import { IconButton } from './controls';
import { DRAG_ORDER, dragOrder, pageName } from './Flatplan';
import { Fine, Lines, PageArtView, Pieces } from './PageArtView';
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
      if (e.key === 'Escape') return studio.take(null);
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

/** The line a tool draws, but for where it goes. */
const brush = (tool: Tool | null, b: Brushes): Pick<Mark, 'pen' | 'color' | 'size' | 'opacity' | 'text'> =>
  tool === 'words' ? { pen: 'words', color: b.wordsColor, size: b.wordsPt, text: b.words.trim() || 'Look closer' } : tool === 'colour' ? { pen: 'colour', color: '#ffffff', size: b.reveal } : { pen: b.pen, color: b.color, size: b.size, opacity: b.opacity };

/** The end of a straight line. It settles on level, upright and diagonal when it is nearly so. */
function straight(a: [number, number], b: [number, number]): [number, number] {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const angle = Math.atan2(dy, dx);
  const even = (Math.round(angle / (Math.PI / 4)) * Math.PI) / 4;
  if (Math.abs(angle - even) > 0.06) return b;
  const long = Math.hypot(dx, dy);
  return [a[0] + Math.cos(even) * long, a[1] + Math.sin(even) * long];
}

/** Width of the paper seen under the magnifier: with its size in the styles, about eight times life size. */
const LOUPE_MM = 7;

function PageStage({ page }: { page: number }) {
  const studio = useStudio();
  const plan = usePlan();
  const { doc, frame, tool, extra, brushes, film } = useStudioState((s) => ({ doc: s.doc, frame: s.frame, tool: s.tool, extra: s.extra, brushes: s.brushes, film: s.film }));
  const id = useId();
  const [line, setLine] = useState<[number, number][] | null>(null);
  const [loupe, setLoupe] = useState<{ x: number; y: number; mmX: number; mmY: number } | null>(null);
  const item = useRef<{ page: number; id: string; dx: number; dy: number } | { page: number; id: string; x: number; y: number; points: Mark['points'] } | null>(null);
  const playing = useRef<{ dx: number; dy: number; side: number } | null>(null);
  const rubbing = useRef(false);
  /** Kept while a line grows, so it does not change its looks under the hand or when it is let go. */
  const [seed, setSeed] = useState('');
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

  const drawing = useMemo(
    () => line && extrasArt({ ...contentOf(doc, page), extras: [{ kind: 'mark', id: 'now', points: line.map(([x, y]) => [x / size.w, y / size.h]), seed, ...brush(tool, brushes) }] }, size, 0, measurer()),
    [line, doc, page, size, tool, brushes, seed],
  );

  const point = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const mm = w / box.width;
    // Measured from the corner of the page that is being edited.
    return { x: (e.clientX - box.x) * mm - (across && page === right ? size.w : 0), y: (e.clientY - box.y) * mm, mm };
  };
  /** The empty place for words at a point, or -1. */
  const wordsAt = (x: number, y: number) => (page > 0 && isCover(doc, page) ? -1 : contentOf(doc, page).place === 'gaps' ? art.gaps.findIndex((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) : -1);
  // Both pages under a photo that runs across can be drawn on. `off` is how far each lies from the one being edited.
  const shown = across ? [left, right].map((p) => ({ p, off: (p === right ? size.w : 0) - (page === right ? size.w : 0) })) : [{ p: page, off: 0 }];
  const short = Math.min(size.w, size.h);
  /** The flick-book's picture on the pages in view. Moving one moves it on every page. */
  const films = shown.flatMap(({ p, off }) => {
    const side = p % 2 ? ('odd' as const) : ('even' as const);
    const film = doc.films[side];
    if (!film || p < 1 || isCover(doc, p)) return [];
    const at = filmPlace(film, p, size);
    return [{ p, side, film, at: { ...at, x: at.x + off } }];
  });
  /** The line being drawn, as it would be kept on a page. */
  const mark = (points: [number, number][], off = 0): Mark => ({
    kind: 'mark',
    id: crypto.randomUUID(),
    points: thin(points.map(([x, y]) => [(x - off) / size.w, y / size.h]), 0.004),
    seed,
    ...brush(tool, brushes),
  });
  const find = (x: number, y: number, only?: 'items') => {
    const near = Math.max(1.5, size.h / 60);
    for (const { p, off } of shown) {
      const e = extraAt(contentOf(doc, p), size, x - off, y, near, measurer(), only);
      if (e) return { page: p, e, off };
    }
  };
  const rub = (x: number, y: number) => {
    const hit = find(x, y);
    if (hit) studio.removeExtra(hit.page, hit.e.id, 'erase');
  };
  const place = (x: number, y: number) => {
    const at = { id: crypto.randomUUID(), text: '', x: x / size.w, y: y / size.h };
    const made: Extra = tool === 'secret' ? { ...at, kind: 'secret', size: 60 } : { ...at, kind: 'tiny', pt: brushes.wordsPt, color: '#111111' };
    studio.addExtra([page], () => made);
    studio.take(null);
    studio.pickExtra(made.id);
  };
  const look = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const k = w / box.width;
    setLoupe({ x: e.clientX, y: e.clientY, mmX: (e.clientX - box.x) * k, mmY: (e.clientY - box.y) * k });
  };
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    const { x, y } = point(e);
    if (tool === 'loupe') return look(e);
    if (tool === 'pen' || tool === 'colour' || tool === 'words') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setSeed(crypto.randomUUID());
      return setLine([[x, y]]);
    }
    if (tool === 'erase') {
      e.currentTarget.setPointerCapture(e.pointerId);
      rubbing.current = true;
      return rub(x, y);
    }
    const hit = find(x, y, 'items');
    if (hit) {
      if (hit.page !== page) studio.select(hit.page);
      studio.take(null);
      studio.pickExtra(hit.e.id);
      e.currentTarget.setPointerCapture(e.pointerId);
      if (hit.e.kind === 'mark') item.current = { page: hit.page, id: hit.e.id, x, y, points: hit.e.points };
      else item.current = { page: hit.page, id: hit.e.id, dx: hit.e.x * size.w + hit.off - x, dy: hit.e.y * size.h - y };
      return;
    }
    if (tool === 'tiny' || tool === 'secret') return place(x, y);
    if (extra) studio.pickExtra(null);
    const held = films.find(({ at }) => Math.hypot(at.x - x, at.y - y) <= at.r);
    if (held) {
      e.currentTarget.setPointerCapture(e.pointerId);
      playing.current = { dx: held.at.x - x, dy: held.at.y - y, side: held.p };
      return;
    }
    if (wordsAt(x, y) >= 0) return;
    const index = frameAt(art, x, y);
    studio.select(page, index);
    const f = src.frames[index];
    if (!f?.photo) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, cx: f.cx, cy: f.cy, frame: index };
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (tool === 'loupe') return look(e);
    if (line) {
      const { x, y, mm } = point(e);
      if (e.shiftKey) return setLine([line[0], straight(line[0], [x, y])]);
      const last = line[line.length - 1];
      if (Math.hypot(x - last[0], y - last[1]) > 2 * mm) setLine([...line, [x, y]]);
      return;
    }
    if (playing.current) {
      const { x, y } = point(e);
      const { dx, dy, side } = playing.current;
      const { off } = shown.find((s) => s.p === side)!;
      const part = (x + dx - off) / size.w;
      const which = side % 2 ? ('odd' as const) : ('even' as const);
      const r = (doc.films[which]?.size ?? 0) / 200;
      const inside = (v: number, long: number) => Math.min(1 - (r * short) / long, Math.max((r * short) / long, v));
      return studio.edit((d) => ({ ...d, films: { ...d.films, [which]: d.films[which] && { ...d.films[which], x: inside(side % 2 ? 1 - part : part, size.w), y: inside((y + dy) / size.h, size.h) } } }), 'film-move');
    }
    if (rubbing.current) {
      const { x, y } = point(e);
      return rub(x, y);
    }
    if (item.current) {
      const { x, y } = point(e);
      const held = item.current;
      if ('points' in held) {
        const [mx, my] = [(x - held.x) / size.w, (y - held.y) / size.h];
        // A click with a shaky hand picks the line and leaves it where it is.
        if (Math.hypot(mx, my) > 0.01) studio.setExtra(held.page, held.id, { points: held.points.map(([a, b]) => [a + mx, b + my]) }, 'extra-move');
        return;
      }
      const { page: p, id: which, dx, dy } = held;
      const own = (p === right ? size.w : 0) - (page === right ? size.w : 0);
      const inside = (v: number) => Math.min(0.99, Math.max(0.01, v));
      return studio.setExtra(p, which, { x: inside((x + dx - (across ? own : 0)) / size.w), y: inside((y + dy) / size.h) }, 'extra-move');
    }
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
        className={`page-stage${tool ? ` has-tool is-${tool}` : art.photos.length ? ' can-move' : ''}`}
        viewBox={`0 0 ${w} ${size.h}`}
        style={{ '--ratio': w / size.h } as CSSProperties}
        role="img"
        aria-label={`${pageName(page, doc.count)}. Drag a photo to move it in its frame.`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerLeave={() => setLoupe(null)}
        onPointerUp={(e) => {
          drag.current = null;
          playing.current = null;
          rubbing.current = false;
          if (item.current) return void (item.current = null);
          if (line) {
            const wide = tool === 'words' ? 0 : ((tool === 'colour' ? brushes.reveal : brushes.size) / 200) * Math.min(size.w, size.h);
            const on = shown.filter(({ off }) => line.some(([x]) => x - off > -wide && x - off < size.w + wide));
            if (on.length) studio.addExtra(on.map((s) => s.p), (p) => mark(line, on.find((s) => s.p === p)!.off));
            return setLine(null);
          }
          if (tool) return;
          const { x, y } = point(e);
          document.querySelector<HTMLElement>(`[data-words="${wordsAt(x, y)}"]`)?.focus();
        }}
        onPointerCancel={() => {
          drag.current = null;
          item.current = null;
          playing.current = null;
          rubbing.current = false;
          setLine(null);
        }}
      >
        <PageArtView doc={doc} page={across ? left : page} size={size} id={`${id}-l`} hints fine wordHints={!isCover(doc, page)} />
        {across && (
          <g transform={`translate(${size.w} 0)`}>
            <PageArtView doc={doc} page={right} size={size} id={`${id}-r`} hints fine />
            <line className="preview-fold" y2={size.h} strokeWidth={size.h / 400} />
          </g>
        )}
        {chosen && <rect className="chosen-place" x={chosen.x} y={chosen.y} width={chosen.w} height={chosen.h} strokeWidth={size.h / 200} />}
        {shown.map(({ p }) => (
          <g key={p} transform={across && p === right ? `translate(${size.w} 0)` : undefined}>
            {!film &&
              contentOf(doc, p).extras.map((e) => e.id === extra && e.kind === 'mark' && <path key={e.id} className="picked-line" d={smooth(e.points.map(([x, y]) => [x * size.w, y * size.h]))} strokeWidth={size.h / 250} />)}
            {!film &&
              contentOf(doc, p).extras.map((e) => {
                const b = extraBox(e, size, measurer());
                const by = size.h / 90;
                return b && <rect key={e.id} className={`extra-place${e.id === extra ? ' is-on' : ''}`} x={b.x - by} y={b.y - by} width={b.w + 2 * by} height={b.h + 2 * by} strokeWidth={size.h / 400} />;
              })}
            {p === page && drawing && (
              <g opacity={tool === 'colour' ? 0.45 : 1}>
                <Pieces pieces={drawing.pieces} of={`${id}-${across && p === right ? 'r' : 'l'}`} />
                <Lines paths={[...drawing.paths, ...drawing.reveal]} />
                {drawing.fine.map((f, i) => (
                  <Fine key={i} art={f} letters />
                ))}
              </g>
            )}
          </g>
        ))}
        {!film &&
          !tool &&
          films.map(({ p, at }) => <circle key={p} className="film-place" cx={at.x + (across && page === right ? size.w : 0)} cy={at.y} r={at.r * 1.15} strokeWidth={size.h / 400} />)}
        {film && <rect className="film" width={w} height={size.h} />}
      </svg>
      {loupe && (
        <div className="loupe" aria-hidden style={{ left: loupe.x, top: loupe.y }}>
          <svg viewBox={`${loupe.mmX - LOUPE_MM / 2} ${loupe.mmY - LOUPE_MM / 2} ${LOUPE_MM} ${LOUPE_MM}`}>
            <PageArtView doc={doc} page={across ? left : page} size={size} id={`${id}-zl`} fine />
            {across && (
              <g transform={`translate(${size.w} 0)`}>
                <PageArtView doc={doc} page={right} size={size} id={`${id}-zr`} fine />
              </g>
            )}
          </svg>
        </div>
      )}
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
