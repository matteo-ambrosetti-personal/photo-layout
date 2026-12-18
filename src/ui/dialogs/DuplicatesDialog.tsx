import { useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import { Dialog, usePhotoUrl } from '../components/common';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { copyToKeep, findDuplicates } from '../../files/dedupe';
import { photoUsage, replacePhotoEverywhere } from '../../model/ops';
import type { Id, Photo } from '../../model/types';

/** Removes the extra copies of photos imported more than once; pages keep their photos. */
export async function mergeDuplicates(groups: Photo[][]): Promise<number> {
  const st = useProjectStore.getState();
  const uses = photoUsage(st.project!);
  const extra: Id[] = [];
  const keepPicked: Id[] = [];
  st.update((d) => {
    for (const g of groups) {
      const keep = copyToKeep(g, uses);
      for (const p of g) {
        if (p.id === keep.id) continue;
        replacePhotoEverywhere(d, p.id, keep.id);
        extra.push(p.id);
        if (p.picked && !keep.picked) keepPicked.push(keep.id);
      }
    }
  });
  if (keepPicked.length) await st.updatePhotos(keepPicked, { picked: true });
  await st.removePhotos(extra);
  return extra.length;
}

export function DuplicatesDialog({ onClose }: { onClose(): void }) {
  const photos = useProjectStore((s) => s.photos);
  const project = useProjectStore((s) => s.project)!;
  const notify = useUI((s) => s.notify);
  const [busy, setBusy] = useState(false);
  const groups = useMemo(() => findDuplicates(Object.values(photos)), [photos]);
  const uses = useMemo(() => photoUsage(project), [project]);
  const extra = groups.reduce((n, g) => n + g.length - 1, 0);

  return (
    <Dialog
      title="Photos in the album twice"
      icon={<Copy size={18} />}
      onClose={onClose}
      footer={
        <>
          <div className="spacer" />
          <button className="btn" onClick={onClose}>
            Close
          </button>
          <button
            className="btn primary"
            disabled={!extra || busy}
            onClick={async () => {
              setBusy(true);
              try {
                const n = await mergeDuplicates(groups);
                notify(`${n} extra cop${n === 1 ? 'y' : 'ies'} removed. Pages keep their photos.`, 'success');
                onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            Remove {extra} extra cop{extra === 1 ? 'y' : 'ies'}
          </button>
        </>
      }
    >
      {!groups.length ? (
        <p className="muted">No photo is in the album twice.</p>
      ) : (
        <>
          <p className="muted small" style={{ margin: 0 }}>
            These are the same file imported more than once. One copy of each is kept (the one on your pages, otherwise the one linked to its original); pages that used another copy switch to it. Your originals are not touched.
          </p>
          <ul className="dup-list" aria-label="Duplicates">
            {groups.map((g) => {
              const keep = copyToKeep(g, uses);
              return (
                <li key={keep.id} className="dup-group">
                  {g.map((p) => (
                    <DupCell key={p.id} photo={p} keep={p.id === keep.id} uses={uses.get(p.id) ?? 0} />
                  ))}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Dialog>
  );
}

function DupCell({ photo, keep, uses }: { photo: Photo; keep: boolean; uses: number }) {
  const url = usePhotoUrl(photo.id, 'thumb');
  const where = photo.original ? photo.original.relativePath : photo.developed ? photo.developed.relativePath : 'low-res copy, not linked';
  return (
    <figure className={`dup-cell ${keep ? 'keep' : ''}`}>
      {url && <img src={url} alt={photo.fileName} />}
      <figcaption className="small">
        <b className="ellipsis">{photo.fileName}</b>
        <span className="faint ellipsis" title={where}>
          {where}
        </span>
        <span className={keep ? 'ok-text' : 'muted'}>
          {keep ? 'Kept' : 'Removed'}
          {uses ? ` · on ${uses} page${uses > 1 ? 's' : ''}` : ''}
        </span>
      </figcaption>
    </figure>
  );
}
