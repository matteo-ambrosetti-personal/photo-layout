import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { bookPages, pagesOnSheet, readingOpenings } from '../../model/bookPages';
import { technique } from '../../model/techniques';
import type { Photo, Project } from '../../model/types';
import type { PageMap } from '../../model/bookPages';
import { FaceView, type Face } from './PageView';

export interface Opening {
  left: Face | null;
  right: Face | null;
}

const TURN_MS = 650;

/** The book's openings in reading order, with the cover around them when the album has one. */
export function openingsFor(project: Project, map: PageMap): Opening[] {
  const pages = readingOpenings(map.pages.length).map((o) => ({
    left: o.left ? ({ kind: 'page', n: o.left } as Face) : null,
    right: o.right ? ({ kind: 'page', n: o.right } as Face) : null,
  }));
  if (!project.sheets.some((s) => s.kind === 'cover')) return pages;
  return [{ left: null, right: { kind: 'cover', which: 'front' } }, ...pages, { left: { kind: 'cover', which: 'back' }, right: null }];
}

/** Layout step, "Finished book": leaf through the book as it will be read. */
export function FinishedBook({ width, height }: { width: number; height: number }) {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const sheetIndex = useUI((s) => Math.min(s.sheetIndex, project.sheets.length - 1));
  const map = useMemo(() => bookPages(project), [project]);
  const t = technique(project.production.techniqueId);
  if (t.id === 'accordion' || t.id === 'flag-book') return <Strip project={project} photos={photos} map={map} width={width} height={height} />;
  return <Flip project={project} photos={photos} map={map} sheetIndex={sheetIndex} width={width} height={height} />;
}

function Flip({ project, photos, map, sheetIndex, width, height }: { project: Project; photos: Record<string, Photo>; map: PageMap; sheetIndex: number; width: number; height: number }) {
  const openings = useMemo(() => openingsFor(project, map), [project, map]);
  const startAt = useMemo(() => {
    const nums = pagesOnSheet(map, sheetIndex).map((p) => p.number);
    const i = openings.findIndex((o) => (o.left?.kind === 'page' && nums.includes(o.left.n)) || (o.right?.kind === 'page' && nums.includes(o.right.n)));
    return Math.max(0, i);
  }, [openings, map, sheetIndex]);
  const f = project.format;
  return <FlipBook openings={openings} startAt={startAt} aspect={f.widthMm / f.heightMm} width={width} height={height} render={(x, w) => <FaceView project={project} photos={photos} map={map} face={x} widthPx={w} quality="proxy" />} />;
}

