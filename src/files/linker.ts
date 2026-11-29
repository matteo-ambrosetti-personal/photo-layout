import { db, putPhotoBlobs } from '../db/db';
import type { FileRef, Id, LinkStatus, LinkedFolder, Photo, PhotoKind } from '../model/types';
import { kindFromName, stemOf } from '../imaging/kinds';
import { ensurePermission, folderReachable, resolveFile, walkPhotos, type FoundFile } from './fsAccess';
import { fingerprint } from './fingerprint';
import { fileRefFrom, proxyPool, THUMB_EDGE } from './importer';
import { mapLimit } from './concurrency';

/**
 * The low-res ↔ high-res mapping. Each Photo keeps a FileRef (linked folder +
 * relative path + size/date + content fingerprint) to its original, and
 * optionally to a developed version of a RAW. Exports always read through here.
 */

export function printRef(photo: Photo): FileRef | null {
  if (photo.printSource === 'developed' && photo.developed) return photo.developed;
  return photo.original;
}

async function folderMap(): Promise<Map<Id, LinkedFolder>> {
  return new Map((await db.folders.toArray()).map((f) => [f.id, f]));
}

export class LinkError extends Error {
  constructor(public status: LinkStatus, message: string) {
    super(message);
  }
}

function isNotFound(e: unknown): boolean {
  return e instanceof DOMException && (e.name === 'NotFoundError' || e.name === 'NotReadableError' || e.name === 'TypeMismatchError');
}

export async function checkLinks(photos: Photo[], interactive: boolean, onProgress?: (done: number, total: number) => void): Promise<Record<Id, LinkStatus>> {
  const folders = await folderMap();
  const out: Record<Id, LinkStatus> = {};
  const folderState = new Map<Id, LinkStatus | 'ok'>();
  for (const [id, f] of folders) {
    const needed = photos.some((p) => printRef(p)?.folderId === id);
    if (!needed) continue;
    if (!(await ensurePermission(f.handle, interactive))) folderState.set(id, 'no-permission');
    else folderState.set(id, (await folderReachable(f.handle)) ? 'ok' : 'offline');
  }
  let done = 0;
  await mapLimit(photos, 8, async (p) => {
    out[p.id] = await checkOne(p, folders, folderState);
    onProgress?.(++done, photos.length);
  });
  return out;
}

async function checkOne(p: Photo, folders: Map<Id, LinkedFolder>, folderState: Map<Id, LinkStatus | 'ok'>): Promise<LinkStatus> {
  const ref = printRef(p);
  if (!ref) return 'unlinked';
  const folder = folders.get(ref.folderId);
  if (!folder) return 'missing';
  const st = folderState.get(ref.folderId);
  if (st && st !== 'ok') return st;
  try {
    const file = await (await resolveFile(folder.handle, ref.relativePath)).getFile();
    if (file.size === ref.size && file.lastModified === ref.lastModified) return 'linked';
    return (await fingerprint(file)) === ref.fingerprint ? 'linked' : 'modified';
  } catch (e) {
    if (isNotFound(e)) return 'missing';
    return 'missing';
  }
}

/** Opens the high-res file used for print. */
export async function openPrintFile(photo: Photo): Promise<{ file: File; kind: PhotoKind; fromPreview: boolean }> {
  const ref = printRef(photo);
  if (!ref) throw new LinkError('unlinked', `${photo.fileName} has no linked original`);
  const folder = (await folderMap()).get(ref.folderId);
  if (!folder) throw new LinkError('missing', `The folder for ${photo.fileName} is no longer linked`);
  if (!(await ensurePermission(folder.handle, false))) throw new LinkError('no-permission', `Access to "${folder.name}" needs to be allowed again`);
  try {
    const file = await (await resolveFile(folder.handle, ref.relativePath)).getFile();
    return { file, kind: ref.kind, fromPreview: photo.printSource === 'embedded-preview' };
  } catch (e) {
    if (!(await folderReachable(folder.handle))) throw new LinkError('offline', `"${folder.name}" is not reachable. Is the drive connected?`);
    throw new LinkError('missing', `${ref.relativePath} was not found in "${folder.name}" (${e instanceof Error ? e.message : e})`);
  }
}

interface Index {
  byName: Map<string, FoundFile[]>;
  byStem: Map<string, FoundFile[]>;
}

