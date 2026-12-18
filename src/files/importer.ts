import { putPhotoBlobs } from '../db/db';
import { uid } from '../model/ops';
import type { FileRef, Id, LinkedFolder, Photo, PhotoKind } from '../model/types';
import { kindFromName, stemOf } from '../imaging/kinds';
import { WorkerPool } from '../imaging/workerPool';
import type { ProxyRequest, ProxyResult } from '../imaging/proxy.worker';
import { fingerprint } from './fingerprint';
import { indexPhotos, placeKey, softKey } from './dedupe';
import { mapLimit } from './concurrency';

let pool: WorkerPool<ProxyRequest, ProxyResult> | null = null;

export function proxyPool(): WorkerPool<ProxyRequest, ProxyResult> {
  if (!pool) {
    const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 1));
    pool = new WorkerPool(() => new Worker(new URL('../imaging/proxy.worker.ts', import.meta.url), { type: 'module' }), n);
  }
  return pool;
}

export const THUMB_EDGE = 360;

export interface ImportSource {
  file: File;
  /** Present when the file lives in a linked folder (the normal case). */
  folder?: LinkedFolder;
  relativePath?: string;
}

export interface ImportProgress {
  done: number;
  total: number;
  /** Already in the album: nothing to do. */
  skipped: number;
  /** Already in the album and changed on disk, or a low-res copy now linked to its original: refreshed in place. */
  updated: number;
  failed: { name: string; error: string }[];
  current: string;
}

export interface ImportOptions {
  projectId: Id;
  proxyLongEdge: number;
  existing: Photo[];
  onProgress(p: ImportProgress): void;
  onPhotos(photos: Photo[]): Promise<void>;
  /** Photos already in the album that were refreshed (new proxy, new link). */
  onUpdated?(photos: Photo[]): Promise<void>;
  signal?: AbortSignal;
}

/**
 * Creates proxies for each source and records the mapping to the original
 * file. Originals are only read, never modified or copied.
 *
 * A file the album already has is recognised by its content, by its place on the drive
 * (a file edited since is refreshed rather than added again) or, for low-res copies
 * imported before 0.6, by name, pixel size and date.
 */
export async function importSources(sources: ImportSource[], opts: ImportOptions): Promise<ImportProgress> {
  const progress: ImportProgress = { done: 0, total: sources.length, skipped: 0, updated: 0, failed: [], current: '' };
  const known = indexPhotos(opts.existing);
  /** Fingerprints met in this run: a second copy of the same file in one import is skipped too. */
  const claimed = new Set<string>();
  /** Photos refreshed in this run, so a photo is only refreshed once. */
  const touched = new Set<Id>();
  const batch: Photo[] = [];
  const flush = async () => {
    if (!batch.length) return;
    const items = batch.splice(0);
    await opts.onPhotos(items);
  };
  const refresh = async (photo: Photo) => {
    touched.add(photo.id);
    progress.updated++;
    await opts.onUpdated?.([photo]);
  };

  await mapLimit(sources, 6, async (src) => {
    const kind = kindFromName(src.file.name);
    try {
      if (opts.signal?.aborted) throw new Error('Cancelled');
      if (!kind) throw new Error('Unsupported file type');
      const fp = await fingerprint(src.file);
      const place = src.folder && src.relativePath ? placeKey(src.folder.id, src.relativePath) : null;
      const same = known.byFingerprint.get(fp);
      if (same || claimed.has(fp)) {
        // A low-res copy imported earlier, now found in a linked folder: link it to its original.
        if (same && !same.original && !same.developed && place && !touched.has(same.id)) {
          const res = await proxyPool().run({ file: src.file, kind, proxyLongEdge: opts.proxyLongEdge, thumbLongEdge: THUMB_EDGE, knownFingerprint: fp });
          await putPhotoBlobs(same.id, res.proxy, res.thumb);
          await refresh(withSource(same, src, kind, res));
        } else progress.skipped++;
        return;
      }
      claimed.add(fp);
      const there = place ? known.byPlace.get(place) : undefined;
      if (there && touched.has(there.id)) {
        progress.skipped++;
        return;
      }
      const res = await proxyPool().run({ file: src.file, kind, proxyLongEdge: opts.proxyLongEdge, thumbLongEdge: THUMB_EDGE, knownFingerprint: fp });
      // The same place with new content: the file was edited on disk since it was imported.
      const old = there ?? known.bySoftKey.get(softKey(src.file.name, res.width, res.height, res.meta.captureDate ?? (src.file.lastModified || null)));
      if (old && !touched.has(old.id)) {
        // A photo printed from its developed file keeps that file's proxy when only the original changed.
        const keepProxy = old.printSource === 'developed' && !(old.developed && place === placeKey(old.developed.folderId, old.developed.relativePath));
        if (keepProxy) {
          const ref = fileRefFrom(src, kind, res);
          await refresh({ ...old, original: ref ?? old.original });
        } else {
          await putPhotoBlobs(old.id, res.proxy, res.thumb);
          await refresh(withSource(old, src, kind, res));
        }
        return;
      }
      if (old) {
        progress.skipped++;
        return;
      }
      const photo = buildPhoto(opts.projectId, src, kind, res);
      await putPhotoBlobs(photo.id, res.proxy, res.thumb);
      batch.push(photo);
      if (batch.length >= 8) await flush();
    } catch (e) {
      progress.failed.push({ name: src.file.name, error: e instanceof Error ? e.message : String(e) });
    } finally {
      progress.done++;
      progress.current = src.file.name;
      opts.onProgress({ ...progress });
    }
  });
  await flush();
  return progress;
}

