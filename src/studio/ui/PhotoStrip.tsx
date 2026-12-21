import { ImagePlus, Trash2 } from 'lucide-react';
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

/** The photos brought in. With a page selected, pressing one puts it there. */
export function PhotoStrip() {
  const studio = useStudio();
  const { doc, selected, frame } = useStudioState((s) => ({ doc: s.doc, selected: s.selected, frame: s.frame }));
  const { poster } = usePlan();
  const picker = useFilePicker();
  const [picked, setPicked] = useState<string | null>(null);
  const used = usedPhotos(doc, poster);
  const spare = doc.photos.length - used.size;
  const chosen = picked && doc.photos.some((p) => p.id === picked) ? picked : null;
  return (
    <section className="strip" aria-label="Photos">
      <div className="strip-head">
        <p>
          {doc.photos.length === 1 ? '1 photo' : `${doc.photos.length} photos`}
          {spare > 0 && `, ${spare} not used`}
        </p>
        {chosen && (
          <IconButton
            icon={Trash2}
            label="Delete photo"
            what="Out of the book and out of this list"
            onClick={() => {
              studio.removePhoto(chosen);
              setPicked(null);
            }}
          />
        )}
        {picker.input}
        <IconButton icon={ImagePlus} label="Add photos" onClick={picker.open} />
      </div>
      <ul>
        {doc.photos.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              className={used.has(p.id) ? 'is-used' : undefined}
              aria-pressed={chosen === p.id}
              aria-label={`${p.name}${used.has(p.id) ? ', in use' : ''}`}
              draggable
              onDragStart={(e) => e.dataTransfer.setData(DRAG_PHOTO, p.id)}
              onClick={() => {
                setPicked(p.id);
                if (selected !== null) studio.putPhoto({ page: selected, frame }, p.id);
              }}
            >
              <img src={studio.lib.urls.get(p.id)} alt="" loading="lazy" draggable={false} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