export async function buildIndex(root: FileSystemDirectoryHandle, suffixes: string[], onProgress?: (n: number) => void, signal?: AbortSignal): Promise<Index> {
  const byName = new Map<string, FoundFile[]>();
  const byStem = new Map<string, FoundFile[]>();
  let n = 0;
  for await (const f of walkPhotos(root, { recursive: true, signal })) {
    const name = f.name.toLowerCase();
    (byName.get(name) ?? byName.set(name, []).get(name)!).push(f);
    const stem = normaliseStem(stemOf(f.name), suffixes);
    (byStem.get(stem) ?? byStem.set(stem, []).get(stem)!).push(f);
    if (++n % 200 === 0) onProgress?.(n);
  }
  onProgress?.(n);
  return { byName, byStem };
}

export function normaliseStem(stem: string, suffixes: string[]): string {
  let s = stem;
  let changed = true;
  while (changed) {
    changed = false;
    for (const suf of suffixes) {
      if (suf && s.toLowerCase().endsWith(suf.toLowerCase()) && s.length > suf.length) {
        s = s.slice(0, -suf.length);
        changed = true;
      }
    }
    // Lightroom / Photoshop numbered copies: IMG_1234-2, IMG_1234 (1). Only when the base
    // ends in a camera-style counter (3+ digits) or an edit suffix, so names like 2026-07-14 stay intact.
    const m = s.match(/^(.*?)(?:-\d{1,2}| \(\d{1,2}\))$/);
    if (m && (/(^|[^\d])\d{3,}$/.test(m[1]) || suffixes.some((suf) => suf && m[1].toLowerCase().endsWith(suf.toLowerCase())))) {
      s = m[1];
      changed = true;
    }
  }
  return s.toLowerCase();
}

/**
 * Re-points missing originals to a folder picked by the user (for example
 * after the SSD was renamed or the photos were reorganised).
 */
export async function relinkMissing(photos: Photo[], root: LinkedFolder, opts: { onProgress?: (msg: string) => void; signal?: AbortSignal } = {}): Promise<{ updated: Photo[]; notFound: Photo[] }> {
  const updated: Photo[] = [];
  const notFound: Photo[] = [];
  let index: Index | null = null;
  for (const p of photos) {
    if (opts.signal?.aborted) break;
    const which: 'original' | 'developed' = p.printSource === 'developed' && p.developed ? 'developed' : 'original';
    const ref = p[which];
    if (!ref) {
      notFound.push(p);
      continue;
    }
    let found: { handle: FileSystemFileHandle; relativePath: string } | null = null;
    // 1. Same relative path, or a shorter suffix of it (picked a sub/parent folder).
    const parts = ref.relativePath.split('/');
    for (let i = 0; i < parts.length && !found; i++) {
      const rel = parts.slice(i).join('/');
      try {
        const h = await resolveFile(root.handle, rel);
        const f = await h.getFile();
        if (f.size === ref.size) found = { handle: h, relativePath: rel };
      } catch {
        /* keep looking */
      }
    }
    // 2. Search the whole folder by file name, confirm with size and fingerprint.
    if (!found) {
      index ??= await buildIndex(root.handle, [], (n) => opts.onProgress?.(`Scanning "${root.name}": ${n} photos`), opts.signal);
      const cands = index.byName.get(ref.fileName.toLowerCase()) ?? [];
      for (const c of cands) {
        const f = await c.handle.getFile();
        if (f.size !== ref.size && cands.length > 1) continue;
        if (cands.length === 1 || (await fingerprint(f)) === ref.fingerprint) {
          found = { handle: c.handle, relativePath: c.relativePath };
          break;
        }
      }
    }
    if (!found) {
      notFound.push(p);
      continue;
    }
    const file = await found.handle.getFile();
    const fp = await fingerprint(file);
    const nextRef: FileRef = { ...ref, folderId: root.id, relativePath: found.relativePath, size: file.size, lastModified: file.lastModified, fingerprint: fp };
    updated.push({ ...p, [which]: nextRef });
    opts.onProgress?.(`Relinked ${updated.length}`);
  }
  return { updated, notFound };
}

const DEVELOPED_PREFERENCE: PhotoKind[] = ['tiff', 'jpeg', 'png', 'heic', 'webp', 'avif'];
const ORIGINAL_PREFERENCE: PhotoKind[] = ['tiff', 'raw', 'jpeg', 'heic', 'png', 'webp', 'avif'];

async function pickBest(cands: FoundFile[], preference: PhotoKind[]): Promise<FoundFile | null> {
  const scored = await Promise.all(
    cands.map(async (c) => {
      const kind = kindFromName(c.name);
      const rank = kind ? preference.indexOf(kind) : -1;
      const f = await c.handle.getFile();
      return { c, rank, modified: f.lastModified };
    }),
  );
  const ok = scored.filter((s) => s.rank >= 0).sort((a, b) => a.rank - b.rank || b.modified - a.modified);
  return ok[0]?.c ?? null;
}

/**
 * Re-creates a photo's proxy from another file (developed version or a newly
 * linked original) so what you lay out is exactly what prints.
 */
