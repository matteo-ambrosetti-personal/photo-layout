import { Check, ImagePlus, ListChecks, Trash2, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { usedPhotos } from '../book';
import { DRAG_PHOTO } from './Flatplan';
import { IconButton } from './controls';
import { usePlan, useStudio, useStudioState } from './context';

export function useFilePicker() {
  const { addPhotos } = useStudio();
  const ref = useRef<HTMLInputElement>(null);
  const input = (
    <input
      ref={ref}
      type="file"
      accept="image/*,.heic,.heif,.tif,.tiff"
      multiple
      hidden
      data-testid="file-input"
      onChange={(e) => {
        void addPhotos([...(e.target.files ?? [])]);
        e.target.value = '';
      }}
    />
  );
  return { input, open: () => ref.current?.click() };
}

/** The photos brought in. With a page selected, pressing one puts it there. While choosing, it is ticked instead. */
export function PhotoStrip() {
  const studio = useStudio();
  const { doc, selected, frame } = useStudioState((s) => ({ doc: s.doc, selected: s.selected, frame: s.frame }));
  const { poster } = usePlan();
  const picker = useFilePicker();
  const [choosing, setChoosing] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const used = usedPhotos(doc, poster);
  const spare = doc.photos.length - used.size;
  const chosen = doc.photos.filter((p) => picked.has(p.id)).map((p) => p.id);
  const all = chosen.length === doc.photos.length;
  const stop = () => {
    setChoosing(false);
    setPicked(new Set());
  };
  const toggle = (id: string) => setPicked((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
  return (
    <section className={`strip${choosing ? ' is-choosing' : ''}`} aria-label="Photos">
      <div className="strip-head">
        <p>{choosing ? `${chosen.length} of ${doc.photos.length} chosen` : `${doc.photos.length === 1 ? '1 photo' : `${doc.photos.length} photos`}${spare > 0 ? `, ${spare} not used` : ''}`}</p>
        {choosing ? (
          <>
            <button type="button" onClick={() => setPicked(new Set(all ? [] : doc.photos.map((p) => p.id)))}>
              {all ? 'None' : 'All'}
            </button>
            <button
              type="button"
              className="danger"
              disabled={!chosen.length}
              onClick={() => {
                studio.removePhotos(chosen);
                stop();
              }}
            >
              <Trash2 /> Delete {chosen.length || ''}
            </button>
            <IconButton icon={X} label="Stop choosing" onClick={stop} />
          </>
        ) : (
          <>
            <IconButton icon={ListChecks} label="Choose photos to delete" what="Tick a few, or all of them" onClick={() => setChoosing(true)} />
            {picker.input}
            <IconButton icon={ImagePlus} label="Add photos" onClick={picker.open} />
          </>
        )}
      </div>
      <ul>
        {doc.photos.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              className={used.has(p.id) ? 'is-used' : undefined}
              aria-pressed={choosing ? picked.has(p.id) : undefined}
              aria-label={`${p.name}${used.has(p.id) ? ', in use' : ''}`}
              draggable={!choosing}
              onDragStart={(e) => e.dataTransfer.setData(DRAG_PHOTO, p.id)}
              onClick={() => {
                if (choosing) toggle(p.id);
                else if (selected !== null) studio.putPhoto({ page: selected, frame }, p.id);
              }}
            >
              <img src={studio.lib.urls.get(p.id)} alt="" loading="lazy" draggable={false} />
              {choosing && <span className="tick">{picked.has(p.id) && <Check />}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