/** A photo already in the album, refreshed from the file just read (new proxy size, new link, new content). */
function withSource(photo: Photo, src: ImportSource, kind: PhotoKind, res: ProxyResult): Photo {
  const ref = fileRefFrom(src, kind, res);
  const next: Photo = {
    ...photo,
    fingerprint: res.fingerprint,
    width: res.width,
    height: res.height,
    proxyWidth: res.proxyWidth,
    proxyHeight: res.proxyHeight,
    orientation: res.meta.orientation,
    colorProfile: res.meta.colorProfile ?? photo.colorProfile,
    captureDate: res.meta.captureDate ?? photo.captureDate,
    camera: res.meta.camera ?? photo.camera,
  };
  // A developed file stays the print source; otherwise the file read becomes the original.
  if (ref && photo.printSource !== 'developed') {
    next.original = ref;
    next.printSource = res.fromPreview ? 'embedded-preview' : 'original';
  } else if (ref && photo.developed && placeKey(photo.developed.folderId, photo.developed.relativePath) === placeKey(ref.folderId, ref.relativePath)) {
    next.developed = ref;
  }
  return next;
}

export function fileRefFrom(src: ImportSource, kind: PhotoKind, res: Pick<ProxyResult, 'fingerprint' | 'width' | 'height'>): FileRef | null {
  if (!src.folder || !src.relativePath) return null;
  return {
    folderId: src.folder.id,
    relativePath: src.relativePath,
    fileName: src.file.name,
    size: src.file.size,
    lastModified: src.file.lastModified,
    fingerprint: res.fingerprint,
    kind,
    width: res.width,
    height: res.height,
  };
}

function buildPhoto(projectId: Id, src: ImportSource, kind: PhotoKind, res: ProxyResult): Photo {
  const original = fileRefFrom(src, kind, res);
  return {
    id: uid(),
    projectId,
    fingerprint: res.fingerprint,
    fileName: src.file.name,
    stem: stemOf(src.file.name),
    original,
    developed: null,
    printSource: !original ? 'proxy-only' : res.fromPreview ? 'embedded-preview' : 'original',
    width: res.width,
    height: res.height,
    orientation: res.meta.orientation,
    captureDate: res.meta.captureDate ?? (src.file.lastModified || null),
    camera: res.meta.camera,
    colorProfile: res.meta.colorProfile,
    proxyWidth: res.proxyWidth,
    proxyHeight: res.proxyHeight,
    rating: 0,
    picked: false,
    importedAt: Date.now(),
  };
}
