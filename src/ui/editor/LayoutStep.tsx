import { useRef, useState, type CSSProperties } from 'react';
import { DndContext, DragOverlay, PointerSensor, KeyboardSensor, pointerWithin, closestCenter, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { usePhotoUrl } from '../components/common';
import { PhotoTray } from './PhotoTray';
import { CanvasArea } from './CanvasArea';
import { Inspector } from './Inspector';
import { PageStrip } from './PageStrip';
import { FullPreview } from './FullPreview';
import { Splitter, usePanelSize } from '../components/Splitter';
import { dropPhotosOnRegion, findFrame, moveSheet, swapFrames, type FrameAddress } from '../../model/ops';
import { newPlacement } from '../../model/geometry';
import { bookPages, isUnprinted } from '../../model/bookPages';
import { useShortcuts } from './shortcuts';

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

/** Step 3: the page editor (tray, canvas, inspector and page strip). */
export function LayoutStep() {
  const [active, setActive] = useState<DragData | null>(null);
  const trayMode = useUI((s) => s.trayMode);
  const box = useRef<HTMLDivElement>(null);
  const [trayW, setTrayW] = usePanelSize('trayW', 180, 480);
  const [trayH, setTrayH] = usePanelSize('trayH', 100, 360);
  const [inspW, setInspW] = usePanelSize('inspectorW', 240, 520);
  const [stripH, setStripH] = usePanelSize('stripH', 90, 260);
  const px = (v: number | null) => (v === null ? undefined : `${v}px`);
  const sizes = { '--tray-w': px(trayW), '--traystrip-h': px(trayH), '--insp-w': px(inspW), '--strip-h': px(stripH) } as CSSProperties;

  useShortcuts();

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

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
      <div ref={box} className={`editor ${trayMode === 'strip' ? 'tray-strip' : ''}`} style={sizes}>
        <PhotoTray />
        <CanvasArea />
        <Inspector />
        <PageStrip />
        {trayMode === 'strip' ? (
          <Splitter label="Photo strip height" axis="y" grow={-1} panel=".tray" container={box} size={trayH} min={100} max={360} onSize={setTrayH} style={{ left: 0, right: 'var(--insp-w)', bottom: 'calc(var(--strip-h) + var(--traystrip-h) - 4px)' }} />
        ) : (
          <Splitter label="Photo tray width" axis="x" grow={1} panel=".tray" container={box} size={trayW} min={180} max={480} onSize={setTrayW} style={{ left: 'calc(var(--tray-w) - 4px)', top: 0, bottom: 'var(--strip-h)' }} />
        )}
        <Splitter label="Inspector width" axis="x" grow={-1} panel=".inspector" container={box} size={inspW} min={240} max={520} onSize={setInspW} style={{ right: 'calc(var(--insp-w) - 4px)', top: 0, bottom: 'var(--strip-h)' }} />
        <Splitter label="Page strip height" axis="y" grow={-1} panel=".strip" container={box} size={stripH} min={90} max={260} onSize={setStripH} style={{ left: 0, right: 0, bottom: 'calc(var(--strip-h) - 4px)' }} />
      </div>
      <DragOverlay dropAnimation={null}>{active && active.type !== 'sheet' ? <DragPreview data={active} /> : null}</DragOverlay>
      <FullPreview />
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
