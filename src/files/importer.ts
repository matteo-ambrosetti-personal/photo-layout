import { putPhotoBlobs } from '../db/db';
import { uid } from '../model/ops';
import type { FileRef, Id, LinkedFolder, Photo, PhotoKind } from '../model/types';
import { kindFromName, stemOf } from '../imaging/kinds';
import { WorkerPool } from '../imaging/workerPool';
import type { ProxyRequest, ProxyResult } from '../imaging/proxy.worker';
import { fingerprint } from './fingerprint';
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
  skipped: number;
  failed: { name: string; error: string }[];
  current: string;
}

export interface ImportOptions {
  projectId: Id;
  proxyLongEdge: number;
  existing: Photo[];
  onProgress(p: ImportProgress): void;
  onPhotos(photos: Photo[]): Promise<void>;
  signal?: AbortSignal;
}

/**
 * Creates proxies for each source and records the mapping to the original
 * file. Originals are only read, never modified or copied.
 */
export async function importSources(sources: ImportSource[], opts: ImportOptions): Promise<ImportProgress> {
  const progress: ImportProgress = { done: 0, total: sources.length, skipped: 0, failed: [], current: '' };
  const known = new Set(opts.existing.flatMap((p) => [p.original?.fingerprint, p.developed?.fingerprint].filter(Boolean) as string[]));
  const batch: Photo[] = [];
  const flush = async () => {
    if (!batch.length) return;
    const items = batch.splice(0);
    await opts.onPhotos(items);
  };

  await mapLimit(sources, 6, async (src) => {
      const kind = kindFromName(src.file.name);
      try {
        if (opts.signal?.aborted) throw new Error('Cancelled');
        if (!kind) throw new Error('Unsupported file type');
        const fp = await fingerprint(src.file);
        if (known.has(fp)) {
          progress.skipped++;
          return;
        }
        known.add(fp);
        const res = await proxyPool().run({ file: src.file, kind, proxyLongEdge: opts.proxyLongEdge, thumbLongEdge: THUMB_EDGE, knownFingerprint: fp });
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
