import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import type { Size } from '../types';
import { usePlan, useStudioState } from './context';
import { IconButton } from './controls';
import { pageName } from './Flatplan';
import { PageArtView } from './PageArtView';

const TURN_MS = 600;

type Opening = [number | null, number | null];

/** The closed book, each pair of pages, then the back. */
const openings = (count: number): Opening[] => [[null, 1], ...Array.from({ length: count / 2 - 1 }, (_, i): Opening => [2 + 2 * i, 3 + 2 * i]), [count, null]];

/** The finished book, to leaf through. */
export function BookView() {
  const { page } = usePlan();
  const count = useStudioState((s) => s.doc.count);
  const list = openings(count);
  const [place, setAt] = useState(0);
  const at = Math.min(place, list.length - 1);
  const [turn, setTurn] = useState<{ to: number; ahead: boolean } | null>(null);
  const timer = useRef(0);
  const stage = useRef<HTMLElement>(null);
  useEffect(() => {
    // The arrow keys turn pages at once, instead of moving along the view buttons.
    stage.current?.focus({ preventScroll: true });
    return () => window.clearTimeout(timer.current);
  }, []);

  const go = (to: number) => {
    if (turn || to < 0 || to >= list.length || to === at) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setAt(to);
    setTurn({ to, ahead: to > at });
    timer.current = window.setTimeout(() => {
      setAt(to);
      setTurn(null);
    }, TURN_MS);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, dialog')) return;
      if (e.key === 'ArrowRight') go(at + 1);
      if (e.key === 'ArrowLeft') go(at - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const now = list[at];
  const next = turn ? list[turn.to] : now;
  // While a leaf turns, the pages underneath already show where it is going.
  const left = turn && !turn.ahead ? next[0] : now[0];
  const right = turn?.ahead ? next[1] : now[1];
  const [l, r] = next;
  const name = l && r ? `Pages ${l} and ${r}` : pageName((l ?? r)!, count);
  return (
    <section ref={stage} tabIndex={-1} className="book" aria-label="The finished book" style={{ '--ratio': (page.w * 2) / page.h, '--turn': `${TURN_MS}ms` } as CSSProperties}>
      <div className="book-row">
        <IconButton icon={ChevronLeft} label="Previous pages" disabled={at === 0} onClick={() => go(at - 1)} />
        <div className={`book-stage${next[0] ? '' : ' is-front'}${next[1] ? '' : ' is-back'}`}>
          <Face page={left} size={page} className="is-left" onClick={() => go(at - 1)} />
          <Face page={right} size={page} className="is-right" onClick={() => go(at + 1)} />
          {turn && (
            <div key={turn.to} className={`leaf ${turn.ahead ? 'is-ahead' : 'is-behind'}`}>
              <Face page={turn.ahead ? now[1] : next[1]} size={page} className="is-right" />
              <Face page={turn.ahead ? next[0] : now[0]} size={page} className="is-left" />
            </div>
          )}
        </div>
        <IconButton icon={ChevronRight} label="Next pages" disabled={at === list.length - 1} onClick={() => go(at + 1)} />
      </div>
      <div className="book-place">
        <input type="range" aria-label="Place in the book" min={0} max={list.length - 1} value={turn ? turn.to : at} onChange={(e) => !turn && setAt(Number(e.target.value))} />
        <p aria-live="polite">{name}</p>
      </div>
    </section>
  );
}

function Face({ page, size, className, onClick }: { page: number | null; size: Size; className: string; onClick?: () => void }) {
  const doc = useStudioState((s) => s.doc);
  const id = useId();
  return (
    <div className={`face ${className}${page ? '' : ' is-none'}`} onClick={onClick}>
      {page && (
        <svg viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden>
          <PageArtView doc={doc} page={page} size={size} id={id} />
        </svg>
      )}
    </div>
  );
}
