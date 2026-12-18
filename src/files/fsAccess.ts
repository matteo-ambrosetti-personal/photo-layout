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

/** One level of a linked folder: its subfolders and its photos, for the folder browser. */
export async function listFolder(root: FileSystemDirectoryHandle, path: string): Promise<{ dirs: string[]; files: FoundFile[] }> {
  let dir = root;
  for (const part of path.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(part);
  const dirs: string[] = [];
  for await (const entry of dir.values()) if (entry.kind === 'directory' && !entry.name.startsWith('.')) dirs.push(entry.name);
  dirs.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const files: FoundFile[] = [];
  for await (const f of walkPhotos(dir, { recursive: false }, path)) files.push(f);
  return { dirs, files };
}

/** Forgets a linked folder in this browser (the folder itself is not touched). */
export async function forgetFolder(id: string): Promise<void> {
  await db.folders.delete(id);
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

// ------------------------------------------------------------ exports folder

const EXPORT_FOLDER_KEY = 'exportFolder';

/** Chrome said no to writing in the folder (or the user said no to its question). */
export class NoWritePermission extends Error {
  constructor() {
    super('Permission to save in that folder was not given.');
  }
}

/** The exports folder chosen earlier, if any (it lives in this browser profile). */
export async function getExportFolder(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const row = await db.settings.get(EXPORT_FOLDER_KEY);
    return (row?.value as FileSystemDirectoryHandle | undefined) ?? null;
  } catch {
    return null;
  }
}

/**
 * Asks for the exports folder and remembers it. Chrome refuses the Desktop,
 * Documents and Downloads folders themselves ("contains system files"), so
 * the dialog explains to make a folder inside one of them first.
 */
export async function chooseExportFolder(): Promise<FileSystemDirectoryHandle> {
  if (!window.showDirectoryPicker) throw new Error('Saving into a folder needs Chrome, Edge, Brave or Arc.');
  let h: FileSystemDirectoryHandle;
  try {
    h = await window.showDirectoryPicker({ id: 'export', mode: 'readwrite' });
  } catch (e) {
    if (isAbort(e)) throw new UserCancelled();
    throw e;
  }
  if (!(await ensurePermission(h, true, 'readwrite'))) throw new NoWritePermission();
  await db.settings.put({ key: EXPORT_FOLDER_KEY, value: h });
  return h;
}

/** The remembered exports folder, once it can be written to (asks Chrome again when needed), or null. */
export async function readyExportFolder(h: FileSystemDirectoryHandle): Promise<FileSystemDirectoryHandle | null> {
  if (!(await ensurePermission(h, true, 'readwrite'))) throw new NoWritePermission();
  return (await folderReachable(h)) ? h : null;
}

/** "My album - Printed sheets - 2026-12-16 0912": one new folder per export. */
export function exportFolderName(album: string, label: string, when: Date): string {
  const p2 = (n: number) => String(n).padStart(2, '0');
  const stamp = `${when.getFullYear()}-${p2(when.getMonth() + 1)}-${p2(when.getDate())} ${p2(when.getHours())}${p2(when.getMinutes())}`;
  const clean = (s: string) =>
    s
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 80) || 'Album';
  return `${clean(album)} - ${label} - ${stamp}`;
}

/** The first of "name", "name (2)", "name (3)"... that is not taken. */
export async function uniqueName(name: string, taken: (n: string) => Promise<boolean>): Promise<string> {
  if (!(await taken(name))) return name;
  for (let i = 2; ; i++) {
    const n = `${name} (${i})`;
    if (!(await taken(n))) return n;
  }
}

/** Makes a new subfolder for one export. */
export async function newExportSubfolder(parent: FileSystemDirectoryHandle, name: string): Promise<FileSystemDirectoryHandle> {
  const free = await uniqueName(name, async (n) => {
    try {
      await parent.getDirectoryHandle(n);
      return true;
    } catch {
      return false;
    }
  });
  return parent.getDirectoryHandle(free, { create: true });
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
