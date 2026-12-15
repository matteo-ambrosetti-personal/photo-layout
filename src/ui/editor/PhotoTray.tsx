import { memo, useMemo, useState } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { GalleryHorizontal, ImagePlus, PanelLeft, Search, Star, Trash2, Wand2, X } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { isPicked, photoUsage, removePhotoEverywhere, findFrame, dropPhotosOnRegion } from '../../model/ops';
import { newPlacement } from '../../model/geometry';
import { bookPages, isUnprinted } from '../../model/bookPages';
import type { Photo } from '../../model/types';
import { ProgressBar, Seg, usePhotoUrl } from '../components/common';
import { handleNativeDrop, useImportJob } from '../dialogs/importActions';
import { navigate } from '../App';
import { stepPath } from '../project/steps';

export function PhotoTray() {
  const photos = useProjectStore((s) => s.photos);
  const project = useProjectStore((s) => s.project)!;
  const linkStatus = useProjectStore((s) => s.linkStatus);
  const { traySelection, trayFilter, trayMode, traySort, traySearch, setTraySelection, setTrayFilter, setTrayMode, setTraySort, setTraySearch, openDialog, notify } = useUI();
  const job = useImportJob();
  const [nativeOver, setNativeOver] = useState(false);
  const usage = useMemo(() => photoUsage(project), [project]);
  const total = Object.keys(photos).length;
  const pickedCount = useMemo(() => Object.values(photos).filter((p) => isPicked(p, usage)).length, [photos, usage]);
  const drop = useDroppable({ id: 'drop-tray', data: { type: 'tray' } });

  const list = useMemo(() => {
    let l = Object.values(photos);
    if (trayFilter === 'picked') l = l.filter((p) => isPicked(p, usage));
    if (trayFilter === 'unplaced') l = l.filter((p) => isPicked(p, usage) && !usage.has(p.id));
    const q = traySearch.trim().toLowerCase();
    if (q) l = l.filter((p) => p.fileName.toLowerCase().includes(q) || p.camera?.toLowerCase().includes(q));
    const cmp: Record<typeof traySort, (a: Photo, b: Photo) => number> = {
      date: (a, b) => (a.captureDate ?? 0) - (b.captureDate ?? 0) || a.fileName.localeCompare(b.fileName),
      name: (a, b) => a.fileName.localeCompare(b.fileName, undefined, { numeric: true }),
      imported: (a, b) => a.importedAt - b.importedAt,
    };
    return l.sort(cmp[traySort]);
  }, [photos, trayFilter, traySort, traySearch, usage]);

  const onThumbClick = (e: React.MouseEvent, id: string) => {
    if (e.shiftKey && traySelection.length) {
      const ids = list.map((p) => p.id);
      const a = ids.indexOf(traySelection[traySelection.length - 1]);
      const b = ids.indexOf(id);
      const [lo, hi] = a < b ? [a, b] : [b, a];
      setTraySelection(Array.from(new Set([...traySelection, ...ids.slice(lo, hi + 1)])));
    } else if (e.metaKey || e.ctrlKey) {
      setTraySelection(traySelection.includes(id) ? traySelection.filter((x) => x !== id) : [...traySelection, id]);
    } else setTraySelection([id]);
  };

  /** Double click: put the photo in the selected frame, or the first empty frame of the page. */
  const onThumbDouble = (id: string) => {
    const ui = useUI.getState();
    const store = useProjectStore.getState();
    const sheet = store.project?.sheets[ui.sheetIndex];
    if (!sheet) return;
    const sel = ui.selection;
    store.update((d) => {
      if (sel.type === 'frame') {
        const f = findFrame(d, sheet.id, sel.regionId, sel.frameId);
        if (f) {
          f.placement = newPlacement(id, f.placement?.tone ?? 'colour');
          return;
        }
      }
      const map = bookPages(store.project!);
      const printed = sheet.regions.filter((r) => !isUnprinted(map, ui.sheetIndex, r.side));
      const region = printed.find((r) => r.frames.some((f) => !f.placement)) ?? printed[printed.length - 1] ?? sheet.regions[0];
      dropPhotosOnRegion(d, sheet.id, region.id, [id], 'colour', store.customLayouts);
    });
  };

  const removeSelected = async () => {
    if (!traySelection.length) return;
    const used = traySelection.filter((id) => usage.has(id)).length;
    if (!confirm(`Remove ${traySelection.length} photo(s) from this album${used ? ` (${used} are placed on pages and will be taken off)` : ''}? Originals on disk are not touched.`)) return;
    const ids = [...traySelection];
    useProjectStore.getState().update((d) => ids.forEach((id) => removePhotoEverywhere(d, id)));
    await useProjectStore.getState().removePhotos(ids);
    setTraySelection([]);
  };

  const rate = (n: number) => {
    for (const id of traySelection) void useProjectStore.getState().updatePhoto(id, { rating: n });
  };

  return (
    <aside className="tray" aria-label="Photos">
      <div className="tray-head">
        <div className="row">
          <strong className="grow tray-title">Photos</strong>
          <button className="btn icon sm ghost" title={trayMode === 'grid' ? 'Show photos in a strip above the pages' : 'Show photos in a column on the left'} aria-label={trayMode === 'grid' ? 'Photos in a strip' : 'Photos in a column'} onClick={() => setTrayMode(trayMode === 'grid' ? 'strip' : 'grid')}>
            {trayMode === 'grid' ? <GalleryHorizontal size={14} /> : <PanelLeft size={14} />}
          </button>
          <button className="btn sm" title="Fill empty pages automatically" disabled={!total} onClick={() => openDialog('autofill')}>
            <Wand2 size={14} /> Autofill
          </button>
          <button className="btn sm primary" onClick={() => openDialog('import')}>
            <ImagePlus size={14} /> Add
          </button>
        </div>
        <div className="row" style={{ position: 'relative' }}>
          <Search size={14} className="faint" style={{ position: 'absolute', left: 8 }} />
          <input className="input grow" style={{ paddingLeft: 26 }} placeholder="Search names" value={traySearch} onChange={(e) => setTraySearch(e.target.value)} aria-label="Search photos" />
          <select className="select tray-sort" value={traySort} onChange={(e) => setTraySort(e.target.value as typeof traySort)} aria-label="Sort" title="Sort by">
            <option value="date">Date</option>
            <option value="name">Name</option>
            <option value="imported">Import</option>
          </select>
        </div>
        <div className="row">
          <Seg
            value={trayFilter}
            onChange={setTrayFilter}
            label="Filter"
            options={[
              { value: 'picked', label: 'Picked', title: 'Photos picked for the book in step 1' },
              { value: 'unplaced', label: 'Not placed', title: 'Picked photos that are not on a page yet' },
              { value: 'all', label: 'All', title: 'Every imported photo' },
            ]}
          />
        </div>
      </div>
      <div
        ref={drop.setNodeRef}
        className={`tray-grid ${nativeOver || drop.isOver ? 'dragover' : ''}`}
        onClick={(e) => e.target === e.currentTarget && setTraySelection([])}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setNativeOver(true);
          }
        }}
        onDragLeave={() => setNativeOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setNativeOver(false);
          handleNativeDrop(e.dataTransfer).catch((err) => notify(String(err instanceof Error ? err.message : err), 'error'));
        }}
      >
        {total === 0 && !job.running && (
          <div className="muted small tray-note">
            Click <strong>Add</strong> to link the folder with your photos, or drag photos or a folder from Finder here.
          </div>
        )}
        {total > 0 && !list.length && (
          <div className="muted small tray-note">
            {trayFilter === 'picked' && pickedCount === 0 ? (
              <>
                No photos picked yet.{' '}
                <button className="link" onClick={() => navigate(stepPath(project.id, 'photos'))}>
                  Pick them in step 1
                </button>{' '}
                or{' '}
                <button className="link" onClick={() => setTrayFilter('all')}>
                  show all {total}
                </button>
                .
              </>
            ) : trayFilter === 'unplaced' ? (
              'Every picked photo is on a page.'
            ) : (
              'No photos match.'
            )}
          </div>
        )}
        {list.map((p) => (
          <TrayThumb key={p.id} photo={p} uses={usage.get(p.id) ?? 0} selected={traySelection.includes(p.id)} selection={traySelection} status={linkStatus[p.id]} onClick={onThumbClick} onDouble={onThumbDouble} />
        ))}
      </div>
      <div className="tray-foot col" style={{ gap: 6 }}>
        {(job.running || job.progress) && (
          <div className="col" style={{ gap: 4 }}>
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
        )}
        {traySelection.length > 0 ? (
          <div className="row">
            <span className="grow">{traySelection.length} selected</span>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} className="btn icon sm ghost" title={`${n} star${n > 1 ? 's' : ''}`} onClick={() => rate(n)} style={{ width: 20 }}>
                <Star size={12} />
              </button>
            ))}
            <button className="btn icon sm ghost danger" title="Remove from album" onClick={removeSelected}>
              <Trash2 size={13} />
            </button>
          </div>
        ) : (
          <span className="muted">
            {pickedCount} picked · {usage.size} placed{total > pickedCount ? ` · ${total - pickedCount} not picked` : ''}
          </span>
        )}
      </div>
    </aside>
  );
}

