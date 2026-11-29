import { create } from 'zustand';
import type { LinkedFolder } from '../../model/types';
import { getFolders, locateInFolders, pickAndLinkFolder, rememberFolder, UserCancelled, walkPhotos, ensurePermission } from '../../files/fsAccess';
import { importSources, type ImportProgress, type ImportSource } from '../../files/importer';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';

interface ImportJob {
  running: boolean;
  label: string;
  progress: ImportProgress | null;
  last: ImportProgress | null;
  abort: AbortController | null;
}

export const useImportJob = create<ImportJob>(() => ({ running: false, label: '', progress: null, last: null, abort: null }));

async function run(label: string, sources: ImportSource[]): Promise<void> {
  const store = useProjectStore.getState();
  const project = store.project;
  if (!project) return;
  if (!sources.length) {
    useUI.getState().notify('No supported photos found there.', 'info');
    return;
  }
  const abort = new AbortController();
  useImportJob.setState({ running: true, label, progress: { done: 0, total: sources.length, skipped: 0, failed: [], current: '' }, abort });
  try {
    const result = await importSources(sources, {
      projectId: project.id,
      proxyLongEdge: project.settings.proxyLongEdge,
      existing: Object.values(store.photos),
      signal: abort.signal,
      onProgress: (p) => useImportJob.setState({ progress: p }),
      onPhotos: (photos) => {
        const st = useProjectStore.getState();
        const linked = Object.fromEntries(photos.map((p) => [p.id, p.original ? ('linked' as const) : ('unlinked' as const)]));
        st.setLinkStatus(linked);
        return st.upsertPhotos(photos);
      },
    });
    const added = result.done - result.skipped - result.failed.length;
    const parts = [`${added} photo${added === 1 ? '' : 's'} added`];
    if (result.skipped) parts.push(`${result.skipped} already in the album`);
    if (result.failed.length) parts.push(`${result.failed.length} could not be read`);
    useUI.getState().notify(parts.join(', '), result.failed.length ? 'error' : 'success');
    useImportJob.setState({ last: result });
  } finally {
    useImportJob.setState({ running: false, progress: null, abort: null });
  }
}

export async function importFolder(folder: LinkedFolder, recursive: boolean): Promise<void> {
  if (!(await ensurePermission(folder.handle, true))) throw new Error(`Access to "${folder.name}" was not allowed.`);
  const sources: ImportSource[] = [];
  useImportJob.setState({ running: true, label: `Scanning "${folder.name}"...`, progress: null });
  try {
    for await (const f of walkPhotos(folder.handle, { recursive })) sources.push({ file: await f.handle.getFile(), folder, relativePath: f.relativePath });
  } finally {
    useImportJob.setState({ running: false });
  }
  await run(`Importing from "${folder.name}"`, sources);
}

export async function pickFolderAndImport(recursive: boolean): Promise<void> {
  try {
    const folder = await pickAndLinkFolder('photos');
    await importFolder(folder, recursive);
  } catch (e) {
    if (!(e instanceof UserCancelled)) throw e;
  }
}

/**
 * Files chosen in a picker or dragged from Finder. Each must be inside a
 * linked folder so the app can find it again for print; if not, the user is
 * asked once to link the folder that contains them.
 */
export async function importFileHandles(handles: FileSystemFileHandle[]): Promise<void> {
  let folders = await getFolders();
  const sources: ImportSource[] = [];
  const unlocated: FileSystemFileHandle[] = [];
  for (const h of handles) {
    const loc = await locateInFolders(h, folders);
    if (loc) sources.push({ file: await h.getFile(), folder: loc.folder, relativePath: loc.relativePath });
    else unlocated.push(h);
  }
  if (unlocated.length && window.showDirectoryPicker) {
    useUI.getState().notify(`Choose the folder that contains ${unlocated[0].name} (for example the album folder on your SSD) so it can be linked.`, 'info');
    try {
      const dir = await window.showDirectoryPicker({ id: 'photos', mode: 'read', startIn: unlocated[0] });
      const folder = await rememberFolder(dir);
      folders = [...folders.filter((f) => f.id !== folder.id), folder];
      for (const h of unlocated) {
        const loc = await locateInFolders(h, [folder]);
        sources.push(loc ? { file: await h.getFile(), folder, relativePath: loc.relativePath } : { file: await h.getFile() });
      }
    } catch {
      for (const h of unlocated) sources.push({ file: await h.getFile() });
    }
  }
  await run('Importing photos', sources);
}

export async function importDirectoryHandle(dir: FileSystemDirectoryHandle): Promise<void> {
  const folder = await rememberFolder(dir);
  await importFolder(folder, true);
}

/** Low-res copies only (or a browser without folder access): originals are linked later by file name. */
export async function importLooseFiles(files: File[]): Promise<void> {
  await run('Importing low-res copies', files.map((file) => ({ file })));
}

export async function handleNativeDrop(dt: DataTransfer): Promise<void> {
  const items = Array.from(dt.items).filter((i) => i.kind === 'file');
  if (items.length && items[0].getAsFileSystemHandle) {
    const handles = (await Promise.all(items.map((i) => i.getAsFileSystemHandle!()))).filter(Boolean) as FileSystemHandle[];
    const dirs = handles.filter((h) => h.kind === 'directory') as FileSystemDirectoryHandle[];
    const files = handles.filter((h) => h.kind === 'file') as FileSystemFileHandle[];
    for (const d of dirs) await importDirectoryHandle(d);
    if (files.length) await importFileHandles(files);
    return;
  }
  await importLooseFiles(Array.from(dt.files));
}
