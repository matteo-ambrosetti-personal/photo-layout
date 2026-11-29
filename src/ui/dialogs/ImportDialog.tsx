import { useEffect, useRef, useState } from 'react';
import { FolderPlus, Files, ImageDown, ImagePlus, RefreshCw } from 'lucide-react';
import { Dialog, ProgressBar, Seg } from '../components/common';
import { getFolders, pickFiles, supportsFolderAccess, UserCancelled } from '../../files/fsAccess';
import { importFileHandles, importFolder, importLooseFiles, pickFolderAndImport, useImportJob } from './importActions';
import { useUI } from '../../store/uiStore';
import { useProjectStore } from '../../store/projectStore';
import type { LinkedFolder } from '../../model/types';

export function ImportDialog({ onClose }: { onClose(): void }) {
  const notify = useUI((s) => s.notify);
  const job = useImportJob();
  const project = useProjectStore((s) => s.project)!;
  const [recursive, setRecursive] = useState(true);
  const [folders, setFolders] = useState<LinkedFolder[]>([]);
  const looseInput = useRef<HTMLInputElement>(null);
  const fsa = supportsFolderAccess();

  useEffect(() => {
    void getFolders().then(setFolders);
  }, [job.running]);

  const guard = (fn: () => Promise<void>) => async () => {
    try {
      await fn();
    } catch (e) {
      if (!(e instanceof UserCancelled)) notify(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const proxyEdge = project.settings.proxyLongEdge;
  return (
    <Dialog title="Add photos" icon={<ImagePlus size={18} />} onClose={onClose} footer={<button className="btn" onClick={onClose}>{job.running ? 'Continue in background' : 'Close'}</button>}>
      <p className="muted" style={{ margin: 0 }}>
        The app reads your photos where they are (for example on the SSD), keeps a small proxy of each one for layout, and remembers exactly where the original is for printing. Originals are never copied or changed.
      </p>
      <div className="row wrap">
        <span className="small muted">Proxy size</span>
        <Seg
          value={String(proxyEdge)}
          onChange={(v) => useProjectStore.getState().update((d) => void (d.settings.proxyLongEdge = Number(v)), { history: false })}
          label="Proxy size"
          options={[
            { value: '1200', label: 'Small', title: '1200 px, about 150 KB each' },
            { value: '1600', label: 'Standard', title: '1600 px, about 250 KB each' },
            { value: '2400', label: 'Large', title: '2400 px, about 500 KB each, sharper when zooming' },
          ]}
        />
        <label className="row small" style={{ marginLeft: 'auto' }}>
          <input type="checkbox" checked={recursive} onChange={(e) => setRecursive(e.target.checked)} /> Include subfolders
        </label>
      </div>

      <div className="col">
        <button className="btn primary" style={{ height: 40, justifyContent: 'flex-start' }} disabled={!fsa || job.running} onClick={guard(() => pickFolderAndImport(recursive))}>
          <FolderPlus size={17} /> Link a folder and import its photos
        </button>
        <button className="btn" style={{ height: 40, justifyContent: 'flex-start' }} disabled={!fsa || job.running} onClick={guard(async () => importFileHandles(await pickFiles()))}>
          <Files size={17} /> Choose individual photos
        </button>
        <input ref={looseInput} type="file" multiple hidden accept="image/*,.heic,.heif,.tif,.tiff,.dng,.cr2,.cr3,.nef,.arw,.raf,.orf,.rw2" onChange={(e) => e.target.files && guard(() => importLooseFiles(Array.from(e.target.files!)))()} />
        <button className="btn" style={{ height: 40, justifyContent: 'flex-start' }} disabled={job.running} onClick={() => looseInput.current?.click()}>
          <ImageDown size={17} /> Import low-res copies only (link the originals later)
        </button>
        {!fsa && <span className="small" style={{ color: 'var(--warn)' }}>Folder linking needs Chrome, Edge, Brave or Arc. In this browser you can import copies and link originals later from a supported browser.</span>}
      </div>

      {folders.length > 0 && (
        <div className="col" style={{ gap: 6 }}>
          <span className="section-title">Linked folders</span>
          {folders.map((f) => (
            <div key={f.id} className="row card" style={{ padding: '6px 10px' }}>
              <span className="grow ellipsis">{f.name}</span>
              <button className="btn sm" disabled={job.running} onClick={guard(() => importFolder(f, recursive))} title="Import photos from this folder that are not in the album yet">
                <RefreshCw size={13} /> Import new photos
              </button>
            </div>
          ))}
        </div>
      )}

      {job.running && (
        <div className="col card">
          <span className="small">{job.label}</span>
          {job.progress && (
            <>
              <ProgressBar value={job.progress.done / Math.max(1, job.progress.total)} />
              <span className="faint small ellipsis">
                {job.progress.done} of {job.progress.total} · {job.progress.current}
              </span>
            </>
          )}
        </div>
      )}
      {!job.running && job.last && job.last.failed.length > 0 && (
        <div className="col card">
          <span className="small" style={{ color: 'var(--danger)' }}>
            {job.last.failed.length} file(s) could not be read:
          </span>
          {job.last.failed.slice(0, 8).map((f) => (
            <span key={f.name} className="faint small">
              {f.name}: {f.error}
            </span>
          ))}
        </div>
      )}
    </Dialog>
  );
}
