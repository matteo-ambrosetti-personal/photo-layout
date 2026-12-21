import { GripVertical, SquarePen } from 'lucide-react';
import { useId, useState, type DragEvent, type MouseEvent } from 'react';
import { contentOf, isCover, isCovered, shownFrames, spreadsOf } from '../book';
import { frameAt, pageArt } from '../pageArt';
import type { Size } from '../types';
import { measurer, usePlan, useStudio, useStudioState } from './context';
import { IconButton } from './controls';
import { PageArtView } from './PageArtView';
import { tip } from './Tip';

export const DRAG_PHOTO = 'application/x-book-photo';
const DRAG_PAGE = 'application/x-book-page';
export const DRAG_ORDER = 'application/x-book-order';

export function pageName(page: number, count: number): string {
  return page === 0 ? 'Poster' : page === 1 ? 'Front' : page === count ? 'Back' : `Page ${page}`;
}

/** Every opening of the book in reading order. */
export function Flatplan() {
  const plan = usePlan();
  const count = useStudioState((s) => s.doc.count);
  return (
    <ol className="flatplan" style={{ '--spread': plan.page.w / plan.page.h > 1 ? '21rem' : '17rem' } as React.CSSProperties}>
      {spreadsOf(count).map(([l, r]) => (
        <li key={r} className="spread">
          <div className="spread-pages">
            <PageTile page={l} size={plan.page} />
            <PageTile page={r} size={plan.page} />
          </div>
          <p className="spread-label">
            <MoveHandle page={l} count={count} />
            <MoveHandle page={r} count={count} />
          </p>
        </li>
      ))}
      {plan.poster && (
        <li className="spread">
          <div className="spread-pages">
            <PageTile page={0} size={plan.sheet} />
          </div>
          <p className="spread-label">
            <span>Poster, on the back of the sheet</span>
          </p>
        </li>
      )}
    </ol>
  );
}

/** A page's name, to take hold of the whole page. */
function MoveHandle({ page, count }: { page: number; count: number }) {
  return (
    <span className="move-page" draggable onDragStart={(e) => dragOrder(e, page)} {...tip(pageName(page, count), 'Drag it onto another page to move the whole page there')}>
      <GripVertical aria-hidden />
      {pageName(page, count)}
    </span>
  );
}

export function dragOrder(e: DragEvent, page: number) {
  e.dataTransfer.setData(DRAG_ORDER, String(page));
  e.dataTransfer.effectAllowed = 'move';
}

function PageTile({ page, size }: { page: number; size: Size }) {
  const studio = useStudio();
  const { doc, selected, frame } = useStudioState((s) => ({ doc: s.doc, selected: s.selected, frame: s.frame }));
  const id = useId();
  const [over, setOver] = useState(false);
  const covered = isCovered(doc, page);
  const content = contentOf(doc, page);
  const several = !covered && shownFrames(content).length > 1;
  const filled = covered || shownFrames(content).some((i) => content.frames[i]?.photo);
  const words = isCover(doc, page) ? false : !!content.text.trim();
  const isSelected = selected === page;
  const name = pageName(page, doc.count);

  /** Which place for a photo the pointer is on. */
  const spot = (e: MouseEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    // From the keyboard there is no point: the first place.
    const at = e.clientX || e.clientY ? { x: ((e.clientX - box.x) / box.width) * size.w, y: ((e.clientY - box.y) / box.height) * size.h } : { x: 0, y: 0 };
    const art = pageArt(doc, page, size, measurer());
    return { art, at: { page, frame: frameAt(art, at.x, at.y) } };
  };
  const onDrop = (e: DragEvent) => {
    setOver(false);
    const order = Number(e.dataTransfer.getData(DRAG_ORDER));
    if (order && page) {
      e.preventDefault();
      return studio.movePage(order, page);
    }
    const photo = e.dataTransfer.getData(DRAG_PHOTO);
    const from = e.dataTransfer.getData(DRAG_PAGE);
    if (!photo && !from) return; // files from the computer: the page around handles them
    e.preventDefault();
    e.stopPropagation();
    const { at } = spot(e);
    if (photo) studio.putPhoto(at, photo);
    else studio.swap(JSON.parse(from), at);
    studio.select(page, at.frame);
  };

  const chosen = isSelected && several ? pageArt(doc, page, size, measurer()).frames.find((f) => f.index === frame)?.box : undefined;
  return (
    <div className="page-slot" style={{ aspectRatio: `${size.w} / ${size.h}` }}>
      <button
        type="button"
        className={`page${isSelected ? ' is-selected' : ''}${over ? ' is-over' : ''}`}
        aria-label={`${name}${filled || words ? '' : ', empty'}`}
        aria-pressed={isSelected}
        draggable={filled}
        onClick={(e) => studio.select(page, spot(e).at.frame)}
        onDoubleClick={() => studio.show('single')}
        onDragStart={(e) => {
          const { art, at } = spot(e);
          const photo = art.photos.find((p) => p.index === at.frame);
          if (!photo) return e.preventDefault();
          e.dataTransfer.setData(DRAG_PAGE, JSON.stringify(at));
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragOver={(e) => {
          const { types } = e.dataTransfer;
          if (!types.includes(DRAG_PHOTO) && !types.includes(DRAG_PAGE) && !(page && types.includes(DRAG_ORDER))) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <svg viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden>
          <PageArtView doc={doc} page={page} size={size} id={id} hints={several} />
          {chosen && <rect className="chosen-place" x={chosen.x} y={chosen.y} width={chosen.w} height={chosen.h} strokeWidth={size.h / 90} />}
        </svg>
        {!filled && !several && !words && <span className="page-empty">{isCover(doc, page) || page === 0 ? name : page}</span>}
      </button>
      {isSelected && <IconButton icon={SquarePen} className="page-edit" label="Edit this page" what="Opens it on its own. A double click does the same." onClick={() => studio.show('single')} />}
    </div>
  );
}