/** Leafing through openings of pages drawn by `render`, with a page-turn animation. */
export function FlipBook({
  openings,
  startAt = 0,
  aspect,
  width,
  height,
  render,
  note = 'Use the arrow keys to turn the pages. Covers and the insides of covers are not shown as pages.',
  allKeys = false,
  onAt,
}: {
  openings: Opening[];
  startAt?: number;
  aspect: number;
  width: number;
  height: number;
  render: (face: Face, widthPx: number) => React.ReactNode;
  note?: string;
  /** Space, Page Up/Down, Home and End turn the pages too (the full-screen preview). */
  allKeys?: boolean;
  /** Told the opening shown after each turn. */
  onAt?(i: number): void;
}) {
  const [at, setAtState] = useState(startAt);
  const setAt = (n: number) => {
    setAtState(n);
    onAt?.(n);
  };
  const [turn, setTurn] = useState<null | { to: number; dir: 1 | -1 }>(null);
  const timer = useRef<number>(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const i = Math.min(at, openings.length - 1);

  const go = (to: number) => {
    if (to < 0 || to >= openings.length || to === i || turn) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return setAt(to);
    setTurn({ to, dir: to > i ? 1 : -1 });
    timer.current = window.setTimeout(() => {
      setAt(to);
      setTurn(null);
    }, TURN_MS);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
      // The full-screen preview has the keys while it is open.
      if (!allKeys && useUI.getState().preview) return;
      const last = openings.length - 1;
      if (e.key === 'ArrowRight' || (allKeys && (e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)))) go(i + 1);
      else if (e.key === 'ArrowLeft' || (allKeys && (e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)))) go(i - 1);
      else if (allKeys && e.key === 'Home') go(0);
      else if (allKeys && e.key === 'End') go(last);
      else return;
      if (allKeys) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!openings.length) return null;
  const pageW = Math.max(60, Math.min((width - 120) / 2, (height - 130) * aspect));
  const pageH = pageW / aspect;
  const cur = openings[i];
  const next = turn ? openings[turn.to] : null;
  // While a leaf turns, the pages under it already show where it is going.
  const under = {
    left: turn && turn.dir === -1 ? next!.left : cur.left,
    right: turn && turn.dir === 1 ? next!.right : cur.right,
  };
  const face = (x: Face | null) => (x ? render(x, pageW) : null);
  const label = (o: Opening) => {
    const name = (x: Face | null) => (!x ? null : x.kind === 'cover' ? (x.which === 'front' ? 'Front cover' : 'Back cover') : `Page ${x.n}`);
    const l = name(o.left);
    const r = name(o.right);
    if (l && r && o.left?.kind === 'page' && o.right?.kind === 'page') return `Pages ${o.left.n}-${o.right.n}`;
    return l ?? r ?? '';
  };
  const closed = !cur.left || !cur.right;

  return (
    <div className="finished-book">
      <div className="fb-stage" style={{ width: pageW * 2, height: pageH }}>
        <div className={`fb-page left ${under.left ? '' : 'none'}`} style={{ width: pageW, height: pageH }}>
          {face(under.left)}
        </div>
        <div className={`fb-page right ${under.right ? '' : 'none'}`} style={{ width: pageW, height: pageH }}>
          {face(under.right)}
        </div>
        {!closed && <div className="fb-gutter" style={{ left: pageW - 18, height: pageH }} />}
        {turn && (
          <div
            className={`fb-leaf ${turn.dir === 1 ? 'next' : 'prev'}`}
            style={{
              width: pageW,
              height: pageH,
              left: turn.dir === 1 ? pageW : 0,
              animationDuration: `${TURN_MS}ms`,
            }}
          >
            <div className="fb-face front">{face(turn.dir === 1 ? cur.right : cur.left)}</div>
            <div className="fb-face back">{face(turn.dir === 1 ? next!.left : next!.right)}</div>
          </div>
        )}
      </div>
      <div className="row fb-controls">
        <button className="btn icon" aria-label="Previous pages" disabled={i === 0} onClick={() => go(i - 1)}>
          <ChevronLeft size={16} />
        </button>
        <input type="range" min={0} max={openings.length - 1} value={i} aria-label="Opening" onChange={(e) => !turn && setAt(Number(e.target.value))} />
        <button className="btn icon" aria-label="Next pages" disabled={i >= openings.length - 1} onClick={() => go(i + 1)}>
          <ChevronRight size={16} />
        </button>
        <span className="fb-label" aria-live="polite">
          {label(cur)}
        </span>
      </div>
      {note && <p className="faint small">{note}</p>}
    </div>
  );
}

/** An accordion opens into one long folded strip. */
function Strip({ project, photos, map, width, height }: { project: Project; photos: Record<string, Photo>; map: PageMap; width: number; height: number }) {
  const f = project.format;
  const n = map.pages.length;
  // The whole strip fits across the stage so the object reads at a glance; very long strips scroll.
  const fitW = (width - 100) / Math.max(1, n);
  const pageH = Math.max(80, Math.min(height - 170, 420, (fitW * f.heightMm) / f.widthMm));
  const pageW = (pageH * f.widthMm) / f.heightMm;
  return (
    <div className="finished-book strip">
      <div className="fb-strip" style={{ maxWidth: width - 40 }}>
        {map.pages.map((p, i) => (
          <div key={p.number} className={`fb-panel ${i % 2 ? 'odd' : 'even'}`} style={{ width: pageW, height: pageH }}>
            <FaceView project={project} photos={photos} map={map} face={{ kind: 'page', n: p.number }} widthPx={pageW} />
          </div>
        ))}
      </div>
      <p className="faint small">The {n} pages of the strip, opened out. It folds back and forth along the joins.</p>
    </div>
  );
}