const TrayThumb = memo(function TrayThumb({ photo, uses, selected, selection, status, onClick, onDouble }: { photo: Photo; uses: number; selected: boolean; selection: string[]; status?: string; onClick(e: React.MouseEvent, id: string): void; onDouble(id: string): void }) {
  const version = useProjectStore((s) => s.blobVersion[photo.id] ?? 0);
  const url = usePhotoUrl(photo.id, 'thumb', version);
  const ids = selected && selection.length > 1 ? selection : [photo.id];
  const drag = useDraggable({ id: `photo:${photo.id}`, data: { type: 'photo', photoIds: ids } });
  const problem = status === 'missing' || status === 'modified' || photo.printSource === 'proxy-only' || photo.printSource === 'embedded-preview';
  return (
    <div
      ref={drag.setNodeRef}
      {...drag.listeners}
      {...drag.attributes}
      className={`thumb ${selected ? 'selected' : ''}`}
      style={{ opacity: drag.isDragging ? 0.4 : 1 }}
      title={`${photo.fileName}${photo.camera ? ` · ${photo.camera}` : ''}\n${photo.width} × ${photo.height} px${photo.printSource === 'embedded-preview' ? '\nRAW: using embedded preview (link a developed file for best print)' : ''}${photo.printSource === 'proxy-only' ? '\nLow-res only: link the original before export' : ''}`}
      onClick={(e) => onClick(e, photo.id)}
      onDoubleClick={() => onDouble(photo.id)}
      data-photo={photo.fileName}
    >
      {url && <img src={url} alt={photo.fileName} />}
      {uses > 0 && <span className="uses">{uses}</span>}
      {problem && <span className="flag dot warn" title="Check link" />}
      {photo.rating > 0 && <span className="stars">{'★'.repeat(photo.rating)}</span>}
    </div>
  );
});
