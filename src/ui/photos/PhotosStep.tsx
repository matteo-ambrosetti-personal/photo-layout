import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, GalleryHorizontal, Grid3x3, ImagePlus, Plus, Search, Trash2, X } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { isPicked, photoUsage, removePhotoEverywhere } from '../../model/ops';
import type { Id, LinkStatus, Photo } from '../../model/types';
import { ProgressBar, Seg, usePhotoUrl } from '../components/common';
import { handleNativeDrop, useImportJob } from '../dialogs/importActions';
import { navigate } from '../App';
import { stepPath } from '../project/steps';

type Order = (a: Photo, b: Photo) => number;
const ORDER: Record<'date' | 'name' | 'imported', Order> = {
  date: (a, b) => (a.captureDate ?? 0) - (b.captureDate ?? 0) || a.fileName.localeCompare(b.fileName),
  name: (a, b) => a.fileName.localeCompare(b.fileName, undefined, { numeric: true }),
  imported: (a, b) => a.importedAt - b.importedAt,
};

const LINK_TEXT: Record<LinkStatus, string> = {
  linked: 'Found on your drive',
  modified: 'Changed on disk since import',
  missing: 'Missing: relink it from the links button',
  offline: 'Drive not connected',
  'no-permission': 'Drive not connected',
  unlinked: 'Not linked to an original',
  unknown: 'Not checked yet',
};

/**
 * Pick or remove photos for the book.
 * `picked: true` adds a photo to the book; photos placed on pages count as picked too,
 * so un-picking one of those offers to take it off the pages.
 */
export async function setPicked(ids: Id[], on: boolean): Promise<void> {
  const store = useProjectStore.getState();
  const used = photoUsage(store.project!);
  let change = ids;
  if (!on) {
    const placed = ids.filter((id) => used.has(id));
    if (placed.length && ids.length === 1) {
      const n = used.get(placed[0]) ?? 1;
      if (!confirm(`This photo is on ${n === 1 ? 'a page' : `${n} pages`}. Take it off the pages and out of the book?`)) return;
      store.update((d) => removePhotoEverywhere(d, placed[0]));
    } else if (placed.length) {
      change = ids.filter((id) => !used.has(id));
      useUI.getState().notify(`${placed.length} photo(s) stay in the book because they are on pages. Remove them one by one to take them off.`);
    }
  }
  if (change.length) await store.updatePhotos(change, { picked: on });
}

