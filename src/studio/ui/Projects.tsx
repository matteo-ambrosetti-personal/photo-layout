import { Copy, FilePlus2, FolderInput, HardDriveDownload, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { planOf } from '../book';
import type { Project } from '../photos';
import { BOOK_FILE, projectName } from '../store';
import { useStudio, useStudioState } from './context';
import { IconButton } from './controls';
import { PageArtView } from './PageArtView';
import { tip } from './Tip';

/** Every project, to go from one to another. */
export function Projects({ onClose }: { onClose: () => void }) {
  const studio = useStudio();
  const open = useStudioState((s) => s.project.id);
  const [list, setList] = useState<Project[]>([]);
  const ref = useRef<HTMLDialogElement>(null);
  const { noun } = studio.kind;
  const refresh = () => studio.projects().then(setList, () => setList([]));
  useEffect(() => {
    ref.current?.showModal();
    void refresh();
  }, []);
  const close = () => ref.current?.close();
  return (
    <dialog ref={ref} className="guide projects" aria-labelledby="projects-title" onClose={onClose} onClick={(e) => e.target === ref.current && close()}>
      <div className="guide-body">
        <header className="panel-head">
          <h2 id="projects-title">Your {noun}s</h2>
          <button type="button" className="quiet" onClick={close}>
            Close
          </button>
        </header>
        <ul className="project-list">
          <li>
            <button
              type="button"
              className="project-new"
              onClick={() => {
                studio.newProject();
                close();
              }}
            >
              <FilePlus2 /> New {noun}
            </button>
            <label className="project-new" {...tip('Open a file', `A ${noun} you saved to a file before. You can also drop it on the page.`)}>
              <FolderInput /> Open a file
              <input
                type="file"
                className="visually-hidden"
                accept={BOOK_FILE}
                data-testid="book-file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void studio.openFile(file).then(close);
                }}
              />
            </label>
          </li>
          {list.map((p) => (
            <Card key={p.id} project={p} current={p.id === open} onOpen={() => void studio.openProject(p.id).then(close)} onChanged={refresh} />
          ))}
        </ul>
        <p className="hint">Kept in this browser, on this device. Save one to a file to keep it safe, or to go on elsewhere.</p>
      </div>
    </dialog>
  );
}

function Card({ project: p, current, onOpen, onChanged }: { project: Project; current: boolean; onOpen: () => void; onChanged: () => Promise<void> }) {
  const studio = useStudio();
  const [sure, setSure] = useState(false);
  const id = useId();
  const { page, design } = planOf(studio.kind, p.doc);
  const name = projectName(p, studio.kind.noun);
  return (
    <li className={`project${current ? ' is-open' : ''}`}>
      <button type="button" className="project-front" aria-label={`Open ${name}`} aria-current={current || undefined} onClick={onOpen}>
        <svg viewBox={`0 0 ${page.w} ${page.h}`} aria-hidden>
          <PageArtView doc={p.doc} page={1} size={page} id={id} />
        </svg>
      </button>
      <input type="text" aria-label={`Name of ${name}`} defaultValue={p.name} placeholder={projectName({ name: '', doc: p.doc }, studio.kind.noun)} onBlur={(e) => e.target.value !== p.name && void studio.renameProject(p.id, e.target.value).then(onChanged)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      {sure ? (
        <div className="project-foot">
          <button
            type="button"
            className="danger"
            onClick={() => {
              setSure(false);
              void studio.deleteProject(p.id).then(onChanged);
            }}
          >
            Delete for good
          </button>
          <button type="button" className="quiet" onClick={() => setSure(false)}>
            Keep
          </button>
        </div>
      ) : (
        <div className="project-foot">
          <p className="hint">
            {design.name}, {p.doc.photos.length === 1 ? '1 photo' : `${p.doc.photos.length} photos`}
          </p>
          <IconButton icon={HardDriveDownload} className="small" label={`Save ${name} to a file`} what="With all its photos, to open again later or on another computer" onClick={() => void studio.saveProject(p.id)} />
          <IconButton icon={Copy} className="small" label={`Copy ${name}`} onClick={() => void studio.copyProject(p.id).then(onChanged)} />
          <IconButton icon={Trash2} className="small" label={`Delete ${name}`} onClick={() => setSure(true)} />
        </div>
      )}
    </li>
  );
}
