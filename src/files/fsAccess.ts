import { db } from '../db/db';
import { uid } from '../model/ops';
import type { LinkedFolder } from '../model/types';
import { ACCEPT_TYPES, kindFromName } from '../imaging/kinds';

export const supportsFolderAccess = (): boolean => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

export class UserCancelled extends Error {
  constructor() {
    super('Cancelled');
  }
}

function isAbort(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError';
}

/** Lets the user pick a folder (e.g. on the SSD) and remembers it. Re-uses an existing link to the same folder. */
export async function pickAndLinkFolder(id = 'photos'): Promise<LinkedFolder> {
  if (!window.showDirectoryPicker) throw new Error('This browser cannot link folders. Use Chrome, Edge, Brave or Arc.');
  let handle: FileSystemDirectoryHandle;
  try {
    handle = await window.showDirectoryPicker({ id, mode: 'read' });
  } catch (e) {
    if (isAbort(e)) throw new UserCancelled();
    throw e;
  }
  return rememberFolder(handle);
}

export async function rememberFolder(handle: FileSystemDirectoryHandle): Promise<LinkedFolder> {
  for (const f of await db.folders.toArray()) {
    try {
      if (await f.handle.isSameEntry(handle)) return f;
    } catch {
      /* stale handle */
    }
  }
  const folder: LinkedFolder = { id: uid(), name: handle.name, handle, addedAt: Date.now() };
  await db.folders.put(folder);
  return folder;
}

export async function getFolders(): Promise<LinkedFolder[]> {
  return db.folders.toArray();
}

/**
 * Checks (and with `interactive`, requests) read permission. Chrome shows
 * "Allow on every visit" so the SSD stays linked across sessions.
 */
export async function ensurePermission(handle: FileSystemHandle, interactive: boolean, mode: 'read' | 'readwrite' = 'read'): Promise<boolean> {
  if (!handle.queryPermission) return true;
  const q = await handle.queryPermission({ mode });
  if (q === 'granted') return true;
  if (!interactive || !handle.requestPermission) return false;
  try {
    return (await handle.requestPermission({ mode })) === 'granted';
  } catch {
    return false;
  }
}

/** True when the folder can be listed (false when the drive is unplugged or the folder deleted). */
export async function folderReachable(handle: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    for await (const _ of handle.keys()) break;
    return true;
  } catch {
    return false;
  }
}

export interface FoundFile {
  handle: FileSystemFileHandle;
  relativePath: string;
  name: string;
}

/** Recursively lists supported photo files inside a folder. */
export async function* walkPhotos(dir: FileSystemDirectoryHandle, opts: { recursive: boolean; signal?: AbortSignal; all?: boolean } = { recursive: true }, prefix = ''): AsyncGenerator<FoundFile> {
  const entries: FileSystemHandle[] = [];
  for await (const entry of dir.values()) entries.push(entry);
  entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  for (const entry of entries) {
    if (opts.signal?.aborted) return;
    if (entry.name.startsWith('.')) continue;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === 'file') {
      if (opts.all || kindFromName(entry.name)) yield { handle: entry as FileSystemFileHandle, relativePath: path, name: entry.name };
    } else if (opts.recursive && entry.kind === 'directory') {
      yield* walkPhotos(entry as FileSystemDirectoryHandle, opts, path);
    }
  }
}

export async function resolveFile(root: FileSystemDirectoryHandle, relativePath: string): Promise<FileSystemFileHandle> {
  const parts = relativePath.split('/').filter(Boolean);
  let dir = root;
  for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
  return dir.getFileHandle(parts[parts.length - 1]);
}

/** Finds which linked folder contains a file handle and its relative path. */
export async function locateInFolders(handle: FileSystemFileHandle, folders: LinkedFolder[]): Promise<{ folder: LinkedFolder; relativePath: string } | null> {
  for (const folder of folders) {
    try {
      const path = await folder.handle.resolve(handle);
      if (path) return { folder, relativePath: path.join('/') };
    } catch {
      /* not reachable */
    }
  }
  return null;
}

export async function pickFiles(): Promise<FileSystemFileHandle[]> {
  if (!window.showOpenFilePicker) throw new Error('This browser cannot pick files with links. Use Chrome, Edge, Brave or Arc.');
  try {
    return await window.showOpenFilePicker({ id: 'photos', multiple: true, types: ACCEPT_TYPES });
  } catch (e) {
    if (isAbort(e)) throw new UserCancelled();
    throw e;
  }
}

/** Writable destination folder for exports (asks once per session). */
export async function pickExportFolder(): Promise<FileSystemDirectoryHandle> {
  if (!window.showDirectoryPicker) throw new Error('Folder export needs Chrome, Edge, Brave or Arc.');
  try {
    const h = await window.showDirectoryPicker({ id: 'export', mode: 'readwrite' });
    if (!(await ensurePermission(h, true, 'readwrite'))) throw new Error('Permission to write in that folder was refused.');
    return h;
  } catch (e) {
    if (isAbort(e)) throw new UserCancelled();
    throw e;
  }
}

export async function writeFile(dir: FileSystemDirectoryHandle, name: string, data: Blob): Promise<void> {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(data);
  await w.close();
}

/** Saves a blob: through a save dialog when available, otherwise as a download. */
export async function saveBlob(blob: Blob, suggestedName: string, description: string, mime: string, ext: string): Promise<boolean> {
  if (window.showSaveFilePicker) {
    try {
      const fh = await window.showSaveFilePicker({ id: 'save', suggestedName, types: [{ description, accept: { [mime]: [ext] } }] });
      const w = await fh.createWritable();
      await w.write(blob);
      await w.close();
      return true;
    } catch (e) {
      if (isAbort(e)) return false;
      throw e;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = suggestedName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