export function PhotosStep() {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const linkStatus = useProjectStore((s) => s.linkStatus);
  const { photosView, photosFilter, photosSize, photoFocus, traySort, setPhotosView, setPhotosFilter, setPhotosSize, setPhotoFocus, setTraySort, openDialog, notify } = useUI();
  const job = useImportJob();
  const [search, setSearch] = useState('');
  const [nativeOver, setNativeOver] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const lastIndex = useRef(0);

  const usage = useMemo(() => photoUsage(project), [project]);
  const all = useMemo(() => Object.values(photos).sort(ORDER[traySort]), [photos, traySort]);
  const pickedCount = useMemo(() => all.filter((p) => isPicked(p, usage)).length, [all, usage]);
  const list = useMemo(() => {
    let l = all;
    if (photosFilter === 'picked') l = l.filter((p) => isPicked(p, usage));
    if (photosFilter === 'unpicked') l = l.filter((p) => !isPicked(p, usage));
    const q = search.trim().toLowerCase();
    if (q) l = l.filter((p) => p.fileName.toLowerCase().includes(q) || p.camera?.toLowerCase().includes(q));
    return l;
  }, [all, photosFilter, search, usage]);

  // Keep a photo in focus: when it leaves the list (un-picked under "Picked"), take its neighbour.
  const index = list.findIndex((p) => p.id === photoFocus);
  const focusId = index >= 0 ? photoFocus : (list[Math.min(lastIndex.current, list.length - 1)]?.id ?? null);
  if (index >= 0) lastIndex.current = index;
  const focus = focusId ? photos[focusId] : undefined;
  const focusIndex = focus ? list.indexOf(focus) : -1;

  const move = useCallback(
    (delta: number) => {
      if (!list.length) return;
      const i = Math.max(0, Math.min(list.length - 1, (focusIndex < 0 ? 0 : focusIndex) + delta));
      setPhotoFocus(list[i].id);
    },
    [list, focusIndex, setPhotoFocus],
  );
  const toggle = useCallback((id: Id) => void setPicked([id], !isPicked(useProjectStore.getState().photos[id], photoUsage(useProjectStore.getState().project!))), []);
  const open = useCallback(
    (id: Id) => {
      setPhotoFocus(id);
      setPhotosView('film');
    },
    [setPhotoFocus, setPhotosView],
  );

  // Arrow keys move, U uses or removes, Enter opens the large view, Esc goes back to the grid.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]') || useUI.getState().dialog || e.metaKey || e.ctrlKey || e.altKey) return;
      const cols = photosView === 'grid' && gridRef.current ? getComputedStyle(gridRef.current).gridTemplateColumns.split(' ').length : 1;
      const k = e.key;
      if (k === 'ArrowRight') move(1);
      else if (k === 'ArrowLeft') move(-1);
      else if (k === 'ArrowDown' && photosView === 'grid') move(cols);
      else if (k === 'ArrowUp' && photosView === 'grid') move(-cols);
      else if (k === 'Home') move(-list.length);
      else if (k === 'End') move(list.length);
      else if ((k === 'u' || k === 'U') && focusId) toggle(focusId);
      else if (k === 'Enter' && focusId && photosView === 'grid') setPhotosView('film');
      else if (k === 'Escape' && photosView === 'film') setPhotosView('grid');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move, toggle, focusId, photosView, list.length, setPhotosView]);

  // Keep the photo in focus visible in the grid or strip.
  useEffect(() => {
    if (!focusId) return;
    const el = document.querySelector(`.photos-step [data-id="${CSS.escape(focusId)}"]`);
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [focusId, photosView]);

  const shownIds = list.map((p) => p.id);
  const shownPicked = list.filter((p) => isPicked(p, usage)).length;
  const total = all.length;

  const remove = async (p: Photo) => {
    const n = usage.get(p.id) ?? 0;
    if (!confirm(`Remove ${p.fileName} from this album${n ? ` (it is on ${n} page${n > 1 ? 's' : ''} and will be taken off)` : ''}? The original on your drive is not touched.`)) return;
    useProjectStore.getState().update((d) => removePhotoEverywhere(d, p.id));
    await useProjectStore.getState().removePhotos([p.id]);
  };

  const dropProps = {
    onDragOver: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes('Files')) {
        e.preventDefault();
        setNativeOver(true);
      }
    },
    onDragLeave: (e: React.DragEvent) => {
      if (e.currentTarget === e.target) setNativeOver(false);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setNativeOver(false);
      handleNativeDrop(e.dataTransfer).catch((err) => notify(String(err instanceof Error ? err.message : err), 'error'));
    },
  };

  return (
    <div className={`photos-step ${nativeOver ? 'dragover' : ''}`} {...dropProps} style={{ ['--cell' as string]: `${photosSize}px` }}>
      <div className="photos-head">
        <button className="btn primary" onClick={() => openDialog('import')}>
          <ImagePlus size={15} /> Add photos
        </button>
        {total > 0 && (
          <>
            <Seg
              value={photosView}
              onChange={setPhotosView}
              label="View"
              options={[
                { value: 'grid', label: <><Grid3x3 size={14} /> Grid</>, title: 'Grid with a large preview on the side' },
                { value: 'film', label: <><GalleryHorizontal size={14} /> Large</>, title: 'One large photo with a strip below (Enter)' },
              ]}
            />
            <Seg
              value={photosFilter}
              onChange={setPhotosFilter}
              label="Show"
              options={[
                { value: 'all', label: `All ${total}` },
                { value: 'picked', label: `Picked ${pickedCount}` },
                { value: 'unpicked', label: `Not picked ${total - pickedCount}` },
              ]}
            />
            <select className="select" value={traySort} onChange={(e) => setTraySort(e.target.value as typeof traySort)} aria-label="Sort">
              <option value="date">By date taken</option>
              <option value="name">By name</option>
              <option value="imported">By import</option>
            </select>
            <div className="search-box">
              <Search size={14} className="faint" />
              <input className="input" placeholder="Search names" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search photos" />
              {search && (
                <button className="btn icon sm ghost" aria-label="Clear search" onClick={() => setSearch('')}>
                  <X size={12} />
                </button>
              )}
            </div>
            {photosView === 'grid' && (
              <label className="size-slider" title="Thumbnail size">
                <Grid3x3 size={12} className="faint" />
                <input type="range" min={90} max={320} step={10} value={photosSize} onChange={(e) => setPhotosSize(Number(e.target.value))} aria-label="Thumbnail size" />
              </label>
            )}
            <div className="spacer" />
            <button className="btn sm" disabled={shownPicked === list.length} onClick={() => void setPicked(shownIds, true)} title="Use every photo shown here">
              <Plus size={13} /> Use all shown
            </button>
            <button className="btn sm" disabled={shownPicked === 0} onClick={() => void setPicked(shownIds, false)} title="Take every photo shown here out of the book">
              <X size={13} /> Remove all shown
            </button>
          </>
        )}
      </div>

      {total === 0 ? (
        <div className="photos-empty">
          <div className="drop-target">
            <ImagePlus size={36} className="faint" />
            <h2>Add the photos you might use</h2>
            <p className="muted">Link the folder with your photos, or drag photos or a folder here. Small copies are made for fast work; your originals stay on your drive and are used for printing.</p>
            <button className="btn primary" onClick={() => openDialog('import')}>
              <ImagePlus size={15} /> Add photos
            </button>
            <p className="faint small">Next you will pick the ones for the book: click a photo to see it large, press U (or the + button) to use it.</p>
          </div>
        </div>
      ) : photosView === 'grid' ? (
        <div className="photos-body grid">
          <div className="photos-grid" ref={gridRef} aria-label="Photos">
            {list.map((p) => (
              <PhotoCell key={p.id} photo={p} picked={isPicked(p, usage)} uses={usage.get(p.id) ?? 0} focused={p.id === focusId} status={linkStatus[p.id]} onFocus={setPhotoFocus} onToggle={toggle} onOpen={open} />
            ))}
            {!list.length && <div className="muted photos-none">{photosFilter === 'picked' ? 'No photos picked yet. Press U or click + on a photo to use it.' : 'No photos match.'}</div>}
          </div>
          {focus ? (
            <Loupe photo={focus} picked={isPicked(focus, usage)} uses={usage.get(focus.id) ?? 0} status={linkStatus[focus.id]} index={focusIndex} count={list.length} onMove={move} onToggle={toggle} onRemove={remove} onOpen={() => setPhotosView('film')} />
          ) : (
            <aside className="loupe" />
          )}
        </div>
      ) : (
        <div className="photos-body film">
          {focus ? (
            <FilmMain photo={focus} picked={isPicked(focus, usage)} uses={usage.get(focus.id) ?? 0} index={focusIndex} count={list.length} onMove={move} onToggle={toggle} />
          ) : (
            <div className="film-main muted">No photos match.</div>
          )}
          <div className="film-strip" aria-label="Photos">
            {list.map((p) => (
              <PhotoCell key={p.id} photo={p} picked={isPicked(p, usage)} uses={usage.get(p.id) ?? 0} focused={p.id === focusId} status={linkStatus[p.id]} onFocus={setPhotoFocus} onToggle={toggle} onOpen={setPhotoFocus} />
            ))}
          </div>
        </div>
      )}

      <div className="photos-foot">
        {job.running || job.progress ? (
          <div className="col import-progress">
            <div className="row small">
              <span className="grow ellipsis">{job.label}</span>
              {job.progress && (
                <span className="muted">
                  {job.progress.done}/{job.progress.total}
                </span>
              )}
              {job.abort && (
                <button className="btn icon sm ghost" title="Cancel import" onClick={() => job.abort?.abort()}>
                  <X size={12} />
                </button>
              )}
            </div>
            <ProgressBar value={job.progress ? job.progress.done / Math.max(1, job.progress.total) : 0} />
          </div>
        ) : (
          <span>
            <strong>{pickedCount}</strong> picked for the book <span className="muted">of {total} photos</span>
          </span>
        )}
        {total > 0 && (
          <span className="faint small hide-sm">
            <kbd>←</kbd> <kbd>→</kbd> move · <kbd>U</kbd> use or remove · <kbd>Enter</kbd> large view
          </span>
        )}
        <div className="spacer" />
        <button className="btn primary" onClick={() => navigate(stepPath(project.id, 'book'))}>
          Next: choose the book <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
}

