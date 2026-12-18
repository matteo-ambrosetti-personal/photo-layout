import type { Id, Photo } from '../model/types';

/**
 * How the app recognises a file it already has: by its content fingerprint, by where it
 * lives (folder and path), or, for old low-res imports without a fingerprint, by name,
 * pixel size and capture time.
 */

/** The fingerprint of the file a photo was made from (the original, the developed file or the low-res copy). */
export function photoFingerprints(p: Photo): string[] {
  return [p.fingerprint, p.original?.fingerprint, p.developed?.fingerprint].filter((x): x is string => !!x);
}

export const placeKey = (folderId: Id, relativePath: string): string => `${folderId}\u0000${relativePath}`;

export function photoPlaces(p: Photo): string[] {
  return [p.original, p.developed].filter((r) => !!r).map((r) => placeKey(r!.folderId, r!.relativePath));
}

/** Name, pixel size and capture time: enough to spot the same low-res copy imported twice. */
export const softKey = (fileName: string, width: number, height: number, captureDate: number | null): string => `${fileName.toLowerCase()}\u0000${width}x${height}\u0000${captureDate ?? ''}`;

export const photoSoftKey = (p: Photo): string => softKey(p.fileName, p.width, p.height, p.captureDate);

export interface KnownPhotos {
  byFingerprint: Map<string, Photo>;
  byPlace: Map<string, Photo>;
  /** Only low-res copies imported before 0.6, which have no fingerprint at all. */
  bySoftKey: Map<string, Photo>;
}

export function indexPhotos(photos: Photo[]): KnownPhotos {
  const known: KnownPhotos = { byFingerprint: new Map(), byPlace: new Map(), bySoftKey: new Map() };
  for (const p of photos) {
    for (const fp of photoFingerprints(p)) if (!known.byFingerprint.has(fp)) known.byFingerprint.set(fp, p);
    for (const k of photoPlaces(p)) if (!known.byPlace.has(k)) known.byPlace.set(k, p);
    if (!photoFingerprints(p).length) known.bySoftKey.set(photoSoftKey(p), p);
  }
  return known;
}

/** Groups of photos that are the same file, each group with two or more photos. */
export function findDuplicates(photos: Photo[]): Photo[][] {
  const parent = new Map<Id, Id>(photos.map((p) => [p.id, p.id]));
  const root = (id: Id): Id => {
    let r = id;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(id, r);
    return r;
  };
  const join = (a: Id, b: Id) => {
    const ra = root(a);
    const rb = root(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  const seen = new Map<string, Id>();
  const note = (key: string, id: Id) => {
    const other = seen.get(key);
    if (other) join(other, id);
    else seen.set(key, id);
  };
  const soft = new Map<string, Photo[]>();
  for (const p of photos) {
    for (const fp of photoFingerprints(p)) note(`f${fp}`, p.id);
    for (const k of photoPlaces(p)) note(`p${k}`, p.id);
    const k = photoSoftKey(p);
    soft.set(k, [...(soft.get(k) ?? []), p]);
  }
  // Name, size and date only count when one of the two has no fingerprint to tell them apart.
  for (const list of soft.values()) for (const a of list) if (!photoFingerprints(a).length) for (const b of list) if (b !== a) join(a.id, b.id);
  const groups = new Map<Id, Photo[]>();
  for (const p of photos) {
    const r = root(p.id);
    groups.set(r, [...(groups.get(r) ?? []), p]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

/**
 * The copy to keep from a group: the one on most pages, then one linked to its original,
 * then one picked for the book, then the first imported.
 */
export function copyToKeep(group: Photo[], uses: Map<Id, number>): Photo {
  return [...group].sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || Number(!!(b.original || b.developed)) - Number(!!(a.original || a.developed)) || Number(!!b.picked) - Number(!!a.picked) || a.importedAt - b.importedAt)[0];
}
