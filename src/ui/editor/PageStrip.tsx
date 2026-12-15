import { memo, useEffect, useRef } from 'react';
import { SortableContext, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { useDroppable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { BookImage, Plus } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { SheetView } from './SheetView';
import { sheetSizeMm } from '../../model/geometry';
import { makeCoverSheet, makePageSheet, sheetLabel } from '../../model/ops';
import { bookPages } from '../../model/bookPages';
import { useMemo } from 'react';
import type { AlbumFormat, Photo, Sheet } from '../../model/types';

const MINI_H = 76;

export function PageStrip() {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const sheetIndex = useUI((s) => s.sheetIndex);
  const setSheet = useUI((s) => s.setSheet);
  const update = useProjectStore.getState().update;
  const hasCover = project.sheets.some((s) => s.kind === 'cover');
  const map = useMemo(() => bookPages(project), [project]);
  return (
    <nav className="strip" aria-label="Pages">
      <SortableContext items={project.sheets.map((s) => `sheet:${s.id}`)} strategy={horizontalListSortingStrategy}>
        {project.sheets.map((s, i) => (
          <StripItem
            key={s.id}
            sheet={s}
            index={i}
            label={sheetLabel(project, i)}
            active={i === sheetIndex}
            format={project.format}
            photos={photos}
            onClick={() => setSheet(i)}
            unprinted={map.unprinted.filter((u) => u.sheetIndex === i).map((u) => (u.half === 'L' ? 'left' : 'right') as 'left' | 'right').join(',')}
          />
        ))}
      </SortableContext>
      <button
        className="strip-add"
        title={project.format.binding === 'spreads' ? 'Add a spread' : 'Add a page'}
        aria-label="Add page"
        onClick={() => {
          update((d) => void d.sheets.push(makePageSheet(d.format)));
          setSheet(project.sheets.length);
        }}
      >
        <Plus size={18} />
      </button>
      {!hasCover && (
        <button
          className="strip-add"
          title="Add a cover (front, spine and back)"
          aria-label="Add cover"
          onClick={() => {
            update((d) => void d.sheets.unshift(makeCoverSheet(d.format)));
            setSheet(0);
          }}
        >
          <BookImage size={18} />
        </button>
      )}
    </nav>
  );
}

const StripItem = memo(function StripItem({ sheet, index, label, active, format, photos, onClick, unprinted }: { sheet: Sheet; index: number; label: string; active: boolean; format: AlbumFormat; photos: Record<string, Photo>; onClick(): void; unprinted: string }) {
  const sortable = useSortable({ id: `sheet:${sheet.id}`, data: { type: 'sheet', index } });
  const el = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (active) el.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [active]);
  const drop = useDroppable({ id: `sheet-drop:${sheet.id}`, data: { type: 'sheet-drop', sheetId: sheet.id } });
  const { h } = sheetSizeMm(format, sheet);
  const scale = MINI_H / (h + 2 * format.bleedMm);
  return (
    <div
      ref={(node) => {
        el.current = node;
        sortable.setNodeRef(node);
        drop.setNodeRef(node);
      }}
      {...sortable.attributes}
      {...sortable.listeners}
      className={`strip-item ${active ? 'active' : ''} ${drop.isOver ? 'drop-target' : ''}`}
      style={{ transform: CSS.Translate.toString(sortable.transform), transition: sortable.transition, opacity: sortable.isDragging ? 0.5 : 1 }}
      onClick={onClick}
      aria-label={label}
      aria-current={active}
    >
      <div className="mini" style={{ pointerEvents: 'none' }}>
        <SheetView sheet={sheet} format={format} scale={scale} photos={photos} interactive={false} quality="thumb" unprinted={unprinted ? (unprinted.split(',') as ('left' | 'right')[]) : undefined} />
      </div>
      <span className="label">{label}</span>
    </div>
  );
});
