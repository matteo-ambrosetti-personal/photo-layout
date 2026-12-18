import { create } from 'zustand';
import type { LinkedFolder, Photo } from '../../model/types';
import { forgetFolder, getFolders, locateInFolders, pickAndLinkFolder, rememberFolder, UserCancelled, walkPhotos, ensurePermission, type FoundFile } from '../../files/fsAccess';
import { db } from '../../db/db';
import { importSources, type ImportProgress, type ImportSource } from '../../files/importer';
import { refreshFromSource } from '../../files/linker';
import { mapLimit } from '../../files/concurrency';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';

interface ImportJob {
  running: boolean;
  label: string;
  progress: ImportProgress | null;
  last: ImportProgress | null;
  abort: AbortController | null;
  /** Imports waiting for the one running to finish. */
  queued: number;
}

export const useImportJob = create<ImportJob>(() => ({ running: false, label: '', progress: null, last: null, abort: null, queued: 0 }));

/**
 * Imports run one after the other: a second import started while one runs (a drop, another
 * folder) waits, then reads the album afresh, so the same file is never added twice.
 */
let chain: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const waiting = useImportJob.getState().running || useImportJob.getState().queued > 0;
  if (waiting) {
    useImportJob.setState((s) => ({ queued: s.queued + 1 }));
    useUI.getState().notify('Queued: it starts when the current import finishes.', 'info');
  }
  const next = chain.then(
    () => {
      if (waiting) useImportJob.setState((s) => ({ queued: Math.max(0, s.queued - 1) }));
      return fn();
    },
    () => {
      if (waiting) useImportJob.setState((s) => ({ queued: Math.max(0, s.queued - 1) }));
      return fn();
    },
  );
  chain = next.catch(() => undefined);
  return next;
}

async function run(label: string, sources: ImportSource[]): Promise<void> {
  const store = useProjectStore.getState();
  const project = store.project;
  if (!project) return;
  if (!sources.length) {
    useUI.getState().notify('No supported photos found there.', 'info');
    return;
  }
  const abort = new AbortController();
  useImportJob.setState({ running: true, label, progress: { done: 0, total: sources.length, skipped: 0, updated: 0, failed: [], current: '' }, abort });
  try {
    const result = await importSources(sources, {
      projectId: project.id,
      proxyLongEdge: project.settings.proxyLongEdge,
      // Read now, not when the import was asked for: an import that ran meanwhile counts.
      existing: Object.values(useProjectStore.getState().photos),
      signal: abort.signal,
      onProgress: (p) => useImportJob.setState({ progress: p }),
      onPhotos: (photos) => {
        const st = useProjectStore.getState();
        const linked = Object.fromEntries(photos.map((p) => [p.id, p.original ? ('linked' as const) : ('unlinked' as const)]));
        st.setLinkStatus(linked);
        return st.upsertPhotos(photos);
      },
      onUpdated: async (photos) => {
        const st = useProjectStore.getState();
        st.setLinkStatus(Object.fromEntries(photos.map((p) => [p.id, p.original || p.developed ? ('linked' as const) : ('unlinked' as const)])));
        await st.upsertPhotos(photos);
        st.bumpBlobVersion(photos.map((p) => p.id));
      },
    });
    useUI.getState().notify(importSummary(result), result.failed.length ? 'error' : 'success');
    useImportJob.setState({ last: result });
  } finally {
    useImportJob.setState({ running: false, progress: null, abort: null });
  }
}

export function importSummary(r: ImportProgress): string {
  const added = r.done - r.skipped - r.updated - r.failed.length;
  const parts = [`${added} photo${added === 1 ? '' : 's'} added`];
  if (r.updated) parts.push(`${r.updated} already in the album and refreshed`);
  if (r.skipped) parts.push(`${r.skipped} already in the album`);
  if (r.failed.length) parts.push(`${r.failed.length} could not be read`);
  return parts.join(', ');
}

async function scanAndRun(folder: LinkedFolder, recursive: boolean): Promise<void> {
  const sources: ImportSource[] = [];
  useImportJob.setState({ running: true, label: `Scanning "${folder.name}"...`, progress: null });
  try {
    for await (const f of walkPhotos(folder.handle, { recursive })) sources.push({ file: await f.handle.getFile(), folder, relativePath: f.relativePath });
  } finally {
    useImportJob.setState({ running: false });
  }
  await run(`Importing from "${folder.name}"`, sources);
}

export async function importFolder(folder: LinkedFolder, recursive: boolean): Promise<void> {
  // Asked before waiting in the queue: Chrome only shows its prompt right after a click.
  if (!(await ensurePermission(folder.handle, true))) throw new Error(`Access to "${folder.name}" was not allowed.`);
  await serial(() => scanAndRun(folder, recursive));
}

