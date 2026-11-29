import { useEffect, useMemo, useState } from 'react';
import { FolderSearch, HardDrive, Link2, RefreshCw, Sparkles } from 'lucide-react';
import { Dialog } from '../components/common';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { checkLinks, linkDeveloped, linkOriginals, printRef, refreshFromSource, relinkMissing } from '../../files/linker';
import { ensurePermission, folderReachable, getFolders, pickAndLinkFolder, UserCancelled } from '../../files/fsAccess';
import type { LinkStatus, LinkedFolder, Photo } from '../../model/types';
import { invalidatePhotoUrls } from '../components/common';

const LABEL: Record<LinkStatus, string> = {
  linked: 'Linked',
  modified: 'Changed since import',
  missing: 'Missing',
  offline: 'Drive not connected',
  'no-permission': 'Access needs confirming',
  unlinked: 'Low-res only',
  unknown: 'Not checked',
};

export function LinksDialog({ onClose }: { onClose(): void }) {
  const photos = useProjectStore((s) => s.photos);
  const linkStatus = useProjectStore((s) => s.linkStatus);
  const project = useProjectStore((s) => s.project)!;
  const notify = useUI((s) => s.notify);
  const [busy, setBusy] = useState<string | null>(null);
  const [folders, setFolders] = useState<{ f: LinkedFolder; ok: boolean; reachable: boolean }[]>([]);
  const [suffixes, setSuffixes] = useState(project.settings.developedSuffixes.join(', '));

  const list = Object.values(photos);
  const counts = useMemo(() => {
    const c: Partial<Record<LinkStatus, number>> = {};
    for (const p of list) {
      const s = linkStatus[p.id] ?? 'unknown';
      c[s] = (c[s] ?? 0) + 1;
    }
    return c;
  }, [list, linkStatus]);
  const rawPreview = list.filter((p) => p.printSource === 'embedded-preview').length;

  const loadFolders = async () => {
    const fs = await getFolders();
    const used = new Set(list.flatMap((p) => [p.original?.folderId, p.developed?.folderId]));
    setFolders(await Promise.all(fs.filter((f) => used.has(f.id)).map(async (f) => ({ f, ok: await ensurePermission(f.handle, false), reachable: await folderReachable(f.handle) }))));
  };
  useEffect(() => {
    void loadFolders();
  }, [photos]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = (label: string, fn: () => Promise<void>) => async () => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      if (!(e instanceof UserCancelled)) notify(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(null);
      void loadFolders();
    }
  };

  const check = run('Checking links...', async () => {
    const st = await checkLinks(list, true, (d, t) => setBusy(`Checking links... ${d}/${t}`));
    useProjectStore.getState().setLinkStatus(st);
  });

  const applyUpdated = async (updated: Photo[]) => {
    await useProjectStore.getState().upsertPhotos(updated);
    updated.forEach((p) => invalidatePhotoUrls(p.id));
    useProjectStore.getState().bumpBlobVersion(updated.map((p) => p.id));
    useProjectStore.getState().setLinkStatus(Object.fromEntries(updated.map((p) => [p.id, 'linked' as const])));
  };

  const suffixList = () => suffixes.split(',').map((s) => s.trim()).filter(Boolean);

  const relink = run('Relinking...', async () => {
    const targets = list.filter((p) => ['missing', 'offline', 'no-permission', 'unknown'].includes(linkStatus[p.id] ?? 'unknown') && printRef(p));
    if (!targets.length) {
      notify('Nothing to relink. Run "Check links" first.', 'info');
      return;
    }
    const folder = await pickAndLinkFolder('photos');
    const { updated, notFound } = await relinkMissing(targets, folder, { onProgress: (m) => setBusy(m) });
    await useProjectStore.getState().upsertPhotos(updated);
    useProjectStore.getState().setLinkStatus(Object.fromEntries(updated.map((p) => [p.id, 'linked' as const])));
    notify(`${updated.length} relinked${notFound.length ? `, ${notFound.length} still not found` : ''}.`, notFound.length ? 'error' : 'success');
  });

  const developed = run('Linking developed versions...', async () => {
    useProjectStore.getState().update((d) => void (d.settings.developedSuffixes = suffixList()), { history: false });
    const folder = await pickAndLinkFolder('developed');
    const { updated, notFound } = await linkDeveloped(list, folder, { suffixes: suffixList(), proxyLongEdge: project.settings.proxyLongEdge, onlyRaw: true, onProgress: (m) => setBusy(m) });
    await applyUpdated(updated);
    notify(`${updated.length} RAW photo(s) now print from developed files${notFound.length ? `, ${notFound.length} without a match` : ''}.`, 'success');
  });

  const originals = run('Finding originals...', async () => {
    const targets = list.filter((p) => !p.original);
    if (!targets.length) {
      notify('Every photo already has a linked original.', 'info');
      return;
    }
    const folder = await pickAndLinkFolder('photos');
    const { updated, notFound } = await linkOriginals(targets, folder, { suffixes: suffixList(), proxyLongEdge: project.settings.proxyLongEdge, onProgress: (m) => setBusy(m) });
    await applyUpdated(updated);
    notify(`${updated.length} original(s) linked${notFound.length ? `, ${notFound.length} not found` : ''}.`, notFound.length ? 'error' : 'success');
  });

  const refreshModified = run('Refreshing changed photos...', async () => {
    const targets = list.filter((p) => linkStatus[p.id] === 'modified');
    const updated: Photo[] = [];
    for (const p of targets) {
      setBusy(`Refreshing ${p.fileName}...`);
      updated.push(await refreshFromSource(p, project.settings.proxyLongEdge));
    }
    await applyUpdated(updated);
    notify(`${updated.length} proxy(ies) updated from the edited originals.`, 'success');
  });

  const problems = list.filter((p) => {
    const s = linkStatus[p.id] ?? 'unknown';
    return s !== 'linked' && s !== 'unknown';
  });

  return (
    <Dialog title="High-res links" icon={<Link2 size={18} />} onClose={onClose} wide footer={<button className="btn" onClick={onClose}>Close</button>}>
      <p className="muted" style={{ margin: 0 }}>
        Each proxy remembers its original by folder, path, size and a content fingerprint. Exports read the originals, so keep the drive connected when you export. Editing works without it.
      </p>
      <div className="row wrap" style={{ gap: 6 }}>
        {(Object.keys(LABEL) as LinkStatus[])
          .filter((k) => counts[k])
          .map((k) => (
            <span key={k} className={`badge ${k === 'linked' ? 'ok' : k === 'unknown' ? '' : 'warn'}`}>
              {LABEL[k]}: {counts[k]}
            </span>
          ))}
        {rawPreview > 0 && <span className="badge warn">RAW using embedded preview: {rawPreview}</span>}
      </div>
      <div className="row wrap">
        <button className="btn primary" disabled={!!busy || !list.length} onClick={check}>
          <RefreshCw size={14} /> Check links
        </button>
        <button className="btn" disabled={!!busy} onClick={relink} title="Point missing photos to a folder (for example after renaming the SSD)">
          <FolderSearch size={14} /> Relink missing...
        </button>
        <button className="btn" disabled={!!busy || !counts.modified} onClick={refreshModified} title="Rebuild proxies for originals that were edited after import">
          <RefreshCw size={14} /> Refresh changed
        </button>
        <button className="btn" disabled={!!busy || !list.some((p) => !p.original)} onClick={originals}>
          <Link2 size={14} /> Find originals for low-res copies...
        </button>
      </div>
      {busy && <div className="card small">{busy}</div>}

      <div className="card col">
        <div className="row">
          <Sparkles size={15} />
          <strong className="grow">RAW photos: print from developed files</strong>
          <button className="btn sm" disabled={!!busy} onClick={developed}>
            Link developed versions...
          </button>
        </div>
        <span className="small muted">
          Pick the folder with your exported TIFF/JPEG files. They are matched by name (IMG_1234.CR3 ↔ IMG_1234.tif or IMG_1234-Edit.tif), the proxy is rebuilt from the developed file and exports use it.
        </span>
        <label className="field">
          Suffixes ignored when matching names
          <input className="input" value={suffixes} onChange={(e) => setSuffixes(e.target.value)} />
        </label>
      </div>

      {folders.length > 0 && (
        <div className="col" style={{ gap: 6 }}>
          <span className="section-title">Folders used by this album</span>
          {folders.map(({ f, ok, reachable }) => (
            <div key={f.id} className="row card" style={{ padding: '6px 10px' }}>
              <HardDrive size={15} />
              <span className="grow ellipsis">{f.name}</span>
              <span className={`badge ${ok && reachable ? 'ok' : 'warn'}`}>{!ok ? 'access needs confirming' : reachable ? 'connected' : 'not reachable'}</span>
              {!ok && (
                <button className="btn sm" onClick={run('Asking for access...', async () => void (await ensurePermission(f.handle, true)))}>
                  Allow access
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {problems.length > 0 && (
        <div className="col" style={{ gap: 4 }}>
          <span className="section-title">Needs attention</span>
          <table className="plain small">
            <thead>
              <tr>
                <th>Photo</th>
                <th>Status</th>
                <th>Expected at</th>
              </tr>
            </thead>
            <tbody>
              {problems.slice(0, 200).map((p) => (
                <tr key={p.id}>
                  <td>{p.fileName}</td>
                  <td>{LABEL[linkStatus[p.id] ?? 'unknown']}</td>
                  <td className="faint">{printRef(p)?.relativePath ?? '(no original linked)'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Dialog>
  );
}