/* Load thumbnails only once a cell comes near the screen: albums can hold thousands of photos. */
const seenCallbacks = new WeakMap<Element, () => void>();
let seenObserver: IntersectionObserver | null = null;
function useSeen(ref: React.RefObject<HTMLElement | null>): boolean {
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    seenObserver ??= new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) seenCallbacks.get(e.target)?.();
      },
      { rootMargin: '300px' },
    );
    const obs = seenObserver;
    seenCallbacks.set(el, () => {
      obs.unobserve(el);
      setSeen(true);
    });
    obs.observe(el);
    return () => {
      obs.unobserve(el);
      seenCallbacks.delete(el);
    };
  }, [ref, seen]);
  return seen;
}

function problemOf(photo: Photo, status?: LinkStatus): string | null {
  if (photo.printSource === 'proxy-only') return 'Only a low-res copy: link the original before printing';
  if (status === 'missing') return 'Original missing';
  if (status === 'modified') return 'Original changed on disk';
  if (photo.printSource === 'embedded-preview') return 'RAW file: the embedded preview is used for printing';
  return null;
}

const PhotoCell = memo(function PhotoCell({ photo, picked, uses, focused, status, onFocus, onToggle, onOpen }: { photo: Photo; picked: boolean; uses: number; focused: boolean; status?: LinkStatus; onFocus(id: Id): void; onToggle(id: Id): void; onOpen(id: Id): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  const version = useProjectStore((s) => s.blobVersion[photo.id] ?? 0);
  const url = usePhotoUrl(seen ? photo.id : null, 'thumb', version);
  const problem = problemOf(photo, status);
  return (
    <div ref={ref} className={`pcell ${picked ? 'picked' : ''} ${focused ? 'focused' : ''}`} data-id={photo.id} data-photo={photo.fileName} title={photo.fileName} onClick={() => onFocus(photo.id)} onDoubleClick={() => onOpen(photo.id)}>
      {url && <img src={url} alt={photo.fileName} draggable={false} />}
      <button
        className="pick"
        aria-pressed={picked}
        aria-label={`Use ${photo.fileName}`}
        title={picked ? 'In the book: click to remove (U)' : 'Use in the book (U)'}
        onClick={(e) => {
          e.stopPropagation();
          onFocus(photo.id);
          onToggle(photo.id);
        }}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {picked ? <Check size={14} strokeWidth={3} /> : <Plus size={14} strokeWidth={2.5} />}
      </button>
      {uses > 0 && (
        <span className="uses" title={`On ${uses} page${uses > 1 ? 's' : ''}`}>
          {uses}
        </span>
      )}
      {problem && <span className="flag dot warn" title={problem} />}
    </div>
  );
});

function UseToggle({ picked, onClick }: { picked: boolean; onClick(): void }) {
  return (
    <button className={`btn use-toggle ${picked ? 'on' : ''}`} aria-pressed={picked} onClick={onClick} title="Use this photo in the book (U)">
      <span className="box" aria-hidden>
        {picked && <Check size={13} strokeWidth={3} />}
      </span>
      Use in the book
      <kbd>U</kbd>
    </button>
  );
}

function printSize(photo: Photo): string {
  const cm = (px: number) => Math.round((px / 300) * 2.54);
  return `${cm(photo.width)} × ${cm(photo.height)} cm`;
}

function Loupe({ photo, picked, uses, status, index, count, onMove, onToggle, onRemove, onOpen }: { photo: Photo; picked: boolean; uses: number; status?: LinkStatus; index: number; count: number; onMove(d: number): void; onToggle(id: Id): void; onRemove(p: Photo): void; onOpen(): void }) {
  const version = useProjectStore((s) => s.blobVersion[photo.id] ?? 0);
  const proxy = usePhotoUrl(photo.id, 'proxy', version);
  const thumb = usePhotoUrl(photo.id, 'thumb', version);
  const problem = problemOf(photo, status);
  return (
    <aside className="loupe" aria-label="Selected photo">
      <div className="loupe-img" onDoubleClick={onOpen} title="Double-click for the large view">
        {(proxy ?? thumb) && <img src={proxy ?? thumb!} alt={photo.fileName} />}
      </div>
      <div className="row loupe-nav">
        <button className="btn icon sm" aria-label="Previous photo" disabled={index <= 0} onClick={() => onMove(-1)}>
          <ChevronLeft size={15} />
        </button>
        <span className="muted small grow" style={{ textAlign: 'center' }}>
          {index + 1} of {count}
        </span>
        <button className="btn icon sm" aria-label="Next photo" disabled={index >= count - 1} onClick={() => onMove(1)}>
          <ChevronRight size={15} />
        </button>
      </div>
      <UseToggle picked={picked} onClick={() => onToggle(photo.id)} />
      <dl className="facts">
        <dt>File</dt>
        <dd className="ellipsis" title={photo.fileName}>
          {photo.fileName}
        </dd>
        <dt>Pixels</dt>
        <dd>
          {photo.width} × {photo.height}
        </dd>
        <dt>Prints sharp up to</dt>
        <dd>{printSize(photo)}</dd>
        {photo.captureDate && (
          <>
            <dt>Taken</dt>
            <dd>{new Date(photo.captureDate).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
          </>
        )}
        {photo.camera && (
          <>
            <dt>Camera</dt>
            <dd className="ellipsis">{photo.camera}</dd>
          </>
        )}
        <dt>Original</dt>
        <dd>{LINK_TEXT[status ?? 'unknown']}</dd>
        {uses > 0 && (
          <>
            <dt>In the album</dt>
            <dd>
              On {uses} page{uses > 1 ? 's' : ''}
            </dd>
          </>
        )}
      </dl>
      {problem && <p className="small warn-text">{problem}</p>}
      <button className="btn sm ghost danger loupe-remove" onClick={() => onRemove(photo)}>
        <Trash2 size={13} /> Remove from album
      </button>
    </aside>
  );
}

function FilmMain({ photo, picked, uses, index, count, onMove, onToggle }: { photo: Photo; picked: boolean; uses: number; index: number; count: number; onMove(d: number): void; onToggle(id: Id): void }) {
  const version = useProjectStore((s) => s.blobVersion[photo.id] ?? 0);
  const proxy = usePhotoUrl(photo.id, 'proxy', version);
  const thumb = usePhotoUrl(photo.id, 'thumb', version);
  return (
    <div className="film-main">
      <div className="film-img">{(proxy ?? thumb) && <img src={proxy ?? thumb!} alt={photo.fileName} />}</div>
      <button className="btn icon film-arrow left" aria-label="Previous photo" disabled={index <= 0} onClick={() => onMove(-1)}>
        <ChevronLeft size={22} />
      </button>
      <button className="btn icon film-arrow right" aria-label="Next photo" disabled={index >= count - 1} onClick={() => onMove(1)}>
        <ChevronRight size={22} />
      </button>
      <div className="film-bar">
        <span className="ellipsis">
          <strong>{photo.fileName}</strong>{' '}
          <span className="muted">
            · {index + 1} of {count} · prints sharp up to {printSize(photo)}
            {uses > 0 ? ` · on ${uses} page${uses > 1 ? 's' : ''}` : ''}
          </span>
        </span>
        <UseToggle picked={picked} onClick={() => onToggle(photo.id)} />
      </div>
    </div>
  );
}
