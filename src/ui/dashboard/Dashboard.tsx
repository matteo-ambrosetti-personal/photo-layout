import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, BookOpenCheck, Copy, Download, FolderOpen, Plus, Trash2, Upload } from 'lucide-react';
import { db, deleteProjectEverything, type ProjectRow } from '../../db/db';
import { describeFormat } from '../../model/formats';
import { pageCount } from '../../model/ops';
import { migrateProject } from '../../model/migrations';
import { navigate } from '../App';
import { usePhotoUrl } from '../components/common';
import { NewProjectDialog } from './NewProjectDialog';
import { useUI } from '../../store/uiStore';
import { duplicateProject, exportArchive, importArchive } from '../../export/archive';
import { supportsFolderAccess } from '../../files/fsAccess';

export function Dashboard() {
  const [rows, setRows] = useState<ProjectRow[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const notify = useUI((s) => s.notify);
  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const all = await db.projects.orderBy('updatedAt').reverse().toArray();
    // Albums saved by an older version lack the newer settings: upgrade them as they are read,
    // as opening one does, so the list never reads a setting that is not there.
    setRows(all.map((r) => {
      try {
        return { ...r, data: migrateProject(r.data) };
      } catch {
        return r;
      }
    }));
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const onImport = async (file: File) => {
    setBusy('Importing album...');
    try {
      const id = await importArchive(file);
      notify('Album imported. Relink the high-res folder from Links when you need to export.', 'success');
      navigate(`/p/${id}`);
    } catch (e) {
      notify(`Could not import: ${e instanceof Error ? e.message : e}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="dashboard">
      {!supportsFolderAccess() && (
        <div className="banner">
          This browser cannot keep a link to your high-res folders. Use Chrome, Edge, Brave or Arc on the Mac for linking and print export.
        </div>
      )}
      <div className="dash-inner">
        <div className="dash-head">
          <div className="brand">
            <div className="brand-mark" aria-hidden />
            <div>
              <h1>Album Studio</h1>
              <div className="muted small">Photos stay on your Mac. Proxies for layout, originals for print.</div>
            </div>
          </div>
          <div className="spacer" />
          <input ref={fileInput} type="file" accept=".album,application/zip" hidden onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])} />
          <button className="btn" onClick={() => navigate('/guide')}>
            <BookOpenCheck size={15} /> Binding techniques
          </button>
          <button className="btn" onClick={() => fileInput.current?.click()}>
            <Upload size={15} /> Import .album
          </button>
          <button className="btn primary" onClick={() => setCreating(true)}>
            <Plus size={15} /> New album
          </button>
        </div>
        {busy && <div className="card muted">{busy}</div>}
        {rows && rows.length === 0 && (
          <div className="empty-state">
            <BookOpen size={36} className="muted" />
            <h2>Start your first album</h2>
            <p className="muted" style={{ maxWidth: 460, margin: 0 }}>
              Choose a format, link the folder with your photos (for example on your SSD) and drag photos into page layouts. Low-res proxies keep everything fast; print exports read the originals.
            </p>
            <button className="btn primary" onClick={() => setCreating(true)}>
              <Plus size={15} /> New album
            </button>
          </div>
        )}
        <div className="project-grid">
          {rows?.map((r) => (
            <ProjectCard
              key={r.id}
              row={r}
              onChanged={refresh}
              onExport={async () => {
                setBusy('Preparing .album file...');
                try {
                  await exportArchive(r.id);
                } catch (e) {
                  notify(`Export failed: ${e instanceof Error ? e.message : e}`, 'error');
                } finally {
                  setBusy(null);
                }
              }}
            />
          ))}
        </div>
      </div>
      {creating && <NewProjectDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

function ProjectCard({ row, onChanged, onExport }: { row: ProjectRow; onChanged(): void; onExport(): void }) {
  const url = usePhotoUrl(row.coverPhotoId, 'thumb');
  const p = row.data;
  // One album that cannot be read must not take the whole list down with it.
  let format = '';
  let pages: number | null = null;
  try {
    format = describeFormat(p.format);
    pages = pageCount(p);
  } catch {
    /* shown without its format or page count */
  }
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };
  return (
    <div className="project-card" onClick={() => navigate(`/p/${row.id}`)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navigate(`/p/${row.id}`)}>
      <div className="cover">{url ? <img src={url} alt="" /> : <BookOpen size={32} className="faint" />}</div>
      <div className="meta">
        <div className="row">
          <strong className="grow ellipsis">{row.name}</strong>
        </div>
        <div className="muted small ellipsis">{format}</div>
        <div className="faint small">
          {pages !== null && `${pages} pages · `}edited {new Date(row.updatedAt).toLocaleDateString()}
        </div>
        <div className="row" style={{ marginTop: 6, gap: 4 }}>
          <button className="btn sm" onClick={stop(() => navigate(`/p/${row.id}`))}>
            <FolderOpen size={13} /> Open
          </button>
          <div className="spacer" />
          <button
            className="btn icon sm ghost"
            title="Duplicate (for example to try another format)"
            onClick={stop(async () => {
              await duplicateProject(row.id);
              onChanged();
            })}
          >
            <Copy size={14} />
          </button>
          <button className="btn icon sm ghost" title="Export .album backup" onClick={stop(onExport)}>
            <Download size={14} />
          </button>
          <button
            className="btn icon sm ghost danger"
            title="Delete"
            onClick={stop(async () => {
              if (!confirm(`Delete "${row.name}"? Proxies and layout are removed from this browser. Your original photos are not touched.`)) return;
              await deleteProjectEverything(row.id);
              onChanged();
            })}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