async function rebuildFrom(photo: Photo, folder: LinkedFolder, found: FoundFile, as: 'original' | 'developed', proxyLongEdge: number): Promise<Photo> {
  const file = await found.handle.getFile();
  const kind = kindFromName(file.name)!;
  const res = await proxyPool().run({ file, kind, proxyLongEdge, thumbLongEdge: THUMB_EDGE });
  await putPhotoBlobs(photo.id, res.proxy, res.thumb);
  const ref = fileRefFrom({ file, folder, relativePath: found.relativePath }, kind, res)!;
  const next: Photo = { ...photo, width: res.width, height: res.height, proxyWidth: res.proxyWidth, proxyHeight: res.proxyHeight, colorProfile: res.meta.colorProfile ?? photo.colorProfile };
  if (as === 'developed') {
    next.developed = ref;
    next.printSource = 'developed';
  } else {
    next.original = ref;
    next.printSource = res.fromPreview ? 'embedded-preview' : 'original';
    next.orientation = res.meta.orientation;
    next.captureDate = res.meta.captureDate ?? photo.captureDate;
    next.camera = res.meta.camera ?? photo.camera;
  }
  return next;
}

/** Matches developed TIFF/JPEG files to photos by file name (IMG_1234.CR3 ↔ IMG_1234-Edit.tif). */
export async function linkDeveloped(
  photos: Photo[],
  folder: LinkedFolder,
  opts: { suffixes: string[]; proxyLongEdge: number; onlyRaw: boolean; onProgress?: (msg: string) => void; signal?: AbortSignal },
): Promise<{ updated: Photo[]; notFound: Photo[] }> {
  const index = await buildIndex(folder.handle, opts.suffixes, (n) => opts.onProgress?.(`Scanning "${folder.name}": ${n} files`), opts.signal);
  const updated: Photo[] = [];
  const notFound: Photo[] = [];
  const targets = photos.filter((p) => !opts.onlyRaw || p.original?.kind === 'raw');
  let done = 0;
  await mapLimit(targets, 3, async (p) => {
    if (opts.signal?.aborted) return;
    const stem = normaliseStem(p.stem, opts.suffixes);
    const cands = (index.byStem.get(stem) ?? []).filter((c) => kindFromName(c.name) !== 'raw' && !(p.original && c.relativePath === p.original.relativePath && folder.id === p.original.folderId));
    const best = await pickBest(cands, DEVELOPED_PREFERENCE);
    if (!best) {
      notFound.push(p);
      return;
    }
    try {
      updated.push(await rebuildFrom(p, folder, best, 'developed', opts.proxyLongEdge));
    } catch {
      notFound.push(p);
    }
    opts.onProgress?.(`Linked ${updated.length} of ${targets.length} (${++done} checked)`);
  });
  return { updated, notFound };
}

/** For photos imported as low-res copies only: finds their originals by name. */
export async function linkOriginals(
  photos: Photo[],
  folder: LinkedFolder,
  opts: { suffixes: string[]; proxyLongEdge: number; onProgress?: (msg: string) => void; signal?: AbortSignal },
): Promise<{ updated: Photo[]; notFound: Photo[] }> {
  const index = await buildIndex(folder.handle, opts.suffixes, (n) => opts.onProgress?.(`Scanning "${folder.name}": ${n} files`), opts.signal);
  const updated: Photo[] = [];
  const notFound: Photo[] = [];
  await mapLimit(photos, 3, async (p) => {
    if (opts.signal?.aborted) return;
    const best = await pickBest(index.byStem.get(normaliseStem(p.stem, opts.suffixes)) ?? [], ORIGINAL_PREFERENCE);
    if (!best) {
      notFound.push(p);
      return;
    }
    try {
      updated.push(await rebuildFrom(p, folder, best, 'original', opts.proxyLongEdge));
    } catch {
      notFound.push(p);
    }
    opts.onProgress?.(`Linked ${updated.length} of ${photos.length}`);
  });
  return { updated, notFound };
}

/** Regenerates the proxy of a photo whose original changed on disk (e.g. re-edited). */
export async function refreshFromSource(photo: Photo, proxyLongEdge: number): Promise<Photo> {
  const ref = printRef(photo);
  if (!ref) throw new LinkError('unlinked', 'No linked file');
  const folder = (await folderMap()).get(ref.folderId);
  if (!folder) throw new LinkError('missing', 'Folder not linked');
  const handle = await resolveFile(folder.handle, ref.relativePath);
  return rebuildFrom(photo, folder, { handle, relativePath: ref.relativePath, name: ref.fileName }, photo.printSource === 'developed' ? 'developed' : 'original', proxyLongEdge);
}
