import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, Folder, FolderOpen, FolderPlus, HardDrive, RefreshCw, Unlink } from 'lucide-react';
import { Dialog } from '../components/common';
import { useSeen } from '../components/useSeen';
import { ensurePermission, folderReachable, getFolders, listFolder, pickAndLinkFolder, UserCancelled, type FoundFile } from '../../files/fsAccess';
import { placeKey, photoPlaces } from '../../files/dedupe';
import { proxyPool } from '../../files/importer';
import { kindFromName } from '../../imaging/kinds';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import type { LinkedFolder } from '../../model/types';
import { importChosen, importFolder, unlinkFolder, useImportJob } from './importActions';

type FolderState = { f: LinkedFolder; access: 'ok' | 'ask' | 'offline' };

/**
 * The folders linked in this browser: open one to see its photos (marked when they are in
 * the album already), tick the ones to import, or remove a link that is no longer wanted.
 */
export function FolderBrowser({ onClose }: { onClose(): void }) {
  const notify = useUI((s) => s.notify);
  const start = useUI((s) => s.folderToOpen);
  const job = useImportJob();
  const [folders, setFolders] = useState<FolderState[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(start);

  const load = useCallback(async () => {
    const list = await getFolders();
    list.sort((a, b) => a.name.localeCompare(b.name));
    setFolders(await Promise.all(list.map(async (f) => ({ f, access: (await ensurePermission(f.handle, false)) ? ((await folderReachable(f.handle)) ? ('ok' as const) : ('offline' as const)) : ('ask' as const) }))));
  }, []);
  useEffect(() => void load(), [load]);

  const open = folders?.find((x) => x.f.id === openId) ?? null;

  const link = async () => {
    try {
      const f = await pickAndLinkFolder('photos');
      await load();
      setOpenId(f.id);
    } catch (e) {
      if (!(e instanceof UserCancelled)) notify(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const unlink = async (f: LinkedFolder) => {
    if (!(await unlinkFolder(f))) return;
    if (openId === f.id) setOpenId(null);
    await load();
  };

  return (
    <Dialog
      title="Linked folders"
      icon={<HardDrive size={18} />}
      onClose={onClose}
      wide
      footer={
        <button className="btn" onClick={onClose}>
          {job.running ? 'Continue in background' : 'Close'}
        </button>
      }
    >
      <div className="folders-layout">
        <nav className="folders-list" aria-label="Linked folders">
          {folders === null && <span className="muted small">Loading...</span>}
          {folders?.length === 0 && <p className="muted small">No folder is linked yet. Link the folder that holds your photos (for example on your SSD).</p>}
          {folders?.map(({ f, access }) => (
            <div key={f.id} className={`folder-row ${openId === f.id ? 'active' : ''}`}>
              <button className="folder-open" onClick={() => setOpenId(f.id)} aria-current={openId === f.id ? 'true' : undefined} title={`Open ${f.name}`}>
                {openId === f.id ? <FolderOpen size={15} /> : <Folder size={15} />}
                <span className="grow ellipsis">{f.name}</span>
                {access !== 'ok' && <span className="badge warn">{access === 'offline' ? 'not connected' : 'needs access'}</span>}
              </button>
              <button className="btn icon sm ghost" aria-label={`Remove the link to ${f.name}`} title="Remove this link" onClick={() => void unlink(f)}>
                <Unlink size={13} />
              </button>
            </div>
          ))}
          <button className="btn sm" onClick={() => void link()}>
            <FolderPlus size={14} /> Link another folder
          </button>
        </nav>
        <section className="folder-pane">
          {open ? (
            <FolderPane key={open.f.id} folder={open.f} access={open.access} onAccess={load} />
          ) : (
            <div className="muted small folder-empty">
              <FolderOpen size={28} className="faint" />
              <p>Open a folder to see its photos, check which ones are in this album and import the ones you want.</p>
            </div>
          )}
        </section>
      </div>
    </Dialog>
  );
}

function FolderPane({ folder, access, onAccess }: { folder: LinkedFolder; access: FolderState['access']; onAccess(): void }) {
  const notify = useUI((s) => s.notify);
  const photos = useProjectStore((s) => s.photos);
  const proxyEdge = useProjectStore((s) => s.project?.settings.proxyLongEdge ?? 1600);
  const job = useImportJob();
  const [path, setPath] = useState('');
  const [listing, setListing] = useState<{ dirs: string[]; files: FoundFile[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (access !== 'ok') return;
    let live = true;
    setListing(null);
    setError(null);
    listFolder(folder.handle, path)
      .then((l) => live && setListing(l))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [folder, path, access]);

  const inAlbum = useMemo(() => new Set(Object.values(photos).flatMap(photoPlaces)), [photos]);
  const files = listing?.files ?? [];
  const isIn = (f: FoundFile) => inAlbum.has(placeKey(folder.id, f.relativePath));
  const fresh = files.filter((f) => !isIn(f));
  const chosen = files.filter((f) => ticked.has(f.relativePath));
  const crumbs = path ? path.split('/') : [];

  const toggle = useCallback(
    (rel: string) =>
      setTicked((t) => {
        const n = new Set(t);
        if (n.has(rel)) n.delete(rel);
        else n.add(rel);
        return n;
      }),
    [],
  );

  const guard = (fn: () => Promise<void>) => () =>
    void fn().catch((e) => {
      if (!(e instanceof UserCancelled)) notify(e instanceof Error ? e.message : String(e), 'error');
    });

  if (access !== 'ok')
    return (
      <div className="col folder-empty">
        <p className="small">{access === 'offline' ? `"${folder.name}" cannot be reached: connect the drive it is on, then try again.` : `Chrome needs your permission to read "${folder.name}" again.`}</p>
        <button
          className="btn primary"
          onClick={guard(async () => {
            await ensurePermission(folder.handle, true);
            onAccess();
          })}
        >
          <RefreshCw size={14} /> {access === 'offline' ? 'Try again' : 'Allow access'}
        </button>
      </div>
    );

  return (
    <div className="col folder-pane-inner">
      <div className="row wrap folder-head">
        <nav className="crumbs grow" aria-label="Folder path">
          <button className={`link ${path ? '' : 'here'}`} onClick={() => setPath('')}>
            {folder.name}
          </button>
          {crumbs.map((c, i) => (
            <span key={i} className="row" style={{ gap: 2 }}>
              <ChevronRight size={12} className="faint" />
              <button className={`link ${i === crumbs.length - 1 ? 'here' : ''}`} onClick={() => setPath(crumbs.slice(0, i + 1).join('/'))}>
                {c}
              </button>
            </span>
          ))}
        </nav>
        <button className="btn sm" disabled={job.running} title={`Imports every photo of "${folder.name}" and its subfolders that is not in the album yet`} onClick={guard(() => importFolder(folder, true))}>
          <RefreshCw size={13} /> Import all new
        </button>
      </div>
      {error && <p className="warn-text small">{error}</p>}
      {!listing && !error && <span className="muted small">Reading the folder...</span>}
      {listing && (
        <>
          {listing.dirs.length > 0 && (
            <div className="row wrap folder-dirs">
              {listing.dirs.map((d) => (
                <button key={d} className="chip" onClick={() => setPath(path ? `${path}/${d}` : d)}>
                  <Folder size={13} /> {d}
                </button>
              ))}
            </div>
          )}
          <div className="row wrap small folder-tools">
            <span className="muted grow">
              {files.length} photo{files.length === 1 ? '' : 's'} here · {files.length - fresh.length} in this album
            </span>
            <button className="btn sm ghost" disabled={!fresh.length} onClick={() => setTicked(new Set(fresh.map((f) => f.relativePath)))}>
              Tick all not in the album
            </button>
            {ticked.size > 0 && (
              <button className="btn sm ghost" onClick={() => setTicked(new Set())}>
                Clear
              </button>
            )}
          </div>
          <div className="browse-grid" aria-label="Photos in this folder">
            {files.map((f) => (
              <BrowseCell key={f.relativePath} file={f} folderId={folder.id} inAlbum={isIn(f)} ticked={ticked.has(f.relativePath)} onToggle={toggle} />
            ))}
            {!files.length && <span className="muted small">No photos in this folder{listing.dirs.length ? ': open a subfolder above' : ''}.</span>}
          </div>
          <div className="row folder-foot">
            <span className="faint small grow">New photos get {proxyEdge} px preview copies.</span>
            <button
              className="btn primary"
              disabled={!chosen.length || job.running}
              onClick={guard(async () => {
                await importChosen(folder, chosen);
                setTicked(new Set());
              })}
            >
              <Check size={14} /> Import {chosen.length || ''} ticked
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Small pictures for browsing, made on the fly and kept only while the app is open. */
const thumbCache = new Map<string, Promise<string | null>>();
function browseThumb(key: string, file: FoundFile): Promise<string | null> {
  let p = thumbCache.get(key);
  if (!p) {
    p = (async () => {
      const kind = kindFromName(file.name);
      if (!kind) return null;
      const res = await proxyPool().run({ file: await file.handle.getFile(), kind, proxyLongEdge: 240, thumbLongEdge: 240, knownFingerprint: '-' });
      return URL.createObjectURL(res.thumb);
    })().catch(() => null);
    thumbCache.set(key, p);
  }
  return p;
}

const BrowseCell = memo(function BrowseCell({ file, folderId, inAlbum, ticked, onToggle }: { file: FoundFile; folderId: string; inAlbum: boolean; ticked: boolean; onToggle(rel: string): void }) {
  const ref = useRef<HTMLLabelElement>(null);
  const seen = useSeen(ref);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!seen) return;
    let live = true;
    void browseThumb(`${folderId}/${file.relativePath}`, file).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [seen, file, folderId]);
  return (
    <label ref={ref} className={`browse-cell ${ticked ? 'ticked' : ''} ${inAlbum ? 'in-album' : ''}`} title={file.name} data-file={file.name}>
      <span className="browse-img">{url ? <img src={url} alt="" draggable={false} /> : null}</span>
      <span className="row browse-name">
        <input type="checkbox" checked={ticked} onChange={() => onToggle(file.relativePath)} aria-label={`Import ${file.name}`} />
        <span className="ellipsis grow small">{file.name}</span>
      </span>
      {inAlbum && (
        <span className="badge ok browse-badge">
          <Check size={11} /> In the album
        </span>
      )}
    </label>
  );
});
