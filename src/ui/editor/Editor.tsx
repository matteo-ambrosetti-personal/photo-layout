import { useEffect, useState } from 'react';
import { DndContext, DragOverlay, PointerSensor, KeyboardSensor, pointerWithin, closestCenter, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useProjectStore, flushSave } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { clearPhotoUrls, usePhotoUrl } from '../components/common';
import { TopBar } from './TopBar';
import { PhotoTray } from './PhotoTray';
import { CanvasArea } from './CanvasArea';
import { Inspector } from './Inspector';
import { PageStrip } from './PageStrip';
import { navigate } from '../App';
import { dropPhotosOnRegion, findFrame, moveSheet, swapFrames, type FrameAddress } from '../../model/ops';
import { newPlacement } from '../../model/geometry';
import { bookPages, isUnprinted } from '../../model/bookPages';
import { useShortcuts } from './shortcuts';
import { Dialogs } from '../dialogs/Dialogs';
import { checkLinks } from '../../files/linker';

type DragData = { type: 'photo'; photoIds: string[] } | { type: 'frame'; addr: FrameAddress; photoId?: string } | { type: 'sheet'; index: number };

/** Frames win over regions, regions over pages in the strip, those over the tray. */
const collision: CollisionDetection = (args) => {
  const activeType = (args.active.data.current as DragData | undefined)?.type;
  if (activeType === 'sheet') return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => (c.data.current as { type?: string })?.type === 'sheet') });
  const hits = pointerWithin(args);
  const rank = (t?: string) => (t === 'frame' ? 0 : t === 'region' ? 1 : t === 'sheet-drop' ? 2 : t === 'tray' ? 3 : 9);
  return hits
    .filter((h) => {
      const t = (args.droppableContainers.find((c) => c.id === h.id)?.data.current as { type?: string })?.type;
      return t !== 'sheet';
    })
    .sort((a, b) => {
      const ta = (args.droppableContainers.find((c) => c.id === a.id)?.data.current as { type?: string })?.type;
      const tb = (args.droppableContainers.find((c) => c.id === b.id)?.data.current as { type?: string })?.type;
      return rank(ta) - rank(tb);
    });
};

export function Editor({ projectId }: { projectId: string }) {
  const project = useProjectStore((s) => s.project);
  const load = useProjectStore((s) => s.load);
  const [missing, setMissing] = useState(false);
  const [active, setActive] = useState<DragData | null>(null);

  useEffect(() => {
    let live = true;
    useUI.getState().reset();
    load(projectId).then(async (ok) => {
      if (!live) return;
      if (!ok) setMissing(true);
      else {
        // Quietly check links (no permission prompt) so badges show the drive state.
        const photos = Object.values(useProjectStore.getState().photos);
        if (photos.length) useProjectStore.getState().setLinkStatus(await checkLinks(photos, false));
      }
    });
    return () => {
      live = false;
      void flushSave();
      useProjectStore.getState().close();
      clearPhotoUrls();
    };
  }, [projectId, load]);

  useShortcuts();

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  if (missing)
    return (
      <div className="empty-state" style={{ margin: 40 }}>
        <h2>Album not found</h2>
        <button className="btn" onClick={() => navigate('/')}>
          Back to albums
        </button>
      </div>
    );
  if (!project) return <div className="muted" style={{ padding: 40 }}>Opening album...</div>;

  const onDragStart = (e: DragStartEvent) => setActive((e.active.data.current as DragData) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setActive(null);
    const a = e.active.data.current as DragData | undefined;
    const over = e.over?.data.current as { type: string; addr?: FrameAddress; sheetId?: string; regionId?: string; index?: number } | undefined;
    if (!a || !over) return;
    const store = useProjectStore.getState();
    const tone = 'colour';
    if (a.type === 'sheet') {
      if (over.type === 'sheet' && over.index !== undefined && over.index !== a.index) {
        store.update((d) => moveSheet(d, a.index, over.index!));
        useUI.getState().setSheet(over.index);
      }
      return;
    }
    if (a.type === 'photo') {
      if (over.type === 'frame' && over.addr) {
        const [first, ...rest] = a.photoIds;
        store.update((d) => {
          const f = findFrame(d, over.addr!.sheetId, over.addr!.regionId, over.addr!.frameId);
          if (!f) return;
          f.placement = newPlacement(first, f.placement?.tone ?? tone);
          if (rest.length) dropPhotosOnRegion(d, over.addr!.sheetId, over.addr!.regionId, rest, tone, store.customLayouts);
        });
        useUI.getState().select({ type: 'frame', regionId: over.addr.regionId, frameId: over.addr.frameId });
      } else if (over.type === 'region' && over.sheetId && over.regionId) {
        store.update((d) => dropPhotosOnRegion(d, over.sheetId!, over.regionId!, a.photoIds, tone, store.customLayouts));
      } else if (over.type === 'sheet-drop' && over.sheetId) {
        const sheet = store.project?.sheets.find((s) => s.id === over.sheetId);
        if (!sheet) return;
        const map = bookPages(store.project!);
        const idx = store.project!.sheets.indexOf(sheet);
        const printed = sheet.regions.filter((r) => !isUnprinted(map, idx, r.side));
        const target = printed.find((r) => r.frames.some((f) => !f.placement)) ?? printed[printed.length - 1] ?? sheet.regions[0];
        store.update((d) => dropPhotosOnRegion(d, sheet.id, target.id, a.photoIds, tone, store.customLayouts));
      }
      return;
    }
    if (a.type === 'frame') {
      if (over.type === 'frame' && over.addr && over.addr.frameId !== a.addr.frameId) {
        store.update((d) => swapFrames(d, a.addr, over.addr!));
        useUI.getState().select({ type: 'frame', regionId: over.addr.regionId, frameId: over.addr.frameId });
      } else if (over.type === 'tray') {
        store.update((d) => {
          const f = findFrame(d, a.addr.sheetId, a.addr.regionId, a.addr.frameId);
          if (f) f.placement = null;
        });
      } else if (over.type === 'region' && over.sheetId && over.regionId && a.photoId && over.regionId !== a.addr.regionId) {
        store.update((d) => {
          const f = findFrame(d, a.addr.sheetId, a.addr.regionId, a.addr.frameId);
          if (f) f.placement = null;
          dropPhotosOnRegion(d, over.sheetId!, over.regionId!, [a.photoId!], tone, store.customLayouts);
        });
      }
    }
  };

  return (
    <DndContext sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActive(null)} autoScroll={false}>
      <div className="editor">
        <TopBar />
        <PhotoTray />
        <CanvasArea />
        <Inspector />
        <PageStrip />
      </div>
      <DragOverlay dropAnimation={null}>{active && active.type !== 'sheet' ? <DragPreview data={active} /> : null}</DragOverlay>
      <Dialogs />
    </DndContext>
  );
}

function DragPreview({ data }: { data: DragData }) {
  const id = data.type === 'photo' ? data.photoIds[0] : data.type === 'frame' ? data.photoId : undefined;
  const url = usePhotoUrl(id, 'thumb');
  const count = data.type === 'photo' ? data.photoIds.length : 1;
  return (
    <div className="drag-overlay">
      {url && <img src={url} alt="" />}
      {count > 1 && <span className="count">{count}</span>}
    </div>
  );
}