/** The photos ticked in the folder browser. */
export async function importChosen(folder: LinkedFolder, files: FoundFile[]): Promise<void> {
  if (!(await ensurePermission(folder.handle, true))) throw new Error(`Access to "${folder.name}" was not allowed.`);
  await serial(async () => {
    const sources: ImportSource[] = [];
    for (const f of files) sources.push({ file: await f.handle.getFile(), folder, relativePath: f.relativePath });
    await run(`Importing ${files.length} photo${files.length === 1 ? '' : 's'} from "${folder.name}"`, sources);
  });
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
  await serial(() => run('Importing photos', sources));
}

export async function importDirectoryHandle(dir: FileSystemDirectoryHandle): Promise<void> {
  const folder = await rememberFolder(dir);
  await importFolder(folder, true);
}

/** Low-res copies only (or a browser without folder access): originals are linked later by file name. */
export async function importLooseFiles(files: File[]): Promise<void> {
  await serial(() => run('Importing low-res copies', files.map((file) => ({ file }))));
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

/** The long edge a photo's preview copy has at this setting (never larger than the photo). */
export const proxyEdgeFor = (p: Photo, setting: number): number => Math.min(setting, Math.max(p.width, p.height));

/** Photos whose preview copy is not at the chosen size and that can be remade from their file. */
export function proxiesToRemake(photos: Photo[], setting: number): Photo[] {
  return photos.filter((p) => (p.original || p.developed) && Math.abs(Math.max(p.proxyWidth, p.proxyHeight) - proxyEdgeFor(p, setting)) > 2);
}

/** Remakes preview copies at the size chosen now, from the files on the drive. */
export async function remakeProxies(photos: Photo[]): Promise<void> {
  const st = useProjectStore.getState();
  const edge = st.project?.settings.proxyLongEdge;
  if (!edge || !photos.length) return;
  await serial(async () => {
    const abort = new AbortController();
    const progress: ImportProgress = { done: 0, total: photos.length, skipped: 0, updated: 0, failed: [], current: '' };
    useImportJob.setState({ running: true, label: 'Remaking preview copies', progress: { ...progress }, abort });
    try {
      await mapLimit(photos, 3, async (p) => {
        try {
          if (abort.signal.aborted) throw new Error('Cancelled');
          const next = await refreshFromSource(p, edge);
          await useProjectStore.getState().upsertPhotos([next]);
          useProjectStore.getState().bumpBlobVersion([p.id]);
          progress.updated++;
        } catch (e) {
          progress.failed.push({ name: p.fileName, error: e instanceof Error ? e.message : String(e) });
        } finally {
          progress.done++;
          progress.current = p.fileName;
          useImportJob.setState({ progress: { ...progress } });
        }
      });
      const failed = progress.failed.length;
      useUI.getState().notify(`${progress.updated} preview cop${progress.updated === 1 ? 'y' : 'ies'} remade${failed ? `, ${failed} could not be read (is the drive connected?)` : ''}.`, failed ? 'error' : 'success');
      useImportJob.setState({ last: progress });
    } finally {
      useImportJob.setState({ running: false, progress: null, abort: null });
    }
  });
}

/**
 * Forgets a linked folder after saying how many photos print from it. The folder and its
 * photos are not touched. Returns false when the user keeps the link.
 */
export async function unlinkFolder(f: LinkedFolder): Promise<boolean> {
  const photos = Object.values(useProjectStore.getState().photos);
  const uses = (p: { original: { folderId: string } | null; developed: { folderId: string } | null }) => p.original?.folderId === f.id || p.developed?.folderId === f.id;
  const here = photos.filter(uses);
  const everywhere = await db.photos.filter(uses).count();
  const elsewhere = everywhere - here.length;
  const what = [here.length ? `${here.length} photo${here.length === 1 ? '' : 's'} in this album` : '', elsewhere ? `${elsewhere} in other albums` : ''].filter(Boolean).join(' and ');
  const msg = what
    ? `${what} print from "${f.name}". Without the link they show as not linked until you link the folder again (or relink them from the links button). Remove the link to "${f.name}"? The folder and its photos are not touched.`
    : `Remove the link to "${f.name}"? The folder and its photos are not touched.`;
  if (!confirm(msg)) return false;
  await forgetFolder(f.id);
  if (here.length) useProjectStore.getState().setLinkStatus(Object.fromEntries(here.map((p) => [p.id, 'missing' as const])));
  useUI.getState().notify(`"${f.name}" is no longer linked.`, 'success');
  return true;
}
