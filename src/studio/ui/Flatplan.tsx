import { useId, useState, type DragEvent } from 'react';
import { contentOf, isCovered, ownerOf, spreadsOf } from '../book';
import type { Size } from '../types';
import { PageArtView } from './PageArtView';
import { usePlan, useStudio, useStudioState } from './context';

export const DRAG_PHOTO = 'application/x-book-photo';
const DRAG_PAGE = 'application/x-book-page';

export function pageName(page: number, count: number): string {
  return page === 0 ? 'Poster' : page === 1 ? 'Cover' : page === count ? 'Back' : `Page ${page}`;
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
            <PageButton page={l} size={plan.page} />
            <PageButton page={r} size={plan.page} />
          </div>
          <p className="spread-label">{r === 1 ? 'Back and cover' : `Pages ${l} and ${r}`}</p>
        </li>
      ))}
      {plan.poster && (
        <li className="spread">
          <div className="spread-pages">
            <PageButton page={0} size={plan.sheet} />
          </div>
          <p className="spread-label">Poster, on the back of the sheet</p>
        </li>
      )}
    </ol>
  );
}

function PageButton({ page, size }: { page: number; size: Size }) {
  const studio = useStudio();
  const { doc, selected } = useStudioState((s) => ({ doc: s.doc, selected: s.selected }));
  const id = useId();
  const [over, setOver] = useState(false);
  const covered = isCovered(doc, page);
  const content = contentOf(doc, page);
  const filled = !!content.photo || covered;
  const blank = !filled && !content.text.trim();
  const isSelected = selected === page || (selected !== null && selected > 0 && page > 0 && covered && ownerOf(page, doc.count) === selected);

  const onDrop = (e: DragEvent) => {
    setOver(false);
    const photo = e.dataTransfer.getData(DRAG_PHOTO);
    const from = e.dataTransfer.getData(DRAG_PAGE);
    if (!photo && !from) return; // files from the computer: the page around handles them
    e.preventDefault();
    e.stopPropagation();
    if (photo) studio.putPhoto(page, photo);
    else studio.swap(Number(from), page);
    studio.select(page);
  };

  const name = pageName(page, doc.count);
  return (
    <button
      type="button"
      className={`page${isSelected ? ' is-selected' : ''}${over ? ' is-over' : ''}`}
      style={{ aspectRatio: `${size.w} / ${size.h}` }}
      aria-label={`${name}${blank ? ', empty' : ''}`}
      aria-pressed={isSelected}
      draggable={filled}
      onClick={() => studio.select(covered ? ownerOf(page, doc.count) : page)}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_PAGE, String(page));
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_PHOTO) && !e.dataTransfer.types.includes(DRAG_PAGE)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <svg viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden>
        <PageArtView doc={doc} page={page} size={size} id={id} />
      </svg>
      {blank && <span className="page-empty">{page < 2 || page === doc.count ? name : page}</span>}
    </button>
  );
}
